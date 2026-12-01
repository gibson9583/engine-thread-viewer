/*
 * Thread Viewer — web administrator plugin (React).
 *
 * Web counterpart of com.mirth.connect.plugins.threadviewer.client
 * .ThreadViewerPanel (Swing, a DashboardTabPlugin). Registers a "Threads"
 * dashboard tab and talks to the engine plugin's REST servlet
 * (ThreadViewerServletInterface, @Path("/extensions/threadviewer")):
 *
 *   GET  /monitoring  — active flag and the ID to use for the next control
 *   POST /monitoring/{runId}/activate or /deactivate — change that run
 *   GET  /threads     — ThreadSnapshot (all JVM threads)
 *
 * ThreadSnapshot fields: timestamp, totalThreadCount, daemonThreadCount,
 * peakThreadCount, deadlockDetected, threads (List<ThreadInfo>),
 * channels (stable IDs and deployed/saved names). ThreadInfo has no
 * @XStreamAlias, so the JSON list is keyed by its FQCN — normalized via
 * platform.api.asList. String[] stackTrace
 * arrives as { string: [...] } (a singleton as a bare string).
 *
 * Swing parity notes:
 *   - 5s polling while monitoring, on-demand "Refresh Now"
 *   - data retained after Stop for offline browsing + export
 *   - filters (search including connectors/roles/stacks, channel ID, category,
 *     state and channel association)
 *   - table sorted by CPU descending by default; RUNNABLE green, BLOCKED red,
 *     TIMED_WAITING orange
 *   - thread dump export preserves the server's jstack thread blocks
 *   - stack-trace detail — the Swing bottom split pane becomes a double-click
 *     modal (the web dashboard-tab convention, cf. server-log / global-maps)
 *
 * The monitoring session (active flag, poll loop, last snapshot, filters)
 * lives at MODULE scope, not in component state: a dashboard tab re-mounts
 * whenever the dashboard selection changes, and monitoring must survive that.
 * On first mount the tab also resyncs with GET /monitoring, so a monitoring
 * session left running (or started in another browser tab) is picked up.
 */

import { platform } from '@oie/web-shell';
import { TV_CSS } from './tv-css.generated.js';
import { asBool, decodeSnapshot, preserveAllocationCounters, channelOptions,
    categoryOptions, associationLabel, filterThreads, formatTimeMs, formatTimeNanos,
    attributionLines, detailText, addAllocationRates, appendHeapSample, formatHeapBytes,
    formatAllocationRate, heapHistoryWithin } from './thread-model.js';
import { DEFAULT_SAMPLING, SAMPLING_FIELDS, isSamplingValue, latestRecord, localSamplingRecord,
    overflowSamplingRecord, clearPendingSampling, pendingSamplingKey, samplingEdit, samplingKey, verifiedServerId } from './sampling-settings.js';

const React = platform.React;
const api = platform.api;
const { h, modal, toast, downloadFile, fmtDate } = platform.ui;

const EXT = '/extensions/threadviewer';
const STYLE_ID = 'thread-viewer-style';

const STATES = ['RUNNABLE', 'WAITING', 'TIMED_WAITING', 'BLOCKED', 'NEW', 'TERMINATED'];

const notInstalled = (e) => e && (e.status === 404 || e.status === 501);

function ensureStyle() {
    if (!document.getElementById(STYLE_ID)) {
        document.head.appendChild(h('style', { id: STYLE_ID }, TV_CSS));
    }
}

const normalizeSnapshot = raw => decodeSnapshot(raw, api.asList);

/* ---- monitoring session (module scope — survives tab re-mounts) ---------- */

const INITIAL_SETTINGS_RETRY_MS = 5_000;
const MAX_SETTINGS_RETRY_MS = 60_000;

const store = {
    monitoring: false,
    starting: false,
    deactivating: null,
    runId: null,
    controlStatus: null,
    snapshot: null,        // last normalized snapshot — retained after Stop
    allocationBaseline: null,
    heapHistory: [],
    heapHistoryGeneration: null,
    sampling: DEFAULT_SAMPLING,
    samplingKey: null,
    samplingLookup: null,
    samplingSession: null,
    samplingSaveState: {},
    samplingRetryTimer: null,
    samplingRetryDelay: INITIAL_SETTINGS_RETRY_MS,
    samplingEdits: {},
    samplingReservations: {},
    mountedViews: 0,
    samplingGeneration: 0,
    error: null,           // last fetch error message
    notInstalledStatus: null,
    // Filters, sort and selection survive re-mounts too (the tab re-mounts on every
    // dashboard selection change).
    filters: { search: '', channel: '', category: '', state: '', association: '' },
    sort: { key: 'cpu', dir: 'desc' },
    selectedThreadId: null,
    listeners: new Set(),
    timer: null,
    fetching: false,
    synced: false
};

function emit() {
    // A hidden/removed row must not leave an actionable, invisible selection.
    if (store.selectedThreadId !== null && !visibleThread(store.selectedThreadId)) {
        store.selectedThreadId = null;
    }
    store.listeners.forEach(fn => fn());
}

/* ---- resizable columns (persisted like the host's column manager) ---------- */

const WIDTHS_KEY = 'thread-viewer.column-widths';

function loadWidths() {
    try {
        const raw = JSON.parse(localStorage.getItem(WIDTHS_KEY));
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
        return Object.fromEntries(Object.entries(raw)
            .filter(([, width]) => typeof width === 'number' && Number.isFinite(width))
            .map(([key, width]) => [key, Math.max(50, Math.min(2000, width))]));
    } catch { return {}; }
}
store.colWidths = loadWidths();

/* Drag the right-edge grip (host .col-resize affordance). The last column has
   no grip — it stays auto-width and fills the container, like host tables. */
function startResize(e, key) {
    e.preventDefault();
    e.stopPropagation();
    const th = e.currentTarget.parentElement;
    const startX = e.clientX;
    const startW = th.getBoundingClientRect().width;
    const move = (ev) => {
        store.colWidths = { ...store.colWidths, [key]: Math.max(50, Math.round(startW + (ev.clientX - startX))) };
        emit();
    };
    const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        try { localStorage.setItem(WIDTHS_KEY, JSON.stringify(store.colWidths)); } catch { /* ignore */ }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
}

function clearPoll() {
    if (store.timer) { clearTimeout(store.timer); store.timer = null; }
}

