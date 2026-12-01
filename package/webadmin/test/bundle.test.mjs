import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { IDBFactory } from 'fake-indexeddb';
import { asList } from './wire-fixture.mjs';

// Run the actual served bundle, substituting only the public host boundary.
const compiled = readFileSync(new URL('../web/plugin.js', import.meta.url), 'utf8');
const script = compiled.replace(/import \{ platform \} from "@oie\/web-shell";/, 'const platform = globalThis.platform;')
    .replace(/export \{\s*register\s*\};?\s*$/, '')
    + '\nglobalThis.subject = { store, emit, ThreadViewerTab, ThreadRow, showDetail, copyText, normalizeSnapshot, buildThreadDump, '
    + 'fetchSnapshot, startMonitoring, stopMonitoring, resetSession, filteredThreads, HeapMemory, HeapTrend, '
    + 'syncSamplingSettings, setSamplingSetting, SamplingField, register };';

function fixture(widths = null, preferences = new Map(), clock = Date, indexedDB, sessionStorage) {
    const toasts = [], dialogs = [];
    const state = new Map([['user', { id: 1 }]]);
    const subscriptions = new Map();
    const timers = new Map();
    const node = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(),
        replaceChildren(...next) { this.children = next; } });
    const platform = {
        React: { useReducer: () => [0, () => {}], useEffect: () => {}, useRef: () => ({ current: null }),
            useMemo: compute => compute(), useState: value => [value, () => {}], useId: () => 'field-error',
            createElement: node },
        api: { asList, parseBody: text => JSON.parse(text)['com.mirth.connect.plugins.threadviewer.shared.ThreadSnapshot'],
            server: { id: async () => 'engine-a' } },
        store: { getState: key => state.get(key), subscribe: (key, listener) => subscriptions.set(key, listener) },
        registerDashboardTab() {},
        router: { currentPath: () => '/dashboard' },
        ui: { h: (type, attrs, ...children) => {
            // The host DOM helper accepts h(tag, text/node/children) as well as
            // h(tag, attributes, ...children); JSX createElement does not.
            if (attrs && (typeof attrs !== 'object' || Array.isArray(attrs) || Array.isArray(attrs.children))) {
                return node(type, null, attrs, ...children);
            }
            return node(type, attrs, ...children);
        }, fmtDate: millis => `Host timestamp ${millis}`, toast: (...args) => toasts.push(args), modal: options => {
            dialogs.push(options);
            return { close: () => options.onClose?.() };
        } }
    };
    const navigator = {};
    let nextTimer = 0;
    const localStorage = {
        getItem: key => key === 'thread-viewer.column-widths' ? widths : preferences.get(key) ?? null,
        setItem: (key, value) => preferences.set(key, value),
        get length() { return preferences.size; },
        key: index => [...preferences.keys()][index] ?? null,
        removeItem: key => preferences.delete(key)
    };
    const document = { getElementById: () => ({}), cookie: 'oie-login=' + 'a'.repeat(32) };
    const context = vm.createContext({ platform, navigator, localStorage, sessionStorage, document, indexedDB, Date: clock,
        setTimeout: (callback, delay) => {
            timers.set(++nextTimer, { callback, delay });
            return nextTimer;
        },
        clearTimeout: timer => timers.delete(timer)
    });
    vm.runInContext(script, context);
    const setUser = user => {
        state.set('user', user);
        subscriptions.get('user')?.(user);
    };
    return { ...context.subject, dialogs, toasts, navigator, api: platform.api,
        platform, timers, setUser, localStorage, document };
}

const raw = (name = 'Original', channelId = 'channel-1') => ({ timestamp: 1234,
    threads: [{ threadId: 90, name, channelId, channelName: name, state: 'RUNNABLE',
        role: 'Writer', associationKind: 'execution', resolutionStatus: 'matched', matchReason: 'Validated ID',
        connectorName: 'Send (1) Backup', connectorMetadataId: 1, stackTrace: { string: ['test.Class.run(Class.java:1)'] } }],
    channels: [{ id: channelId, name, deployed: true }] });
const collect = (tree, predicate) => {
    const matches = [];
    if (tree && typeof tree === 'object') {
        if (predicate(tree)) matches.push(tree);
        for (const child of tree.children || []) matches.push(...collect(child, predicate));
    }
    return matches;
};
const textContent = tree => typeof tree === 'string' ? tree : tree?.children?.map(textContent).join(' ') || '';
const detailsButton = f => {
    const buttons = collect(f.ThreadViewerTab(), n => n.type === 'button' && n.children.includes('Details'));
    assert.equal(buttons.length, 1, 'There is one Details action in the toolbar');
    return buttons[0];
};
const keyEvent = (key, extra = {}) => {
    const target = {};
    return { key, target, currentTarget: target, preventDefault() {}, ...extra };
};