function armPoll() {
    clearPoll();
    store.timer = setTimeout(fetchSnapshot, store.sampling.intervalSeconds * 1000);
}

function samplingUserId() {
    const id = platform.store?.getState?.('user')?.id;
    return id != null && id !== '' ? String(id) : null;
}

function activeSamplingSession() {
    const userId = samplingUserId();
    if (!userId) return null;
    const pendingKey = pendingSamplingKey(userId);
    const session = store.samplingSession ??= {
        userId, pendingKey, verifiedKey: samplingKey(verifiedServerId(pendingKey), userId)
    };
    return session.userId === userId && session.pendingKey === pendingKey ? session : null;
}

function samplingWriteKey(session) {
    return store.samplingKey || session.verifiedKey || session.pendingKey;
}

function applySamplingSettings(settings) {
    const intervalChanged = store.sampling.intervalSeconds !== settings.intervalSeconds;
    store.sampling = settings;
    if (intervalChanged && store.monitoring && !store.fetching) armPoll();
    emit();
}

function needsSettingsRetry() {
    return store.mountedViews > 0 || (!store.samplingKey &&
        (Object.keys(store.samplingEdits).length > 0 || Object.keys(store.samplingReservations).length > 0));
}

function clearSettingsRetry() {
    clearTimeout(store.samplingRetryTimer);
    store.samplingRetryTimer = null;
    store.samplingRetryDelay = INITIAL_SETTINGS_RETRY_MS;
}

function persistSamplingEdit(session, key, name, edit, stagedVersion) {
    if (!key) {
        store.samplingSaveState[name] = 'identifying';
        return edit;
    }
    const local = localSamplingRecord(key, name, edit);
    const savedLocally = local && local.version >= edit.version;
    if (savedLocally) {
        delete store.samplingSaveState[name];
        if (stagedVersion) clearPendingSampling(session.pendingKey, name, stagedVersion);
    } else {
        store.samplingSaveState[name] = 'saving';
    }

    // Either store can contain a newer action from another tab. A retry keeps
    // the original action's version, even if storage permissions have changed.
    void overflowSamplingRecord(key, name, savedLocally ? null : edit).then(overflow => {
        if (activeSamplingSession() !== session || key !== samplingWriteKey(session) || store.samplingReservations[name]
                || store.samplingEdits[name]?.version !== edit.version) return;
        const saved = latestRecord(overflow, local, localSamplingRecord(key, name));
        if (!saved || saved.version < edit.version) {
            store.samplingSaveState[name] = 'unsaved';
            emit();
            return;
        }
        if (stagedVersion && !savedLocally) clearPendingSampling(session.pendingKey, name, stagedVersion);
        delete store.samplingSaveState[name];
        if (!savedLocally || saved.value !== store.sampling[name]) {
            applySamplingSettings({ ...store.sampling, [name]: saved.value });
        }
    });
    return savedLocally ? local : edit;
}

function syncSamplingSettings() {
    const session = activeSamplingSession();
    if (!session || store.samplingKey || store.samplingLookup || store.samplingRetryTimer !== null) {
        return store.samplingLookup;
    }
    const names = Object.keys(SAMPLING_FIELDS);
    // Preview verified preferences while the ID is in flight. Only staged
    // edits may be promoted when the fresh ID arrives.
    const stagedReads = names.map(name => {
        const pendingLocal = localSamplingRecord(session.pendingKey, name);
        const savedLocal = localSamplingRecord(session.verifiedKey, name);
        const restore = (pending, saved) => {
            if (store.samplingKey || store.samplingReservations[name] || activeSamplingSession() !== session) return;
            const edit = latestRecord(store.samplingEdits[name], pendingLocal, pending);
            const visible = latestRecord(edit, savedLocal, saved);
            const editChanged = edit && store.samplingEdits[name] !== edit;
            if (!visible || (!editChanged && store.sampling[name] === visible.value)) return;
            if (edit) store.samplingEdits[name] = edit;
            applySamplingSettings({ ...store.sampling, [name]: visible.value });
        };
        restore(null, null);
        return Promise.all([
            overflowSamplingRecord(session.pendingKey, name), overflowSamplingRecord(session.verifiedKey, name)
        ]).then(([pending, saved]) => {
            restore(pending, saved);
            return pending;
        });
    });
    const lookup = Promise.resolve()
        .then(() => api.server?.id ? api.server.id() : api.get('/server/id', null, { raw: true }))
        .then(async serverId => {
            const key = samplingKey(serverId, session.userId);
            if (!key || store.samplingLookup !== lookup || activeSamplingSession() !== session) return;
            const records = await Promise.all(names.map((name, i) => Promise.all([
                overflowSamplingRecord(key, name), stagedReads[i]
            ])));
            if (store.samplingLookup !== lookup || activeSamplingSession() !== session) return;
            verifiedServerId(session.pendingKey, serverId);
            session.verifiedKey = key;
            store.samplingKey = key;
            const settings = { ...DEFAULT_SAMPLING };
            names.forEach((name, i) => {
                if (store.samplingReservations[name]) {
                    settings[name] = store.sampling[name];
                    return;
                }
                const [overflow, pendingOverflow] = records[i];
                const saved = latestRecord(overflow, localSamplingRecord(key, name));
                const staged = latestRecord(pendingOverflow, localSamplingRecord(session.pendingKey, name));
                const pending = latestRecord(staged, store.samplingEdits[name]);
                let record = saved;
                if (pending && (!saved || pending.version > saved.version)) {
                    store.samplingEdits[name] = pending;
                    record = persistSamplingEdit(session, key, name, pending, pending.version);
                } else {
                    delete store.samplingSaveState[name];
                    if (pending) clearPendingSampling(session.pendingKey, name, pending.version);
                }
                if (record) settings[name] = record.value;
            });
            applySamplingSettings(settings);
        })
        .catch(() => { /* Preserve pending edits until the engine can identify itself. */ })
        .finally(() => {
            if (store.samplingLookup !== lookup) return;
            store.samplingLookup = null;
            if (store.samplingKey || !(needsSettingsRetry() || store.monitoring)) return;

            store.samplingRetryTimer = setTimeout(() => {
                store.samplingRetryTimer = null;
                if (needsSettingsRetry()) syncSamplingSettings();
            }, store.samplingRetryDelay);
            store.samplingRetryDelay = Math.min(store.samplingRetryDelay * 2, MAX_SETTINGS_RETRY_MS);
        });
    store.samplingLookup = lookup;
    return lookup;
}

function setSamplingSetting(name, value, session = activeSamplingSession()) {
    if (!session || session !== activeSamplingSession() || !isSamplingValue(SAMPLING_FIELDS[name], value)) return;
    const save = edit => {
        delete store.samplingReservations[name];
        store.samplingEdits[name] = edit;
        const key = samplingWriteKey(session);
        const record = persistSamplingEdit(session, key, name, edit, key && key !== session.pendingKey ? edit.version : null);
        applySamplingSettings({ ...store.sampling, [name]: record.value });
    };
    // If the local clock is missing, retain the action synchronously wherever
    // there is room while IndexedDB assigns its final order.
    const action = samplingEdit(value, provisional => {
        store.samplingEdits[name] = provisional;
        localSamplingRecord(samplingWriteKey(session), name, provisional);
    });
    if (action instanceof Promise) {
        store.samplingReservations[name] = action;
        store.samplingSaveState[name] = 'saving';
        applySamplingSettings({ ...store.sampling, [name]: value });
        void action.then(edit => {
            if (activeSamplingSession() !== session) {
                if (session.verifiedKey) void overflowSamplingRecord(session.verifiedKey, name, edit);
            } else if (store.samplingReservations[name] === action) {
                save(edit);
            }
        });
    } else {
        save(action);
    }
    if (!store.samplingKey) syncSamplingSettings();
}

function retrySamplingSave() {
    const session = activeSamplingSession();
    if (!session) return;
    const settings = { ...store.sampling };
    for (const [name, state] of Object.entries(store.samplingSaveState)) {
        if (state === 'unsaved') {
            const edit = store.samplingEdits[name];
            const key = samplingWriteKey(session);
            settings[name] = persistSamplingEdit(session, key, name, edit, key && key !== session.pendingKey ? edit.version : null).value;
        }
    }
    applySamplingSettings(settings);
}

function invalidateSampleRequests() {
    clearPoll();
    store.fetching = false;
    store.allocationBaseline = null;
    return ++store.samplingGeneration;
}

function resetSession() {
    invalidateSampleRequests();
    store.deactivating = null;
    store.runId = null;
    store.controlStatus = null;
    store.monitoring = false;
    store.starting = false;
    store.synced = false;
    store.snapshot = null;
    store.heapHistory = [];
    store.sampling = DEFAULT_SAMPLING;
    for (const [name, edit] of Object.entries(store.samplingEdits)) {
        clearPendingSampling(store.samplingSession?.pendingKey, name, edit.version);
    }
    store.samplingKey = null;
    store.samplingSession = null;
    store.samplingSaveState = {};
    store.samplingLookup = null;
    clearSettingsRetry();
    store.samplingEdits = {};
    store.samplingReservations = {};
    store.error = null;
    store.notInstalledStatus = null;
    emit();
}

async function fetchSnapshot() {
    clearPoll();
    if (!store.monitoring || store.fetching) return;
    // Only touch the engine while a session exists and the dashboard is on
    // screen. The monitoring flag survives (so returning to the dashboard
    // resumes seamlessly), but a poll without this gate would keep firing
    // from every view — and 401 every 5s forever after logout.
    if (!(platform.store && platform.store.getState && platform.store.getState('user'))) {
        armPoll();
        return;
    }
    const path = (platform.router && platform.router.currentPath && platform.router.currentPath()) || '';
    if (!(path === '/dashboard' || path.startsWith('/dashboard?') || path.startsWith('/dashboard/'))) {
        armPoll();
        return;
    }
    store.fetching = true;
    const generation = store.samplingGeneration;
    try {
        const text = await api.get(EXT + '/threads', null, { raw: true });
        if (generation !== store.samplingGeneration) return;
        const snapshot = normalizeSnapshot(api.parseBody(preserveAllocationCounters(text)));
        if (!snapshot) throw new Error('The server returned an empty thread snapshot.');
        addAllocationRates(snapshot, store.allocationBaseline);
        const history = store.heapHistoryGeneration === generation ? store.heapHistory : [];
        store.heapHistory = appendHeapSample(history, snapshot);
        store.heapHistoryGeneration = generation;
        store.allocationBaseline = snapshot;
        store.snapshot = snapshot;
        store.error = null;
        store.notInstalledStatus = null;
        if (!store.samplingKey) syncSamplingSettings();
    } catch (e) {
        if (generation === store.samplingGeneration) {
            store.error = e.message;
            if (notInstalled(e)) {
                store.notInstalledStatus = e.status;
                store.allocationBaseline = null;
            }
        }
    } finally {
        if (generation === store.samplingGeneration) {
            store.fetching = false;
            if (store.monitoring) armPoll();
            emit();
        }
    }
}

function monitoringState(raw) {
    if (!raw?.runId || typeof raw.runId !== 'string' || ![true, false, 'true', 'false'].includes(raw.active)) {
        throw new Error('The engine returned an invalid monitoring state.');
    }
    return { runId: raw.runId, active: asBool(raw.active) };
}

const readMonitoringState = () => api.get(EXT + '/monitoring').then(monitoringState);
const changeRun = (runId, command) =>
    api.post(EXT + '/monitoring/' + encodeURIComponent(runId) + '/' + command).then(monitoringState);

async function startMonitoring() {
    if (store.monitoring || store.starting) return;
    const generation = invalidateSampleRequests();
    store.starting = true;
    emit();
    try {
        if (store.deactivating) {
            await store.deactivating;
            if (generation !== store.samplingGeneration) return;
        }
        let state = await readMonitoringState();
        if (generation !== store.samplingGeneration) return;
        if (store.controlStatus === 'stopUnconfirmed' && state.runId === store.runId) {
            // Retire the target of the outstanding Stop before restarting.
            state = await changeRun(state.runId, 'deactivate');
            if (generation !== store.samplingGeneration) return;
        }
        store.runId = state.runId;
        if (!state.active) {
            store.controlStatus = 'startUnconfirmed';
            try {
                state = await changeRun(store.runId, 'activate');
            } catch (failure) {
                if (generation !== store.samplingGeneration) return;
                state = await readMonitoringState();
                // A request that timed out can still arrive after this read.
                if (state.runId === store.runId && !state.active) throw failure;
            }
        }
        if (generation !== store.samplingGeneration) return;
        if (state.runId !== store.runId) {
            store.runId = null;
            store.controlStatus = state.active ? 'superseded' : 'ended';
            return;
        }
        if (!state.active) throw new Error('The engine did not confirm activation.');
        store.monitoring = true;
        store.controlStatus = null;
        store.error = null;
        store.notInstalledStatus = null;
        fetchSnapshot();
    } catch (e) {
        if (generation !== store.samplingGeneration) return;
        if (notInstalled(e) && !store.runId) {
            store.notInstalledStatus = e.status;
        } else if (store.controlStatus !== 'startUnconfirmed') {
            toast('Failed to activate thread monitoring: ' + e.message, 'error');
        }
    } finally {
        if (generation === store.samplingGeneration) {
            store.starting = false;
            emit();
        }
    }
}