test('compiled table exposes stable filter IDs, keyboard sorting and horizontal scroll', () => {
    const f = fixture('{"name":5000,"state":"bad","cpu":-1}');
    f.store.snapshot = f.normalizeSnapshot(raw());
    f.store.filters.channel = 'channel-1';
    const tree = f.ThreadViewerTab();
    const channel = collect(tree, n => n.type === 'select' && n.props['aria-label'] === 'Filter by channel')[0];
    assert.equal(channel.props.value, 'channel-1');
    assert.equal(collect(channel, n => n.type === 'option')[1].props.value, 'channel-1');
    assert.ok(collect(tree, n => n.type === 'button' && n.props['aria-label'] === 'Sort by Role').length);
    const viewport = collect(tree, n => n.props.className?.split(/\s+/).includes('thread-viewer-table-viewport'))[0];
    assert.ok(viewport?.props.className.split(/\s+/).includes('overflow-auto'));
    const table = collect(tree, n => n.type === 'table')[0];
    assert.ok(Number.parseInt(table.props.style.minWidth, 10) > 1000);
    assert.equal(f.store.colWidths.name, 2000);
    assert.equal(f.store.colWidths.cpu, 50);
    assert.equal(f.store.colWidths.state, undefined);
    const row = f.ThreadRow({ t: f.store.snapshot.threads[0] });
    assert.equal(row.props.tabIndex, 0);
    let prevented = false;
    const rowElement = {};
    row.props.onKeyDown({ key: 'Enter', target: rowElement, currentTarget: rowElement,
        preventDefault: () => { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(f.dialogs.length, 1);
    f.dialogs[0].onClose();
});

test('click and Space select a row; the single toolbar Details action opens the selected thread', () => {
    const f = fixture();
    f.store.snapshot = f.normalizeSnapshot(raw());
    const row = f.ThreadRow({ t: f.store.snapshot.threads[0] });
    assert.equal(collect(row, n => n.type === 'button').length, 0);
    assert.equal(row.props['aria-selected'], false);
    assert.equal(detailsButton(f).props.disabled, true);
    row.props.onClick();
    assert.equal(f.store.selectedThreadId, 90);
    assert.equal(f.dialogs.length, 0);
    const selected = f.ThreadRow({ t: f.store.snapshot.threads[0] });
    assert.equal(selected.props['aria-selected'], true);
    assert.match(selected.props.className, /\bselected\b/);
    assert.equal(detailsButton(f).props.disabled, false);
    detailsButton(f).props.onClick();
    assert.equal(f.dialogs.length, 1);
    assert.match(f.dialogs[0].title, /id=90/);
    f.dialogs[0].onClose();
    f.store.selectedThreadId = null;
    let prevented = false;
    row.props.onKeyDown(keyEvent(' ', { preventDefault: () => { prevented = true; } }));
    assert.equal(prevented, true);
    assert.equal(f.store.selectedThreadId, 90);
    assert.equal(f.dialogs.length, 1);
});

test('double-click and Enter select and activate once; key repeats and descendant events do not activate', () => {
    const f = fixture();
    f.store.snapshot = f.normalizeSnapshot(raw());
    const row = f.ThreadRow({ t: f.store.snapshot.threads[0] });
    let selectionRenders = 0;
    const onSelection = () => { selectionRenders++; };
    f.store.listeners.add(onSelection);
    row.props.onClick();
    row.props.onClick();
    assert.equal(f.dialogs.length, 0);
    row.props.onDoubleClick();
    assert.equal(f.dialogs.length, 1);
    assert.equal(f.store.selectedThreadId, 90);
    assert.equal(selectionRenders, 1, 'Double-click only redraws selection once');
    f.store.listeners.delete(onSelection);
    f.dialogs[0].onClose();
    f.store.selectedThreadId = null;
    row.props.onKeyDown(keyEvent('Enter', { repeat: true }));
    row.props.onKeyDown(keyEvent('Enter', { target: {},
        preventDefault: () => assert.fail('Ignore descendant key events') }));
    assert.equal(f.dialogs.length, 1);
    row.props.onKeyDown(keyEvent('Enter'));
    assert.equal(f.dialogs.length, 2);
    assert.equal(f.store.selectedThreadId, 90);
    f.dialogs[1].onClose();
    assert.equal(f.store.listeners.size, 0);
});

test('selection survives sorting, reassignment, stopped monitoring and transient errors; actions use current state', () => {
    const f = fixture();
    f.store.snapshot = f.normalizeSnapshot(raw());
    const staleRow = f.ThreadRow({ t: f.store.snapshot.threads[0] });
    staleRow.props.onClick();
    const staleButton = detailsButton(f);
    const next = raw('Reassigned', 'channel-2');
    next.threads.push({ ...raw('Other').threads[0], threadId: 91 });
    f.store.snapshot = f.normalizeSnapshot(next);
    f.store.error = 'Temporary disconnect';
    f.emit();
    const tree = f.ThreadViewerTab();
    collect(tree, n => n.type === 'button' && n.props['aria-label'] === 'Sort by Thread Name')[0].props.onClick();
    assert.equal(f.store.selectedThreadId, 90);
    assert.equal(detailsButton(f).props.disabled, false);
    staleRow.props.onDoubleClick();
    assert.match(textContent(f.dialogs[0].body), /Reassigned/);
    assert.doesNotMatch(textContent(f.dialogs[0].body), /Original/);
    f.dialogs[0].onClose();
    f.ThreadRow({ t: f.store.snapshot.threads[1] }).props.onClick();
    staleButton.props.onClick();
    assert.match(f.dialogs[1].title, /id=91/);
    f.dialogs[1].onClose();
});

test('filtering, disappearance and an unavailable plugin clear selection without later resurrection', () => {
    for (const change of ['filter', 'removed', 'not-installed', 'no-snapshot']) {
        const f = fixture();
        f.store.snapshot = f.normalizeSnapshot(raw());
        f.ThreadRow({ t: f.store.snapshot.threads[0] }).props.onClick();
        if (change === 'filter') {
            const search = collect(f.ThreadViewerTab(), n => n.type === 'input')[0];
            search.props.onChange({ target: { value: 'no matching thread' } });
        } else {
            if (change === 'removed') f.store.snapshot = f.normalizeSnapshot({ threads: [] });
            if (change === 'not-installed') f.store.notInstalledStatus = 404;
            if (change === 'no-snapshot') f.store.snapshot = null;
            f.emit();
        }
        assert.equal(f.store.selectedThreadId, null, change);
        assert.equal(detailsButton(f).props.disabled, true, change);
        f.store.filters.search = '';
        f.store.notInstalledStatus = null;
        f.store.snapshot = f.normalizeSnapshot(raw());
        f.emit();
        assert.equal(detailsButton(f).props.disabled, true, change);
        assert.equal(f.dialogs.length, 0);
    }
});

test('stale row and toolbar callbacks cannot open a thread that is gone or hidden before render', () => {
    for (const change of ['filter', 'removed', 'not-installed', 'reassigned-outside-filter']) {
        const f = fixture();
        f.store.snapshot = f.normalizeSnapshot(raw());
        f.store.filters.channel = 'channel-1';
        const staleRow = f.ThreadRow({ t: f.store.snapshot.threads[0] });
        staleRow.props.onClick();
        const staleButton = detailsButton(f);
        if (change === 'filter') f.store.filters.search = 'no matching thread';
        if (change === 'removed') f.store.snapshot = f.normalizeSnapshot({ threads: [] });
        if (change === 'not-installed') f.store.notInstalledStatus = 404;
        if (change === 'reassigned-outside-filter') f.store.snapshot = f.normalizeSnapshot(raw('New channel', 'channel-2'));
        // Deliberately do not emit/re-render: handlers must re-check action-time state.
        staleButton.props.onClick();
        staleRow.props.onDoubleClick();
        staleRow.props.onKeyDown(keyEvent('Enter'));
        assert.equal(f.dialogs.length, 0, change);
        assert.equal(detailsButton(f).props.disabled, true, change);
    }
});

test('detail dialog follows reassignment by thread ID, copies the displayed sample and releases its listener', async () => {
    const f = fixture();
    let copied;
    f.navigator.clipboard = { writeText: async text => { copied = text; } };
    f.store.monitoring = true;
    f.store.snapshot = f.normalizeSnapshot(raw());
    f.showDetail(f.store.snapshot.threads[0]);
    const dialog = f.dialogs[0];
    assert.match(textContent(dialog.body), /Original/);
    assert.match(textContent(dialog.body), /Captured Host timestamp 1234/);
    assert.equal(f.store.listeners.size, 1);
    f.store.snapshot = f.normalizeSnapshot({ ...raw('New assignment', 'channel-2'), timestamp: 2234 });
    f.emit();
    assert.match(textContent(dialog.body), /New assignment/);
    assert.doesNotMatch(textContent(dialog.body), /Original/);
    assert.match(textContent(dialog.body), /Captured Host timestamp 2234/);
    await dialog.buttons[0].onClick();
    assert.match(copied, /Channel: New assignment \[channel-2\]/);
    f.store.snapshot = f.normalizeSnapshot({ timestamp: 3234, threads: [] });
    f.emit();
    assert.match(textContent(dialog.body), /Thread no longer present/);
    assert.match(textContent(dialog.body), /Captured Host timestamp 2234/);
    await dialog.buttons[0].onClick();
    assert.match(copied, /Thread no longer present; last captured sample/);
    assert.match(copied, /Channel: New assignment \[channel-2\]/);
    dialog.onClose();
    assert.equal(f.store.listeners.size, 0);
});

test('clipboard feedback awaits success and reports asynchronous rejection', async () => {
    const f = fixture();
    let reject;
    f.navigator.clipboard = { writeText: () => new Promise((resolve, fail) => { reject = fail; }) };
    const pending = f.copyText('sample');
    assert.equal(f.toasts.length, 0);
    reject(new Error('Permission denied'));
    await pending;
    assert.equal(f.toasts.length, 1);
    assert.match(f.toasts[0][0], /Could not copy.*Permission denied/);
    assert.equal(f.toasts[0][1], 'warn');
});

test('attribution details do not alter jstack export format', () => {
    const f = fixture();
    const s = f.normalizeSnapshot(raw());
    s.threads[0].jstackDump = '"Original" #90\n   java.lang.Thread.State: RUNNABLE\n\tat test.Class.run(Class.java:1)\n';
    const dump = f.buildThreadDump(s);
    assert.ok(dump.includes(s.threads[0].jstackDump));
    assert.doesNotMatch(dump, /Association:|Match reason:|Saved channel name:/);
    assert.match(dump, /Found 0 deadlocks/);
});

const MiB = 1024 ** 2;
const MB = 1_000_000;

function memorySample(uptime, allocatedBytes) {
    const snapshot = raw();
    return { ...snapshot, jvmStartTimeMillis: 1000, sampleUptimeMillis: uptime,
        heapUsedBytes: 384 * MiB, heapCommittedBytes: 512 * MiB, heapMaxBytes: 1024 * MiB,
        threads: [{ ...snapshot.threads[0], allocatedBytes }] };
}

function wireSample(uptime, allocatedBytes) {
    return JSON.stringify({ 'com.mirth.connect.plugins.threadviewer.shared.ThreadSnapshot': memorySample(uptime, allocatedBytes) });
}

test('fetches raw engine JSON and keeps a one-byte delta near the Java long limit', async () => {
    const f = fixture();
    f.store.monitoring = true;
    let samples = 0;
    f.api.get = async (path, params, options) => {
        assert.equal(path, '/extensions/threadviewer/threads');
        assert.equal(options.raw, true);
        const bytes = ['9223372036854775806', '9223372036854775807'][samples++];
        return wireSample(samples * 1000, 0).replace('"allocatedBytes":0', '"allocatedBytes":' + bytes);
    };
    await f.fetchSnapshot();
    await f.fetchSnapshot();
    assert.equal(f.store.snapshot.threads[0].allocatedMBPerSecond, 0.000001);
});

test('a failed read retains the sample, and rates resume using elapsed time between successful reads', async () => {
    const f = fixture();
    f.store.monitoring = true;
    f.api.get = async () => wireSample(5000, 10 * MB);
    await f.fetchSnapshot();
    const first = f.store.snapshot;
    assert.equal(first.threads[0].allocatedMBPerSecond, null);

    f.api.get = async () => { throw new Error('Engine temporarily unavailable'); };
    await f.fetchSnapshot();
    assert.equal(f.store.snapshot, first);
    assert.equal(f.store.heapHistory.length, 1);
    assert.match(f.store.error, /temporarily unavailable/);

    f.api.get = async () => wireSample(13000, 30 * MB);
    await f.fetchSnapshot();
    assert.equal(f.store.snapshot.threads[0].allocatedMBPerSecond, 2.5);
    assert.equal(textContent(collect(f.ThreadRow({ t: f.store.snapshot.threads[0] }), n => n.type === 'td')[3]), '2.50');
    assert.equal(f.store.heapHistory.length, 2);
    assert.equal(f.store.error, null);
});

const monitoringPath = '/extensions/threadviewer/monitoring';
const inactiveRun = { runId: 'next', active: false };
const withInactiveRun = capture => async (path, ...args) =>
    path === monitoringPath ? inactiveRun : capture(path, ...args);
const confirmControl = async path => path.endsWith('/activate') ? { ...inactiveRun, active: true } : inactiveRun;

test('stopped rates remain visible and earlier requests cannot mutate a new or reset session', async () => {
    const f = fixture();
    f.store.monitoring = true;
    f.store.runId = 'old';
    f.api.post = confirmControl;
    f.api.get = async () => wireSample(1000, 10 * MB);
    await f.fetchSnapshot();
    f.api.get = async () => wireSample(3000, 20 * MB);
    await f.fetchSnapshot();

    let finishOld;
    f.api.get = () => new Promise(resolve => { finishOld = resolve; });
    const oldCapture = f.fetchSnapshot();
    f.stopMonitoring();
    assert.equal(f.store.snapshot.threads[0].allocatedMBPerSecond, 5);
    assert.equal(f.store.heapHistory.length, 2);

    let finishNew;
    f.api.get = withInactiveRun(() => new Promise(resolve => { finishNew = resolve; }));
    await f.startMonitoring();
    assert.match(textContent(collect(f.ThreadRow({ t: f.store.snapshot.threads[0] }), n => n.type === 'td')[3]), /—/);
    finishNew(wireSample(4500, 35 * MB));
    await new Promise(setImmediate);
    const newSample = f.store.snapshot;
    assert.equal(newSample.sampleUptimeMillis, 4500);
    assert.equal(newSample.threads[0].allocatedMBPerSecond, null);
    assert.equal(f.store.heapHistory.length, 1);
    finishOld(wireSample(4000, 30 * MB));
    await oldCapture;
    assert.equal(f.store.snapshot, newSample);

    let finishReset;
    f.api.get = () => new Promise(resolve => { finishReset = resolve; });
    const resetCapture = f.fetchSnapshot();
    f.resetSession();
    finishReset(wireSample(5500, 50 * MB));
    await resetCapture;
    assert.equal(f.store.snapshot, null);
    assert.equal(f.store.heapHistory.length, 0);
    assert.equal(f.store.timer, null);
});

test('an interrupted restart retains the chart until the first successful replacement capture', async () => {
    const f = fixture();
    f.api.post = confirmControl;
    f.store.monitoring = true;
    f.store.runId = 'old';
    f.api.get = async () => wireSample(1000, 10 * MB);
    await f.fetchSnapshot();
    f.api.get = async () => wireSample(2000, 20 * MB);
    await f.fetchSnapshot();
    f.stopMonitoring();
    const history = f.store.heapHistory;
    const snapshot = f.store.snapshot;
    assert.equal(history.length, 2);

    f.api.get = withInactiveRun(async () => { throw new Error('Engine temporarily unavailable'); });
    await f.startMonitoring();
    await new Promise(setImmediate);
    assert.match(f.store.error, /temporarily unavailable/);
    assert.equal(f.store.heapHistory, history);
    let deliver;
    f.api.get = () => new Promise(resolve => { deliver = resolve; });
    const retry = f.fetchSnapshot();
    f.stopMonitoring();
    deliver(wireSample(3000, 30 * MB));
    await retry;
    assert.equal(f.store.heapHistory, history);
    assert.equal(f.store.snapshot, snapshot);

    f.api.get = withInactiveRun(async () => wireSample(4000, 40 * MB));
    await f.startMonitoring();
    await new Promise(setImmediate);
    assert.deepEqual([...f.store.heapHistory].map(point => point.sampleUptimeMillis), [4000]);
    assert.equal(f.store.snapshot.threads[0].allocatedMBPerSecond, null);
});

test('restart waits for an outstanding stop and drops a queued start after sign-out', async () => {
    for (const outcome of ['success', 'failure', 'sign-out']) {
        const f = fixture();
        f.store.monitoring = true;
        f.store.runId = 'old';
        const calls = [];
        let finishStop;
        f.api.post = path => {
            calls.push(path);
            if (path.endsWith('/deactivate')) return new Promise((resolve, reject) => {
                finishStop = () => outcome === 'failure' ? reject(new Error('Disconnected')) : resolve(inactiveRun);
            });
            return confirmControl(path);
        };
        f.api.get = withInactiveRun(async () => wireSample(1000, MB));
        f.stopMonitoring();
        const restart = f.startMonitoring();
        await f.startMonitoring();
        assert.deepEqual(calls, [monitoringPath + '/old/deactivate']);
        if (outcome === 'sign-out') f.resetSession();
        finishStop();
        await restart;
        assert.equal(f.store.monitoring, outcome !== 'sign-out');
        assert.equal(calls.filter(path => path.endsWith('/activate')).length, outcome === 'sign-out' ? 0 : 1);
    }
});

test('an interrupted stop retains the snapshot and offers an idempotent retry', async () => {
    const f = fixture();
    f.store.monitoring = true;
    f.store.runId = 'old';
    f.api.get = withInactiveRun(async () => wireSample(1000, MB));
    await f.fetchSnapshot();
    const snapshot = f.store.snapshot;
    let attempts = 0;
    f.api.post = async path => {
        if (++attempts === 1) throw new Error('Connection lost');
        return confirmControl(path);
    };
    f.stopMonitoring();
    assert.match(textContent(f.ThreadViewerTab()), /Stopping monitoring on the engine/);
    await f.store.deactivating;
    assert.equal(f.store.monitoring, false);
    assert.equal(f.store.snapshot, snapshot);
    const tab = f.ThreadViewerTab();
    assert.match(textContent(tab), /engine has not confirmed the stop/);
    const retry = collect(tab, n => n.type === 'button' && n.children.includes('Retry stop'))[0];
    retry.props.onClick();
    retry.props.onClick();
    await f.store.deactivating;
    assert.equal(attempts, 2);
    assert.match(textContent(f.ThreadViewerTab()), /Monitoring stopped/);
    assert.doesNotMatch(textContent(f.ThreadViewerTab()), /Retry stop/);
    await f.startMonitoring();
    retry.props.onClick();
    assert.equal(f.store.monitoring, true);
});

test('a lost Start reply resumes the acknowledged run or leaves a scoped stop available', async () => {
    for (const recovery of ['active', 'inactive', 'offline']) {
        const f = fixture();
        let reads = 0;
        f.api.get = async path => {
            if (path !== monitoringPath) return wireSample(1000, MB);
            if (++reads === 1) return inactiveRun;
            if (recovery === 'offline') throw new Error('Offline');
            return { ...inactiveRun, active: recovery === 'active' };
        };
        const calls = [];
        f.api.post = async path => {
            calls.push(path);
            if (path.endsWith('/activate')) throw new Error('Reply lost');
            return { runId: 'later', active: false };
        };
        await f.startMonitoring();
        assert.equal(f.store.monitoring, recovery === 'active');
        if (recovery !== 'active') {
            if (recovery === 'offline') await f.startMonitoring();
            assert.deepEqual(f.toasts, []);
            const tab = f.ThreadViewerTab();
            assert.match(textContent(tab), /has not confirmed the start/);
            collect(tab, n => n.type === 'button' && n.children.includes('Stop this run'))[0].props.onClick();
        } else {
            f.stopMonitoring();
        }
        await f.store.deactivating;
        assert.deepEqual(calls, [monitoringPath + '/next/activate', monitoringPath + '/next/deactivate']);
        assert.equal(f.store.runId, null);
    }
});

test('retrying a stop after another client starts never retargets the new run', async () => {
    const f = fixture();
    f.store.runId = 'old';
    f.store.monitoring = true;
    const calls = [];
    f.api.post = async path => {
        calls.push(path);
        if (calls.length === 1) throw new Error('Stop acknowledgement lost');
        return { runId: 'newer', active: true };
    };
    f.stopMonitoring();
    await f.store.deactivating;
    f.stopMonitoring();
    await f.store.deactivating;
    assert.deepEqual(calls, Array(2).fill(monitoringPath + '/old/deactivate'));
    assert.match(textContent(f.ThreadViewerTab()), /newer monitoring run is active/);
    assert.equal(f.store.runId, null);
});

test('a restart retires an outstanding stop before it can affect the next run', async () => {
    const f = fixture();
    f.store.runId = 'old';
    f.store.monitoring = true;
    const calls = [];
    f.api.get = async path => path === monitoringPath ? { runId: 'old', active: true } : wireSample(1000, MB);
    f.api.post = async path => {
        calls.push(path);
        if (calls.length === 1) throw new Error('Stop delivery unknown');
        return confirmControl(path);
    };
    f.stopMonitoring();
    await f.startMonitoring();
    assert.deepEqual(calls, [monitoringPath + '/old/deactivate', monitoringPath + '/old/deactivate',
        monitoringPath + '/next/activate']);
    assert.equal(f.store.runId, 'next');
    assert.equal(f.store.monitoring, true);
});

test('heap history always has a chart area and allocation sort keeps unavailable values last', () => {
    const f = fixture();
    const snapshot = f.normalizeSnapshot(memorySample(8000, 20 * MB));
    const thread = snapshot.threads[0];
    snapshot.threads = [thread, { ...thread, threadId: 91, allocatedMBPerSecond: 10 },
        { ...thread, threadId: 92, allocatedMBPerSecond: 2 }];
    f.store.snapshot = snapshot;
    const history = [f.normalizeSnapshot(memorySample(1000, 0)), snapshot];
    const heap = f.HeapMemory({ snapshot, history, retained: true });
    assert.equal(heap.type, 'section');
    assert.equal(heap.props['aria-label'], 'JVM heap');
    assert.equal(collect(heap, n => n.type === 'details' || n.type === 'summary').length, 0);
    const summary = textContent(heap.children[0]);
    assert.match(summary, /384 MiB used.*512 MiB committed.*Last capture/);
    assert.ok(summary.includes(`${new Intl.NumberFormat().format(1024)} MiB max`));
    const chart = f.HeapTrend(heap.children[1].props);
    assert.match(collect(chart, n => n.type === 'canvas')[0].props['aria-label'], /2 samples over 7 s/);
    const legacy = f.HeapMemory({ snapshot: f.normalizeSnapshot(raw()), history: [] });
    const legacyChart = f.HeapTrend(legacy.children[1].props);
    assert.match(textContent(legacyChart), /Heap data unavailable/);
    assert.equal(collect(legacyChart, n => n.type === 'canvas')[0].props['aria-hidden'], true);

    const allocationSortButton = collect(f.ThreadViewerTab(), n => n.props['aria-label'] === 'Sort by Allocation rate (MB/s)')[0];
    allocationSortButton.props.onClick();
    assert.deepEqual(Array.from(f.filteredThreads(), t => t.threadId), [91, 92, 90]);
    const sorted = f.ThreadViewerTab();
    const headers = collect(sorted, n => n.type === 'th');
    assert.ok(headers.every(n => n.props.scope === 'col'));
    assert.equal(headers.filter(n => n.props['aria-sort'] !== undefined).length, 1);
    const allocationSortHeader = headers.find(n => n.props['aria-sort'] === 'descending');
    assert.ok(allocationSortHeader);
    allocationSortHeader.children[0].props.onClick();
    assert.deepEqual(Array.from(f.filteredThreads(), t => t.threadId), [92, 91, 90]);
});

test('deadlock and capture errors stay outside the scrolling toolbar', () => {
    const f = fixture();
    f.store.monitoring = true;
    f.store.snapshot = f.normalizeSnapshot({ ...memorySample(1000, 0), deadlockDetected: true });
    f.store.error = 'Capture failed';
    const tab = f.ThreadViewerTab();
    const toolbar = collect(tab, n => n.props.className?.split(/\s+/).includes('thread-viewer-toolbar'))[0];
    const diagnostics = collect(tab, n => n.props.className === 'thread-viewer-diagnostics')[0];
    assert.ok(toolbar && diagnostics);
    assert.equal(collect(toolbar, n => n.props.role === 'alert' || n.props.role === 'status').length, 0);
    assert.match(textContent(collect(diagnostics, n => n.props.role === 'alert')[0]), /DEADLOCK DETECTED/);
    assert.match(textContent(collect(diagnostics, n => n.props.role === 'status')[0]), /Capture failed/);
});

test('the accessible heap chart describes both series across the visible window', () => {
    const f = fixture();
    const describe = committed => {
        const used = [100, 500, 250];
        const history = committed.map((v, i) => ({ sampleUptimeMillis: i * 1000,
            heapUsedBytes: used[i] * MiB, heapCommittedBytes: v === null ? null : v * MiB }));
        const chart = f.HeapTrend({ history, maxBytes: 1024 * MiB, sampleCount: history.length });
        return collect(chart, n => n.type === 'canvas')[0].props['aria-label'];
    };
    assert.match(describe([500, 500, 500]), /Committed stayed at 500 MiB/);
    const spike = describe([500, 900, 500]);
    assert.match(spike, /Used range 100 MiB to 500 MiB/);
    assert.match(spike, /Committed range 500 MiB to 900 MiB, from 500 MiB to 500 MiB/);
    assert.match(describe([null, null, null]), /Committed values unavailable/);
});

test('sampling settings are saved independently by authenticated account and engine', async () => {
    const preferences = new Map();
    const original = fixture(null, preferences);
    await original.syncSamplingSettings();
    original.setSamplingSetting('intervalSeconds', 9);
    original.setSamplingSetting('historyMinutes', 12);
    const reload = fixture(null, preferences);
    await reload.syncSamplingSettings();
    assert.equal(reload.store.sampling.intervalSeconds, 9);
    assert.equal(reload.store.sampling.historyMinutes, 12);

    reload.register(reload.platform);
    reload.setUser({ id: 1, firstName: 'Updated profile' });
    assert.equal(reload.store.sampling.intervalSeconds, 9);
    reload.setUser({ id: 2 });
    await reload.syncSamplingSettings();
    assert.equal(reload.store.sampling.intervalSeconds, 5);
    reload.setSamplingSetting('intervalSeconds', 18);

    const otherEngine = fixture(null, preferences);
    otherEngine.api.server.id = async () => 'engine-b';
    await otherEngine.syncSamplingSettings();
    assert.equal(otherEngine.store.sampling.intervalSeconds, 5);
    otherEngine.setSamplingSetting('historyMinutes', 20);
    const readAccount = fixture(null, preferences);
    await readAccount.syncSamplingSettings();
    assert.equal(readAccount.store.sampling.intervalSeconds, 9);
    readAccount.register(readAccount.platform);
    readAccount.setUser({ id: 2 });
    await readAccount.syncSamplingSettings();
    assert.equal(readAccount.store.sampling.intervalSeconds, 18);
});

test('independent tab edits preserve both fields and pick up older saved settings', async () => {
    const preferences = new Map([['thread-viewer.sampling:["engine-a","1"]',
        JSON.stringify({ intervalSeconds: 10, historyMinutes: 7 })]]);
    const first = fixture(null, preferences);
    const second = fixture(null, preferences);
    await Promise.all([first.syncSamplingSettings(), second.syncSamplingSettings()]);
    assert.equal(first.store.sampling.intervalSeconds, 10);
    assert.equal(second.store.sampling.historyMinutes, 7);
    first.setSamplingSetting('intervalSeconds', 12);
    second.setSamplingSetting('historyMinutes', 20);
    const reopened = fixture(null, preferences);
    await reopened.syncSamplingSettings();
    assert.equal(reopened.store.sampling.intervalSeconds, 12);
    assert.equal(reopened.store.sampling.historyMinutes, 20);
});

test('tabs resolve pending edits by user action order on each field, even within one millisecond', async () => {
    const preferences = new Map();
    const clock = class extends Date { static now() { return 1700000000000; } };
    const delayed = fixture(null, preferences, clock);
    const ready = fixture(null, preferences, clock);
    await ready.syncSamplingSettings();
    let identify;
    delayed.api.server.id = () => new Promise(resolve => { identify = resolve; });
    const lookup = delayed.syncSamplingSettings();
    await Promise.resolve();

    delayed.setSamplingSetting('intervalSeconds', 12);
    ready.setSamplingSetting('intervalSeconds', 30);
    ready.setSamplingSetting('historyMinutes', 7);
    delayed.setSamplingSetting('historyMinutes', 20);
    assert.equal(delayed.store.sampling.intervalSeconds, 12);
    identify('engine-a');
    await lookup;
    for (const viewer of [delayed, fixture(null, preferences, clock)]) {
        await viewer.syncSamplingSettings();
        assert.equal(viewer.store.sampling.intervalSeconds, 30);
        assert.equal(viewer.store.sampling.historyMinutes, 20);
    }
    assert.equal([...preferences.keys()].filter(key => key.startsWith('thread-viewer.sampling:')).length, 2);
});

test('a newer tab edit survives an overlapping storage write from another tab', async () => {
    const preferences = new Map();
    const first = fixture(null, preferences);
    const second = fixture(null, preferences);
    await Promise.all([first.syncSamplingSettings(), second.syncSamplingSettings()]);
    const write = first.localStorage.setItem;
    first.localStorage.setItem = (key, value) => {
        if (key.startsWith(first.store.samplingKey)) second.setSamplingSetting('intervalSeconds', 30);
        write(key, value);
    };
    first.setSamplingSetting('intervalSeconds', 12);
    const reload = fixture(null, preferences);
    await reload.syncSamplingSettings();
    assert.equal(first.store.sampling.intervalSeconds, 30);
    assert.equal(reload.store.sampling.intervalSeconds, 30);
});

test('unresolved engine ID cannot leak settings across sessions or overwrite saved values', async () => {
    const preferences = new Map();
    const f = fixture(null, preferences);
    f.register(f.platform);
    let finishIdentity;
    f.api.server.id = () => new Promise(resolve => { finishIdentity = resolve; });
    const first = f.syncSamplingSettings();
    await Promise.resolve();
    f.setSamplingSetting('intervalSeconds', 12);
    f.setUser(null);
    finishIdentity('engine-a');
    await first;
    assert.ok(![...preferences.keys()].some(key => key.startsWith('thread-viewer.sampling:')));
    assert.equal(f.store.sampling.intervalSeconds, 5);

    f.setUser({ id: 1 });
    f.api.server.id = async () => 'engine-a';
    await f.syncSamplingSettings();
    f.setSamplingSetting('historyMinutes', 20);
    const reloaded = fixture(null, preferences);
    const next = reloaded.syncSamplingSettings();
    reloaded.setSamplingSetting('intervalSeconds', 15);
    await next;
    assert.equal(reloaded.store.sampling.historyMinutes, 20);
    assert.equal(reloaded.store.sampling.intervalSeconds, 15);

    // An explicit edit to the displayed default also wins over the pending lookup.
    const resetInterval = fixture(null, preferences);
    const lookup = resetInterval.syncSamplingSettings();
    resetInterval.setSamplingSetting('intervalSeconds', 5);
    await lookup;
    assert.equal(resetInterval.store.sampling.intervalSeconds, 5);
    assert.equal(resetInterval.store.sampling.historyMinutes, 20);

    const blocked = fixture();
    blocked.localStorage.getItem = blocked.localStorage.setItem = () => { throw new Error('storage denied'); };
    blocked.setSamplingSetting('intervalSeconds', 19);
    await blocked.syncSamplingSettings();
    blocked.setSamplingSetting('historyMinutes', 11);
    assert.equal(blocked.store.sampling.intervalSeconds, 19);
    assert.equal(blocked.store.sampling.historyMinutes, 11);
});

function waitForSamplingSave(viewer) {
    if (!Object.values(viewer.store.samplingSaveState).includes('saving')) return;
    return new Promise(resolve => {
        const changed = () => {
            if (Object.values(viewer.store.samplingSaveState).includes('saving')) return;
            viewer.store.listeners.delete(changed);
            resolve();
        };
        viewer.store.listeners.add(changed);
    });
}

test('storage overflow survives reload and preserves the newer edit across both storage areas', async () => {
    const preferences = new Map();
    const db = new IDBFactory();
    const open = () => fixture(null, preferences, Date, db);
    const full = open();
    const delayed = open();
    await full.syncSamplingSettings();
    full.setSamplingSetting('intervalSeconds', 19);
    let identify;
    delayed.api.server.id = () => new Promise(resolve => { identify = resolve; });
    const pending = delayed.syncSamplingSettings();
    await Promise.resolve();
    delayed.setSamplingSetting('intervalSeconds', 21);
    const writable = full.localStorage.setItem;
    full.localStorage.setItem = () => { throw new Error('Quota exceeded'); };
    full.setSamplingSetting('intervalSeconds', 31);
    await waitForSamplingSave(full);
    assert.deepEqual(Object.keys(full.store.samplingSaveState), []);

    identify('engine-a');
    await pending;
    assert.equal(delayed.store.sampling.intervalSeconds, 31);
    const restored = open();
    await restored.syncSamplingSettings();
    assert.equal(restored.store.sampling.intervalSeconds, 31);
    full.localStorage.setItem = writable;
    full.setSamplingSetting('intervalSeconds', 37);
    const afterSpaceFreed = open();
    await afterSpaceFreed.syncSamplingSettings();
    assert.equal(afterSpaceFreed.store.sampling.intervalSeconds, 37);
});

test('a staged edit in IndexedDB survives both a full localStorage area and an interrupted lookup', async () => {
    const db = new IDBFactory();
    const preferences = new Map();
    const open = () => fixture(null, preferences, Date, db);
    const first = open();
    first.api.server.id = () => new Promise(() => {});
    first.localStorage.setItem = () => { throw new Error('Quota exceeded'); };
    first.setSamplingSetting('historyMinutes', 21);
    await waitForSamplingSave(first);
    const second = open();
    second.localStorage.setItem = first.localStorage.setItem;
    let identify;
    second.api.server.id = () => new Promise(resolve => { identify = resolve; });
    const restored = new Promise(resolve => {
        const changed = () => {
            if (second.store.sampling.historyMinutes !== 21) return;
            second.store.listeners.delete(changed);
            resolve();
        };
        second.store.listeners.add(changed);
    });
    const lookup = second.syncSamplingSettings();
    await restored;
    assert.equal(second.store.samplingKey, null);
    identify('engine-a');
    await lookup;
    await waitForSamplingSave(second);
    assert.equal(second.store.sampling.historyMinutes, 21);
    const nextLogin = open();
    nextLogin.document.cookie = 'oie-login=' + 'd'.repeat(32);
    await nextLogin.syncSamplingSettings();
    assert.equal(nextLogin.store.sampling.historyMinutes, 21);
});

test('a full origin orders new edits across a clock rollback and delayed engine identification', async () => {
    const preferences = new Map(), db = new IDBFactory();
    let now = 1700000000000;
    const clock = class extends Date { static now() { return now; } };
    const open = () => {
        const viewer = fixture(null, preferences, clock, db);
        viewer.localStorage.setItem = () => { throw new Error('Quota exceeded'); };
        return viewer;
    };
    const first = open();
    await first.syncSamplingSettings();
    first.setSamplingSetting('intervalSeconds', 31);
    await waitForSamplingSave(first);
    assert.equal(preferences.size, 0);
    now -= 120000;
    const delayed = open();
    let identify;
    delayed.api.server.id = () => new Promise(resolve => { identify = resolve; });
    const lookup = delayed.syncSamplingSettings();
    delayed.setSamplingSetting('intervalSeconds', 17);
    await waitForSamplingSave(delayed);
    const ready = open();
    await ready.syncSamplingSettings();
    assert.equal(ready.store.sampling.intervalSeconds, 17);
    ready.setSamplingSetting('intervalSeconds', 11);
    await waitForSamplingSave(ready);
    identify('engine-a');
    await lookup;
    assert.equal(delayed.store.sampling.intervalSeconds, 11);
    const reopened = open();
    await reopened.syncSamplingSettings();
    assert.equal(reopened.store.sampling.intervalSeconds, 11);
});

test('engine identification keeps a staged or restored default visibly pending until promotion', async () => {
    const prefs = new Map();
    const first = fixture(null, prefs);
    first.api.server.id = () => new Promise(() => {});
    first.setSamplingSetting('intervalSeconds', 5);
    const warning = viewer => /Signing out will discard/.test(textContent(viewer.ThreadViewerTab()));
    assert.equal(warning(first), true);
    const restored = fixture(null, prefs);
    const lookup = restored.syncSamplingSettings();
    assert.equal(warning(restored), true);
    await lookup;
    assert.equal(warning(restored), false);
});

test('an already-open tab keeps using the fallback clock after localStorage becomes writable', async () => {
    const prefs = new Map(), db = new IDBFactory();
    let now = 1700000000000, full = true;
    const clock = class extends Date { static now() { return now; } };
    const open = () => {
        const viewer = fixture(null, prefs, clock, db);
        const write = viewer.localStorage.setItem;
        viewer.localStorage.setItem = (key, value) => {
            if (full) throw new Error('Quota exceeded');
            write(key, value);
        };
        return viewer;
    };
    const first = open(), peer = open();
    await Promise.all([first.syncSamplingSettings(), peer.syncSamplingSettings()]);
    for (const value of [17, 28, 29]) {
        first.setSamplingSetting('intervalSeconds', value);
        await waitForSamplingSave(first);
    }
    now -= 120000;
    full = false;
    peer.setSamplingSetting('intervalSeconds', 13);
    await waitForSamplingSave(peer);
    const reopen = open();
    await reopen.syncSamplingSettings();
    assert.equal(peer.store.sampling.intervalSeconds, 13);
    assert.equal(reopen.store.sampling.intervalSeconds, 13);
});

test('a verified reload restores both controls before a delayed identity reply and keeps cached settings scoped', async () => {
    for (const overflow of [false, true]) {
        const prefs = new Map(), tabData = new Map(), db = new IDBFactory();
        const tab = { getItem: k => tabData.get(k) ?? null, setItem: (k, v) => tabData.set(k, v) };
        const open = () => {
            const f = fixture(null, prefs, Date, db, tab);
            if (overflow) f.localStorage.setItem = () => { throw new Error('Quota exceeded'); };
            return f;
        };
        const first = open();
        await first.syncSamplingSettings();
        first.setSamplingSetting('intervalSeconds', 60);
        first.setSamplingSetting('historyMinutes', 24);
        await waitForSamplingSave(first);

        const reload = open();
        let identify;
        reload.api.server.id = () => new Promise(resolve => { identify = resolve; });
        const restored = new Promise(resolve => reload.store.listeners.add(() => {
            if (reload.store.sampling.intervalSeconds === 60 && reload.store.sampling.historyMinutes === 24) resolve();
        }));
        const lookup = reload.syncSamplingSettings();
        await restored;
        reload.store.monitoring = true;
        reload.api.get = async () => wireSample(1000, MB);
        await reload.fetchSnapshot();
        assert.deepEqual([...reload.timers.values()].map(t => t.delay), [60000]);
        identify('engine-b');
        await lookup;
        assert.deepEqual({ ...reload.store.sampling }, { intervalSeconds: 5, historyMinutes: 5 });
        assert.deepEqual(Object.keys(reload.store.samplingEdits), []);
    }
});

test('an identified login saves across reload and logout while a fresh identity request is delayed', async () => {
    const prefs = new Map(), tabData = new Map();
    const tab = { getItem: key => tabData.get(key) ?? null, setItem: (key, value) => tabData.set(key, value) };
    const open = () => fixture(null, prefs, Date, undefined, tab);
    const first = open();
    await first.syncSamplingSettings();
    first.setSamplingSetting('intervalSeconds', 19);
    const reload = open();
    reload.register(reload.platform);
    reload.api.server.id = () => new Promise(() => {});
    reload.setSamplingSetting('intervalSeconds', 37);
    reload.setUser(null);
    const nextLogin = open();
    nextLogin.document.cookie = 'oie-login=' + 'b'.repeat(32);
    assert.equal(nextLogin.store.samplingKey, null);
    await nextLogin.syncSamplingSettings();
    assert.equal(nextLogin.store.sampling.intervalSeconds, 37);
    const otherMount = open();
    otherMount.document.querySelector = () => ({ content: '/other' });
    otherMount.api.server.id = async () => 'engine-b';
    otherMount.setSamplingSetting('intervalSeconds', 13);
    assert.match(textContent(otherMount.ThreadViewerTab()), /Signing out will discard/);
    await otherMount.syncSamplingSettings();
    const original = open();
    await original.syncSamplingSettings();
    assert.equal(original.store.sampling.intervalSeconds, 37);
});

test('the first reservation migrates field versions saved before the fallback clock existed', async () => {
    const db = new IDBFactory();
    await new Promise((resolve, reject) => {
        const request = db.open('thread-viewer-sampling', 1);
        request.onupgradeneeded = () => {
            const fields = request.result.createObjectStore('fields');
            fields.put({ version: '0001900000000000-31', value: 31 },
                ['thread-viewer.sampling:["engine-a","1"]', 'intervalSeconds']);
        };
        request.onsuccess = () => { request.result.close(); resolve(); };
        request.onerror = () => reject(request.error);
    });
    const clock = class extends Date { static now() { return 1700000000000; } };
    const f = fixture(null, new Map(), clock, db);
    f.localStorage.setItem = () => { throw new Error('Quota exceeded'); };
    f.setSamplingSetting('intervalSeconds', 17);
    await f.syncSamplingSettings();
    await waitForSamplingSave(f);
    const reopened = fixture(null, new Map(), clock, db);
    await reopened.syncSamplingSettings();
    assert.equal(reopened.store.sampling.intervalSeconds, 17);
});

test('unavailable browser storage reports the unsaved preference and retries the original edit', async () => {
    const preferences = new Map();
    const f = fixture(null, preferences);
    await f.syncSamplingSettings();
    const writable = f.localStorage.setItem;
    f.localStorage.setItem = () => { throw new Error('Storage disabled'); };
    f.setSamplingSetting('intervalSeconds', 29);
    await waitForSamplingSave(f);
    assert.equal(f.store.sampling.intervalSeconds, 29);
    const retry = collect(f.ThreadViewerTab(), n => n.type === 'button' && n.children.includes('Retry save'))[0];
    assert.ok(retry);
    const newer = fixture(null, preferences);
    await newer.syncSamplingSettings();
    newer.setSamplingSetting('intervalSeconds', 33);
    f.localStorage.setItem = writable;
    retry.props.onClick();
    assert.equal(f.store.sampling.intervalSeconds, 33);
    assert.deepEqual(Object.keys(f.store.samplingSaveState), []);
});

test('a closed tab recovers each staged edit only for its original login, account and Web Admin mount', async () => {
    const preferences = new Map();
    const first = fixture(null, preferences);
    first.api.server.id = () => new Promise(() => {});
    first.setSamplingSetting('intervalSeconds', 37);
    first.setSamplingSetting('historyMinutes', 13);

    const otherLogin = fixture(null, preferences);
    otherLogin.document.cookie = 'oie-login=' + 'b'.repeat(32);
    const otherAccount = fixture(null, preferences);
    otherAccount.setUser({ id: 2 });
    const otherMount = fixture(null, preferences);
    otherMount.document.querySelector = () => ({ content: '/another-war' });
    for (const other of [otherLogin, otherAccount, otherMount]) {
        await other.syncSamplingSettings();
        assert.equal(other.store.sampling.intervalSeconds, 5);
        assert.equal(other.store.sampling.historyMinutes, 5);
    }

    const recovered = fixture(null, preferences);
    const resolving = recovered.syncSamplingSettings();
    assert.equal(recovered.store.sampling.intervalSeconds, 37);
    assert.equal(recovered.store.sampling.historyMinutes, 13);
    await resolving;
    assert.ok(![...preferences.keys()].some(key => key.startsWith('thread-viewer.sampling-pending:')));
    const afterLogin = fixture(null, preferences);
    afterLogin.document.cookie = otherLogin.document.cookie;
    await afterLogin.syncSamplingSettings();
    assert.equal(afterLogin.store.sampling.intervalSeconds, 37);
    assert.equal(afterLogin.store.sampling.historyMinutes, 13);
});

test('a stale login cannot stage a draft or finish an earlier engine lookup after the login changes', async () => {
    const preferences = new Map();
    const f = fixture(null, preferences);
    let identify;
    f.api.server.id = () => new Promise(resolve => { identify = resolve; });
    const resolving = f.syncSamplingSettings();
    await Promise.resolve();
    f.setSamplingSetting('intervalSeconds', 17);
    f.document.cookie = 'oie-login=' + 'c'.repeat(32);
    f.setSamplingSetting('intervalSeconds', 23);
    identify('engine-a');
    await resolving;
    assert.equal(f.store.samplingKey, null);
    assert.ok(![...preferences.values()].includes('23'));
    const other = fixture(null, preferences);
    other.document.cookie = f.document.cookie;
    await other.syncSamplingSettings();
    assert.equal(other.store.sampling.intervalSeconds, 5);
});

test('unmount commits a valid focused draft once and discards invalid or signed-out drafts', async () => {
    const preferences = new Map();
    const f = fixture(null, preferences);
    f.register(f.platform);
    await f.syncSamplingSettings();
    let unmount;
    f.platform.React.useEffect = effect => { unmount = effect(); };
    const edit = value => {
        const field = f.SamplingField({ name: 'intervalSeconds', value: 5 });
        const input = collect(field, n => n.type === 'input')[0];
        input.props.onChange({ currentTarget: { value: String(value), valueAsNumber: value,
            validity: { valid: value >= 1 && value <= 60 } } });
    };
    edit(27);
    unmount();
    assert.equal(f.store.sampling.intervalSeconds, 27);
    const version = preferences.get('thread-viewer.sampling-edit-clock');
    unmount();
    assert.equal(preferences.get('thread-viewer.sampling-edit-clock'), version);
    edit(61);
    unmount();
    assert.equal(f.store.sampling.intervalSeconds, 27);
    edit(19);
    f.setUser({ id: 2 });
    unmount();
    await f.syncSamplingSettings();
    assert.equal(f.store.sampling.intervalSeconds, 5);
});

test('numeric sampling input applies valid whole seconds and reschedules without overlapping a capture', async () => {
    const f = fixture();
    await f.syncSamplingSettings();
    f.store.monitoring = true;
    f.api.get = async () => wireSample(5000, 20 * MB);
    await f.fetchSnapshot();
    assert.deepEqual([...f.timers.values()].map(timer => timer.delay), [5000]);
    const states = [];
    let hook = 0;
    f.platform.React.useState = initial => {
        const slot = hook++;
        if (!(slot in states)) states[slot] = initial;
        return [states[slot], next => { states[slot] = next; }];
    };
    const pending = { current: null };
    f.platform.React.useRef = () => pending;
    const render = (value = f.store.sampling.intervalSeconds) => {
        hook = 0;
        const field = f.SamplingField({ name: 'intervalSeconds', label: 'Sample every', unit: 's', value });
        return collect(field, n => n.type === 'input')[0];
    };
    const input = render();
    assert.equal(input.props.type, 'number');
    assert.equal(input.props.min, 1);
    assert.equal(input.props.max, 60);
    input.props.onChange({ currentTarget: { value: '0', validity: { valid: false } } });
    render().props.onBlur({ currentTarget: { validity: { valid: false }, valueAsNumber: 0 } });
    assert.equal(f.store.sampling.intervalSeconds, 5);
    render().props.onChange({ currentTarget: { value: '15', valueAsNumber: 15, validity: { valid: true } } });
    const afterSettingsLoad = render(20);
    assert.equal(afterSettingsLoad.props.value, '15');
    afterSettingsLoad.props.onKeyDown({ key: 'Enter', currentTarget: { validity: { valid: true }, valueAsNumber: 15 } });
    assert.equal(render().props.value, '15');
    assert.deepEqual([...f.timers.values()].map(timer => timer.delay), [15000]);

    let finish;
    f.api.get = () => new Promise(resolve => { finish = resolve; });
    const inFlight = f.fetchSnapshot();
    f.setSamplingSetting('intervalSeconds', 1);
    assert.equal(f.timers.size, 0);
    finish(wireSample(15500, 41 * MB));
    await inFlight;
    assert.deepEqual([...f.timers.values()].map(timer => timer.delay), [1000]);
    assert.equal(f.store.snapshot.threads[0].allocatedMBPerSecond, 2);
    f.api.post = confirmControl;
    f.store.runId = 'old';
    f.stopMonitoring();
    assert.equal(f.timers.size, 0);
});

test('successful captures recover saved settings after an identity failure without flooding the endpoint', async () => {
    const f = fixture(null, new Map([['thread-viewer.sampling:["engine-a","1"]:intervalSeconds', '17']]));
    let requests = 0;
    f.api.server.id = async () => {
        if (++requests === 1) throw new Error('Engine unavailable');
        return 'engine-a';
    };
    f.store.monitoring = true;
    await f.syncSamplingSettings();
    f.api.get = async () => wireSample(1000, 0);
    await f.fetchSnapshot();
    await f.fetchSnapshot();
    assert.equal(requests, 1);

    const retry = f.store.samplingRetryTimer;
    const cooldown = f.timers.get(retry);
    assert.equal(cooldown.delay, 5000);
    f.timers.delete(retry);
    cooldown.callback();
    assert.equal(requests, 1, 'Without pending edits, wait for a successful capture');
    await f.fetchSnapshot();
    await f.store.samplingLookup;
    assert.equal(requests, 2);
    assert.equal(f.store.sampling.intervalSeconds, 17);
    assert.deepEqual([...f.timers.values()].map(timer => timer.delay), [17000]);
});

function mountViewer(f) {
    let unmount;
    f.platform.React.useEffect = effect => { unmount = effect(); };
    f.ThreadViewerTab();
    return unmount;
}

test('an idle mounted viewer restores saved settings after an ID outage without polling for threads', async () => {
    const f = fixture(null, new Map([['thread-viewer.sampling:["engine-a","1"]',
        JSON.stringify({ intervalSeconds: 17, historyMinutes: 12 })]]));
    let requests = 0;
    f.api.server.id = async () => {
        if (++requests === 1) throw new Error('Engine unavailable');
        return 'engine-a';
    };
    const paths = [];
    f.api.get = async path => { paths.push(path); return inactiveRun; };
    const unmount = mountViewer(f);
    await f.store.samplingLookup;
    const [id, timer] = [...f.timers][0];
    assert.equal(timer.delay, 5000);
    f.timers.delete(id);
    timer.callback();
    await f.store.samplingLookup;
    assert.equal(f.store.sampling.intervalSeconds, 17);
    assert.equal(f.store.sampling.historyMinutes, 12);
    assert.equal(requests, 2);
    assert.deepEqual(paths, [monitoringPath]);
    assert.equal(f.timers.size, 0);
    unmount();
});

test('closing an idle viewer cancels retries and reopening it during backoff reads immediately', async () => {
    const f = fixture();
    let requests = 0;
    f.api.get = async () => false;
    f.api.server.id = async () => { requests++; throw new Error('ID unavailable'); };
    const detach = mountViewer(f);
    await f.store.samplingLookup;
    assert.equal(f.timers.size, 1);
    detach();
    assert.equal(f.timers.size, 0);
    let fail;
    f.api.server.id = () => { requests++; return new Promise((_, reject) => { fail = reject; }); };
    const detachAgain = mountViewer(f);
    const lookup = f.store.samplingLookup;
    await Promise.resolve();
    assert.equal(requests, 2);
    detachAgain();
    fail(new Error('Still unavailable'));
    await lookup;
    assert.equal(f.timers.size, 0);
    f.api.server.id = async () => 'engine-a';
    const finalDetach = mountViewer(f);
    await f.store.samplingLookup;
    assert.ok(f.store.samplingKey);
    finalDetach();
});

test('pending edits survive ID failures with monitoring stopped and retries end with the session', async () => {
    const preferences = new Map();
    const f = fixture(null, preferences);
    f.register(f.platform);
    f.api.get = async () => false;
    f.api.server.id = async () => { throw new Error('Engine unavailable'); };
    const unmount = mountViewer(f);
    f.setSamplingSetting('intervalSeconds', 15);
    await f.store.samplingLookup;
    unmount();
    for (const delay of [5000, 10000, 20000, 40000, 60000, 60000]) {
        assert.equal(f.timers.size, 1);
        const [id, timer] = [...f.timers][0];
        assert.equal(timer.delay, delay);
        f.timers.delete(id);
        timer.callback();
        await f.store.samplingLookup;
    }
    f.api.server.id = async () => 'engine-a';
    const [id, timer] = [...f.timers][0];
    f.timers.delete(id);
    timer.callback();
    await f.store.samplingLookup;
    const reopened = fixture(null, preferences);
    await reopened.syncSamplingSettings();
    assert.equal(reopened.store.sampling.intervalSeconds, 15);
    assert.equal(f.timers.size, 0);

    f.setUser({ id: 2 });
    f.api.server.id = async () => '';
    f.setSamplingSetting('intervalSeconds', 11);
    await f.store.samplingLookup;
    assert.deepEqual([...f.timers.values()].map(timer => timer.delay), [5000]);
    f.setUser(null);
    assert.equal(f.timers.size, 0);
    assert.equal([...preferences.keys()].filter(key => key.startsWith('thread-viewer.sampling:')).length, 1);
});