function stopMonitoring() {
    if (!store.runId || store.deactivating || store.starting) return;
    store.monitoring = false;
    invalidateSampleRequests();
    // A new Start must reach the engine after this Stop. Keep the retained
    // snapshot available while the request is in flight.
    const finish = state => {
        if (store.deactivating !== stopping) return;
        store.deactivating = null;
        if (state) store.runId = null;
        store.controlStatus = !state ? 'stopUnconfirmed' : state.active ? 'superseded' : null;
        emit();
    };
    const stopping = changeRun(store.runId, 'deactivate').then(finish, () => finish(null));
    store.deactivating = stopping;
    emit();
}

/* Pick up a monitoring session already active on the engine (left running,
   or started from another browser tab / the Swing client's servlet). */
async function syncWithServer() {
    if (store.synced) return;
    store.synced = true;
    const generation = store.samplingGeneration;
    try {
        const state = await readMonitoringState();
        if (state.active && generation === store.samplingGeneration) {
            store.runId = state.runId;
            store.monitoring = true;
            fetchSnapshot();
        }
    } catch (e) {
        if (generation === store.samplingGeneration && notInstalled(e)) {
            store.notInstalledStatus = e.status;
            emit();
        }
    }
}

/* ---- filtering + sorting (same semantics as the Swing RowFilters) --------- */

function filteredThreads() {
    const snap = store.snapshot;
    if (!snap) return [];
    let rows = filterThreads(snap, store.filters);

    const { key, dir } = store.sort;
    const col = COLUMNS.find(c => c.key === key) || COLUMNS[2];
    const sign = dir === 'desc' ? -1 : 1;
    rows = rows.slice().sort((a, b) => {
        const va = col.get(a);
        const vb = col.get(b);
        if (va === null) return vb === null ? 0 : 1;
        if (vb === null) return -1;
        const cmp = col.num
            ? (Number(va) - Number(vb))
            : String(va ?? '').localeCompare(String(vb ?? ''));
        return sign * cmp;
    });
    return rows;
}

function visibleThread(threadId) {
    if (threadId === null || store.notInstalledStatus !== null) return null;
    const thread = store.snapshot?.threads.find(t => t.threadId === threadId);
    // Check only this row against the filters; no need to search every stack or
    // sort the table again when selecting a thread or resizing a column.
    return thread && filterThreads({ threads: [thread] }, store.filters).length ? thread : null;
}

function selectThread(threadId) {
    const thread = visibleThread(threadId);
    if (!thread) return null;
    if (store.selectedThreadId !== thread.threadId) {
        store.selectedThreadId = thread.threadId;
        emit();
    }
    return thread;
}

function openThread(threadId) {
    // Resolve by ID at action time: a poll may have replaced the rendered row's
    // sample, reassigned its worker, or removed it before the event is handled.
    const thread = selectThread(threadId);
    if (thread) showDetail(thread);
}

/* ---- state coloring (Swing StateCellRenderer) ----------------------------- */

function stateColor(state) {
    switch (state) {
        case 'RUNNABLE': return 'var(--ok)';
        case 'BLOCKED': return 'var(--err)';
        case 'TIMED_WAITING': return 'var(--warn)';
        default: return null;
    }
}

/* ---- thread detail (Swing onThreadSelected text, shown in a modal) -------- */

async function copyText(text) {
    try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(text);
        toast('Copied to clipboard');
    } catch (e) {
        toast('Could not copy to clipboard: ' + e.message, 'warn');
    }
}

function showDetail(initialThread) {
    let thread = initialThread;
    let present = true;
    let capturedAt = store.snapshot?.timestamp;
    let previousSnapshot, previousMonitoring, previousError;
    const body = h('div', { class: 'flex flex-col gap-2 min-w-0' });
    const infoRow = (label, value) => [h('dt', label), h('dd', value)];
    const render = () => {
        // Filter/sort/column-width changes do not change a thread's details.
        if (previousSnapshot === store.snapshot && previousMonitoring === store.monitoring
                && previousError === store.error) return;
        previousSnapshot = store.snapshot;
        previousMonitoring = store.monitoring;
        previousError = store.error;
        const latest = store.snapshot?.threads.find(t => t.threadId === initialThread.threadId);
        present = !!latest;
        if (latest) {
            thread = latest;
            capturedAt = store.snapshot.timestamp;
        }
        const t = thread;
        const color = stateColor(t.state);
        const status = h('div', { class: 'text-text-faint', role: 'status' },
            `${store.error && store.monitoring ? 'Snapshot unavailable; retained sample: ' + store.error
                : present ? (store.monitoring ? 'Following this thread' : 'Monitoring stopped; retained sample')
                : 'Thread no longer present; showing its last captured sample'}. `
            + (capturedAt ? `Captured ${fmtDate(capturedAt)}.` : ''));
        const info = [
            infoRow('Name', t.name),
            infoRow('State', h('span', { class: 'font-[650]', style: color ? { color } : null },
                t.state + (t.deadlocked ? '  — DEADLOCKED' : ''))),
            infoRow('Daemon', `${t.daemon}  |  Priority: ${t.priority}  |  Group: ${t.threadGroup ?? ''}`),
            infoRow('Lifetime CPU', `${formatTimeNanos(t.cpuTimeNanos)}  |  Lifetime user time: ${formatTimeNanos(t.userTimeNanos)}`),
            infoRow('Contention', `Blocked: ${t.blockedCount} (${formatTimeMs(t.blockedTimeMs)})  |  Waited: ${t.waitedCount} (${formatTimeMs(t.waitedTimeMs)})`)
        ];
        for (const line of attributionLines(t)) {
            const split = line.indexOf(': ');
            info.push(infoRow(line.slice(0, split), line.slice(split + 2)));
        }
        if (t.lockName) {
            info.push(infoRow('Waiting on', t.lockName));
            if (t.lockOwnerId >= 0) info.push(infoRow('Lock owner', `${t.lockOwnerName} (id=${t.lockOwnerId})`));
        }
        body.replaceChildren(status, h('dl.kv', { class: 'm-0' }, ...info),
            h('div', { class: 'text-text-faint' },
                'CPU/user totals belong to this thread, including work for previous channels.'),
            h('div', { class: 'font-semibold mt-1' }, `Stack Trace (${t.stackTrace.length} frames)`),
            h('pre', { class: 'm-0 whitespace-pre-wrap [word-break:break-word] overflow-x-hidden overflow-y-auto bg-bg0 text-text border border-[var(--bg3)] p-2 rounded-[4px] text-[12px] max-h-[55vh]' },
                t.stackTrace.length ? t.stackTrace.map(f => '    at ' + f).join('\n') : '(no frames)'));
    };
    render();
    const dialog = modal({
        title: `Thread details (id=${initialThread.threadId})`,
        size: 'wide',
        body,
        onClose: () => store.listeners.delete(render),
        buttons: [
            { label: 'Copy', onClick: async () => {
                const sample = capturedAt ? `Captured: ${new Date(capturedAt).toISOString()}\n` : '';
                await copyText(sample + (present ? '' : 'Thread no longer present; last captured sample.\n') + detailText(thread));
                return false;
            } },
            { label: 'Close', primary: true }
        ]
    });
    // The modal owns its subscription, so following details survives tab refresh
    // and always stops when the user closes the dialog.
    if (dialog) store.listeners.add(render);
}

/* ---- thread dump export (preserves server-provided jstack blocks) --------- */

const p2 = (x, n = 2) => String(x).padStart(n, '0');

function fmtStamp(millis, sep) {
    const d = new Date(millis);
    return sep === 'file'
        ? `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`
        : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}

function buildThreadDump(snapshot) {
    let out = fmtStamp(snapshot.timestamp) + '\n';
    out += 'JVM thread snapshot\n\n';

    for (const t of snapshot.threads) {
        if (t.jstackDump) {
            out += t.jstackDump;
        } else {
            out += `"${t.name}" #${t.threadId} ${t.daemon ? 'daemon ' : ''}prio=${t.priority}\n`;
            out += `   java.lang.Thread.State: ${t.state}\n`;
            for (const frame of t.stackTrace) out += `\tat ${frame}\n`;
        }
        out += '\n';
    }

    let hasDeadlock = false;
    for (const t of snapshot.threads) {
        if (t.deadlocked) {
            if (!hasDeadlock) {
                out += 'Found one Java-level deadlock:\n';
                out += '=============================\n';
                hasDeadlock = true;
            }
            out += `"${t.name}":\n`;
            if (t.lockName) out += `  waiting to lock ${t.lockName}\n`;
            if (t.lockOwnerId >= 0) out += `  which is held by "${t.lockOwnerName}"\n`;
        }
    }
    if (!hasDeadlock) out += 'Found 0 deadlocks.\n';
    out += '\n';
    return out;
}

function exportThreadDump() {
    const snapshot = store.snapshot;
    if (!snapshot || !snapshot.threads.length) {
        toast('No thread data to export.', 'warn');
        return;
    }
    downloadFile('thread-dump-' + fmtStamp(snapshot.timestamp, 'file') + '.txt',
        buildThreadDump(snapshot), 'text/plain');
}

/* ---- JVM heap summary and history --------------------------------------- */

function describeHeapSeries(history, field, label) {
    const values = history.map(sample => sample[field]).filter(value => value != null);
    if (!values.length) return `${label} values unavailable.`;
    if (values.length === 1) return `${label} ${formatHeapBytes(values[0])}.`;
    const low = Math.min(...values);
    const high = Math.max(...values);
    if (low === high) return `${label} stayed at ${formatHeapBytes(low)}.`;
    return `${label} range ${formatHeapBytes(low)} to ${formatHeapBytes(high)}, from ${formatHeapBytes(values[0])} to ${formatHeapBytes(values.at(-1))}.`;
}

function HeapTrend({ history, maxBytes, sampleCount, emptyText }) {
    const canvasRef = React.useRef(null);
    const start = history[0]?.sampleUptimeMillis ?? 0;
    const elapsed = (history.at(-1)?.sampleUptimeMillis ?? start) - start;
    const scaleMax = Math.max(maxBytes ?? 0,
        ...history.flatMap(point => [point.heapUsedBytes ?? 0, point.heapCommittedBytes ?? 0]));

    React.useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!ctx) return;

        const draw = () => {
            const { width, height } = canvas.getBoundingClientRect();
            if (width <= 0 || height <= 0) return;

            const ratio = window.devicePixelRatio || 1;
            const pixelWidth = Math.max(1, Math.round(width * ratio));
            const pixelHeight = Math.max(1, Math.round(height * ratio));
            if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
            if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
            ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);

            const styles = getComputedStyle(canvas);
            const padding = 4;
            const plotWidth = Math.max(0, width - 2 * padding);
            const plotHeight = Math.max(0, height - 2 * padding);
            ctx.clearRect(0, 0, width, height);
            ctx.lineWidth = 1.5;
            for (const [field, token, dash] of [
                ['heapCommittedBytes', '--text-dim', [5, 4]],
                ['heapUsedBytes', '--accent', []]
            ]) {
                ctx.strokeStyle = ctx.fillStyle = styles.getPropertyValue(token).trim();
                ctx.setLineDash(dash);
                ctx.beginPath();
                let connected = false;
                const points = [];
                for (const point of history) {
                    const value = point[field];
                    if (value === null) {
                        connected = false;
                        continue;
                    }
                    const progress = elapsed ? (point.sampleUptimeMillis - start) / elapsed : 1;
                    const x = padding + progress * plotWidth;
                    const y = height - padding - value / Math.max(1, scaleMax) * plotHeight;
                    if (connected) ctx.lineTo(x, y);
                    else ctx.moveTo(x, y);
                    points.push([x, y]);
                    connected = true;
                }
                ctx.stroke();
                for (const [x, y] of points) {
                    ctx.beginPath();
                    ctx.arc(x, y, 1.75, 0, 2 * Math.PI);
                    ctx.fill();
                }
            }
        };

        draw();
        const observer = new ResizeObserver(draw);
        observer.observe(canvas);
        window.addEventListener('resize', draw);
        const unsubscribeTheme = platform.store?.subscribe?.('theme', draw);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', draw);
            unsubscribeTheme?.();
        };
    }, [history, start, elapsed, scaleMax]);

    const seconds = Math.round(elapsed / 1000);
    const duration = seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : `${seconds || '<1'} s`;
    const sampleLabel = sampleCount === 1 ? '1 sample' : `${sampleCount} samples over ${duration}`;
    const chartDescription = sampleCount ? [
        `Heap used and committed, ${sampleLabel}.`,
        describeHeapSeries(history, 'heapUsedBytes', 'Used'),
        describeHeapSeries(history, 'heapCommittedBytes', 'Committed')
    ].join(' ') : undefined;
    return (
        <div className="thread-viewer-heap-history">
            <div className="thread-viewer-heap-plot">
                <div className="thread-viewer-heap-scale" aria-hidden="true">
                    <span>{sampleCount || maxBytes !== null ? formatHeapBytes(scaleMax) : '—'}</span><span>0 MiB</span>
                </div>
                <div className="thread-viewer-heap-series">
                    <canvas ref={canvasRef} role={sampleCount ? 'img' : undefined} aria-hidden={sampleCount ? undefined : true}
                        aria-label={chartDescription}
                        className="thread-viewer-heap-chart" />
                    {!sampleCount && <span className="thread-viewer-heap-empty">{emptyText}</span>}
                </div>
            </div>
            <div className="thread-viewer-heap-legend">
                <span className="thread-viewer-heap-used">Used</span>
                <span className="thread-viewer-heap-committed">Committed</span>
                {sampleCount > 0 && <span>{sampleCount === 1 ? sampleLabel : `${sampleCount} samples · ${duration}`}</span>}
            </div>
        </div>
    );
}

function HeapMemory({ snapshot, history, retained, settingsControl }) {
    const { heapUsedBytes = null, heapCommittedBytes = null, heapMaxBytes = null } = snapshot ?? {};
    const hasHeap = heapUsedBytes !== null || heapCommittedBytes !== null || heapMaxBytes !== null;
    const sampleCount = history.filter(point => point.heapUsedBytes !== null || point.heapCommittedBytes !== null).length;
    const emptyText = snapshot && !hasHeap ? 'Heap data unavailable.' : 'Waiting for a timed heap sample.';

    return (
        <section className="thread-viewer-heap" aria-label="JVM heap">
            <div className="thread-viewer-heap-header">
                <div className="thread-viewer-heap-summary">
                    <strong>JVM heap</strong>
                    {hasHeap && <>
                        <span>{heapUsedBytes === null ? 'Used unavailable' : `${formatHeapBytes(heapUsedBytes)} used`}
                            {' / '}{heapMaxBytes === null ? 'max unavailable' : `${formatHeapBytes(heapMaxBytes)} max`}</span>
                        <span>{heapCommittedBytes === null ? 'Committed unavailable' : `${formatHeapBytes(heapCommittedBytes)} committed`}</span>
                    </>}
                    {retained && snapshot && (hasHeap || sampleCount > 0) && <span>Last capture</span>}
                </div>
                {settingsControl && <div className="thread-viewer-heap-controls">{settingsControl}</div>}
            </div>
            <HeapTrend history={history} maxBytes={heapMaxBytes} sampleCount={sampleCount} emptyText={emptyText} />
        </section>
    );
}

/* ---- table ----------------------------------------------------------------- */

function displayedAllocationRate(thread) {
    return store.monitoring && store.snapshot !== store.allocationBaseline ? null : thread.allocatedMBPerSecond;
}

const COLUMNS = [
    { key: 'name', label: 'Thread Name', get: t => t.name, width: 320 },
    { key: 'state', label: 'State', get: t => t.state, width: 110 },
    { key: 'cpu', label: 'Lifetime CPU (ms)', get: t => t.cpuMs, num: true, width: 140,
        title: 'Lifetime thread CPU, including work for previous channels; an em dash means unavailable' },
    { key: 'allocation', label: 'Allocation rate (MB/s)', get: displayedAllocationRate, num: true, width: 148,
        title: 'Average thread allocations since the previous capture, including objects that were later collected. An em dash means unavailable.' },
    { key: 'category', label: 'Category', get: t => t.category, width: 140 },
    { key: 'blocked', label: 'Blocked', get: t => t.blockedCount, num: true, width: 70 },
    { key: 'waited', label: 'Waited', get: t => t.waitedCount, num: true, width: 70 },
    { key: 'channel', label: 'Channel', get: t => t.channelName || '', width: 160 },
    { key: 'association', label: 'Association', get: t => associationLabel(t.associationKind), width: 150 },
    { key: 'role', label: 'Role', get: t => t.role || '', width: 160 },
    { key: 'connector', label: 'Connector', get: t => t.connectorName || '', width: 150 }
];

function ThreadRow({ t }) {
    const color = stateColor(t.state);
    return (
        <tr className={'cursor-pointer' + (store.selectedThreadId === t.threadId ? ' selected' : '')}
            title="Click or press Space to select; double-click or press Enter for details and the stack trace"
            tabIndex={0} aria-label={`Thread ${t.name}, ${t.state}`}
            aria-selected={store.selectedThreadId === t.threadId}
            onClick={() => selectThread(t.threadId)}
            onKeyDown={e => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (e.key === ' ') selectThread(t.threadId);
                    else if (!e.repeat) openThread(t.threadId);
                }
            }} onDoubleClick={() => openThread(t.threadId)}>
            <td className="truncate mono" title={t.name}>{t.name}</td>
            <td title={t.state} className="font-[650]" style={color ? { color } : null}>
                {t.state}{t.deadlocked ? ' ⚠' : ''}
            </td>
            <td className="num">{t.cpuMs >= 0 ? t.cpuMs : '—'}</td>
            <td className="num">{formatAllocationRate(displayedAllocationRate(t))}</td>
            <td>{t.category}</td>
            <td className="num">{t.blockedCount}</td>
            <td className="num">{t.waitedCount}</td>
            <td className="truncate" title={`${t.channelName || ''} [${t.channelId || 'unassigned'}]${t.savedChannelName && t.savedChannelName !== t.channelName ? `; saved name: ${t.savedChannelName}` : ''}`}>{t.channelName || t.channelId || ''}</td>
            <td className="truncate" title={`${associationLabel(t.associationKind)}; ${t.resolutionStatus}${t.matchReason ? ': ' + t.matchReason : ''}`}>{associationLabel(t.associationKind)}</td>
            <td className="truncate" title={t.role || ''}>{t.role || ''}</td>
            <td className="truncate" title={t.connectorName || ''}>{t.connectorName || ''}</td>
        </tr>
    );
}

/* ---- the dashboard tab ------------------------------------------------------ */

function SamplingField({ name, label, unit, value }) {
    const { min, max } = SAMPLING_FIELDS[name];
    const [draft, setDraft] = React.useState(null);
    const [invalid, setInvalid] = React.useState(false);
    const errorId = React.useId();
    const session = activeSamplingSession();
    const pending = React.useRef(null);
    const applyDraft = () => {
        const edit = pending.current;
        pending.current = null;
        if (edit) setSamplingSetting(name, edit.value, edit.session);
    };
    // The host can unmount a dock tab on pointer-down before the input blurs.
    React.useEffect(() => applyDraft, [name, session]);

    const commit = input => {
        if (draft === null) return;
        if (!input.validity.valid) {
            setInvalid(true);
            return;
        }
        applyDraft();
        setDraft(null);
        setInvalid(false);
    };

    return (
        <div className="thread-viewer-sampling-field">
            <label>
                <span>{label}</span>
                <input type="number" min={min} max={max} step="1" required value={draft ?? String(value)}
                    aria-invalid={invalid} aria-describedby={invalid ? errorId : undefined}
                    onChange={event => {
                        const input = event.currentTarget;
                        pending.current = input.validity.valid ? { value: input.valueAsNumber, session } : null;
                        setDraft(input.value);
                        if (input.validity.valid) setInvalid(false);
                    }}
                    onBlur={event => commit(event.currentTarget)}
                    onKeyDown={event => {
                        if (event.key === 'Enter') commit(event.currentTarget);
                    }} />
                <span>{unit}</span>
            </label>
            {invalid && <span id={errorId} role="status" className="thread-viewer-sampling-error">
                Enter a whole number from {min} to {max}.
            </span>}
        </div>
    );
}

function ThreadViewerTab() {
    ensureStyle();

    // Subscribe to the module-scope session; re-render on every store change.
    const [, force] = React.useReducer(x => x + 1, 0);
    React.useEffect(() => {
        store.listeners.add(force);
        store.mountedViews++;
        syncSamplingSettings();
        syncWithServer();
        return () => {
            store.listeners.delete(force);
            store.mountedViews--;
            if (!needsSettingsRetry()) clearSettingsRetry();
        };
    }, []);

    const { monitoring, starting, snapshot, error, notInstalledStatus, filters, sort, sampling, heapHistory } = store;
    const visibleHeapHistory = React.useMemo(() => heapHistoryWithin(heapHistory, sampling.historyMinutes),
        [heapHistory, sampling.historyMinutes]);
    const saveStates = Object.values(store.samplingSaveState);
    const controlGeneration = store.samplingGeneration;
    const unresolvedRun = !!store.runId && !monitoring && !starting && !store.deactivating;
    const awaitingEngine = !store.samplingSession?.verifiedKey &&
        (Object.keys(store.samplingEdits).length > 0 || Object.keys(store.samplingReservations).length > 0);
    const settingsControl = (
        <div key={samplingUserId()} className="thread-viewer-sampling">
            <SamplingField name="intervalSeconds" label="Sample every" unit="s" value={sampling.intervalSeconds} />
            <SamplingField name="historyMinutes" label="Chart window" unit="min" value={sampling.historyMinutes} />
        </div>
    );

    const setFilter = (key, value) => {
        store.filters = { ...store.filters, [key]: value };
        emit();
    };

    const clearFilters = () => {
        store.filters = { search: '', channel: '', category: '', state: '', association: '' };
        emit();
    };

    const setSort = (key) => {
        const col = COLUMNS.find(c => c.key === key);
        store.sort = (sort.key === key)
            ? { key, dir: sort.dir === 'desc' ? 'asc' : 'desc' }
            : { key, dir: col && col.num ? 'desc' : 'asc' };
        emit();
    };

    const rows = filteredThreads();
    const channels = channelOptions(snapshot, filters.channel);
    const categories = categoryOptions(snapshot, filters.category);
    const associations = [...new Set([
        'execution', 'ownership', 'management', 'unassigned',
        ...(snapshot?.threads || []).map(t => t.associationKind), filters.association
    ])].filter(Boolean);

    // Status line — Swing statusLabel parity.
    let status;
    if (starting) {
        status = 'Starting monitoring…';
    } else if (store.deactivating) {
        status = 'Stopping monitoring on the engine…';
    } else if (store.controlStatus) {
        status = {
            startUnconfirmed: 'The engine has not confirmed the start. Start again or stop this run.',
            stopUnconfirmed: 'Local polling stopped. The engine has not confirmed the stop.',
            superseded: 'Local polling stopped. A newer monitoring run is active on the engine.',
            ended: 'This monitoring run ended before capture started.'
        }[store.controlStatus];
    } else if (monitoring) {
        status = snapshot
            ? `Threads: ${snapshot.totalThreadCount}  |  Daemon: ${snapshot.daemonThreadCount}  |  Peak: ${snapshot.peakThreadCount}`
            : 'Starting…';
        if (error) status = 'Error: ' + error;
    } else {
        status = snapshot
            ? `Monitoring stopped. (Last snapshot: ${snapshot.totalThreadCount} threads)`
            : 'Monitoring stopped.';
    }

    let emptyText = null;
    if (notInstalledStatus !== null) {
        emptyText = `Thread Viewer is unavailable on this engine (HTTP ${notInstalledStatus}). `
            + 'Check that matching Thread Viewer components are installed and reconnect.';
    } else if (!snapshot) {
        emptyText = monitoring
            ? (error ? `Thread snapshot unavailable: ${error}` : 'Waiting for the first thread snapshot…')
            : 'Click Start Monitoring to begin capturing thread snapshots.';
    } else if (!rows.length) {
        emptyText = 'No threads match the current filters.';
    }

    return (
        <div className="thread-viewer-panel flex flex-col h-full min-h-0">
            <div className="taskbar thread-viewer-toolbar">
                <button type="button" className={'btn btn-sm ' + (monitoring ? '' : 'btn-primary')}
                    disabled={starting}
                    onClick={monitoring ? stopMonitoring : startMonitoring}>
                    {monitoring ? 'Stop Monitoring' : 'Start Monitoring'}
                </button>
                <button type="button" className="btn btn-sm" disabled={!monitoring}
                    title="Fetch a snapshot now" onClick={fetchSnapshot}>
                    Refresh Now
                </button>
                <button type="button" className="btn btn-sm" disabled={!snapshot || !snapshot.threads.length}
                    title="Export a jstack-compatible thread dump" onClick={exportThreadDump}>
                    Export Thread Dump
                </button>
                <button type="button" className="btn btn-sm"
                    disabled={!!emptyText || !rows.some(t => t.threadId === store.selectedThreadId)}
                    title="Open the selected thread's details and stack trace"
                    onClick={() => openThread(store.selectedThreadId)}>
                    Details
                </button>
                <span className="sep" />
                <input type="text" placeholder="Search threads / stacks…" aria-label="Search thread, channel, connector, role or stack trace"
                    className="thread-viewer-search"
                    value={filters.search}
                    onChange={(e) => setFilter('search', e.target.value)} />
                <select value={filters.channel}
                    title="Filter by stable channel ID" aria-label="Filter by channel"
                    onChange={(e) => setFilter('channel', e.target.value)}>
                    <option value="">All Channels</option>
                    {channels.map(c => <option key={c.id} value={c.id} title={c.title}>{c.label}</option>)}
                </select>
                <select value={filters.category}
                    title="Filter by thread category" aria-label="Filter by thread category"
                    onChange={(e) => setFilter('category', e.target.value)}>
                    <option value="">All Categories</option>
                    {categories.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={filters.state}
                    title="Filter by thread state" aria-label="Filter by thread state"
                    onChange={(e) => setFilter('state', e.target.value)}>
                    <option value="">All States</option>
                    {STATES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <select value={filters.association}
                    title="Current execution, persistent channel ownership, or channel management"
                    aria-label="Filter by channel association"
                    onChange={e => setFilter('association', e.target.value)}>
                    <option value="">All Associations</option>
                    {associations.map(kind => <option key={kind} value={kind}>{associationLabel(kind)}</option>)}
                </select>
                <button type="button" className="btn btn-sm" onClick={clearFilters}>Clear Filters</button>
            </div>
            <div className="thread-viewer-diagnostics">
                {awaitingEngine && <span role="status">Keep this tab open and stay signed in until the engine is identified. Signing out will discard these sampling changes.</span>}
                {saveStates.includes('unsaved') ? <span role="status">Browser storage could not save your sampling preferences.{' '}
                    <button type="button" className="btn" onClick={retrySamplingSave}>Retry save</button></span>
                    : saveStates.includes('saving') && <span role="status">Saving sampling preferences…</span>}
                {snapshot && snapshot.deadlockDetected && (
                    <span role="alert" className="text-err font-bold">DEADLOCK DETECTED</span>
                )}
                <span role="status" className={'thread-viewer-status ' + ((error && monitoring) || unresolvedRun ? 'text-err' : 'text-text-faint')}>{status}</span>
                {unresolvedRun &&
                    <button type="button" className="btn btn-sm" onClick={() => {
                        if (store.samplingGeneration === controlGeneration) stopMonitoring();
                    }}>{store.controlStatus === 'startUnconfirmed' ? 'Stop this run' : 'Retry stop'}</button>}
            </div>

            <HeapMemory snapshot={snapshot} history={visibleHeapHistory} settingsControl={settingsControl}
                retained={!monitoring || !store.allocationBaseline || !!error} />

            {/* scrollable thread table */}
            <div className="thread-viewer-table-viewport flex-1 min-h-0 overflow-auto">
                <table className="dt dt-resizable thread-viewer w-full table-fixed"
                    style={{ minWidth: COLUMNS.reduce((sum, col) => sum + (store.colWidths[col.key] ?? col.width ?? 140), 0) + 'px' }}>
                    <colgroup>
                        {COLUMNS.map((col, i) => (
                            <col key={col.key}
                                style={i < COLUMNS.length - 1
                                    ? { width: (store.colWidths[col.key] ?? col.width ?? 140) + 'px' }
                                    : null} />
                        ))}
                    </colgroup>
                    <thead>
                        <tr>
                            {COLUMNS.map((col, i) => (
                                <th key={col.key} scope="col"
                                    className="sortable"
                                    title={col.title || ('Sort by ' + col.label)}
                                    aria-sort={sort.key === col.key ? (sort.dir === 'desc' ? 'descending' : 'ascending') : undefined}>
                                    <button type="button" className="thread-viewer-sort" onClick={() => setSort(col.key)}
                                        aria-label={'Sort by ' + col.label}>
                                    {col.label}
                                    {sort.key === col.key ? <span className="sort-arrow" aria-hidden="true">{sort.dir === 'desc' ? '▼' : '▲'}</span> : null}
                                    </button>
                                    {i < COLUMNS.length - 1 ? (
                                        <div className="col-resize" title=""
                                            onPointerDown={(e) => startResize(e, col.key)}
                                            onClick={(e) => e.stopPropagation()} />
                                    ) : null}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {emptyText ? (
                            <tr><td colSpan={COLUMNS.length} className="text-text-faint p-3">{emptyText}</td></tr>
                        ) : (
                            rows.map(t => <ThreadRow key={t.threadId} t={t} />)
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

export function register(platform) {
    let userId = samplingUserId();
    if (userId) activeSamplingSession();
    platform.store?.subscribe?.('user', () => {
        const nextUserId = samplingUserId();
        if (nextUserId !== userId) {
            userId = nextUserId;
            resetSession();
            if (userId) activeSamplingSession();
            if (userId && store.mountedViews) {
                syncSamplingSettings();
                syncWithServer();
            }
        }
    });
    platform.registerDashboardTab({
        id: 'thread-viewer',
        label: 'Thread Viewer',
        order: 40,
        // Declared in ThreadViewerServerPlugin's ExtensionPermission taskNames →
        // "View Thread Viewer". RBAC hides the tab for roles without it; with no
        // RBAC plugin the tab is always visible.
        task: 'doShowThreadViewer',
        component: ThreadViewerTab
    });
}
