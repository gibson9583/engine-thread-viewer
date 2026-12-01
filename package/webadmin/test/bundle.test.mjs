import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { asList } from './wire-fixture.mjs';

// Run the actual served bundle, substituting only the public host boundary.
const compiled = readFileSync(new URL('../web/plugin.js', import.meta.url), 'utf8');
const script = compiled.replace(/import \{ platform \} from "@oie\/web-shell";/, 'const platform = globalThis.platform;')
    .replace(/export \{\s*register\s*\};?\s*$/, '')
    + '\nglobalThis.subject = { store, emit, ThreadViewerTab, ThreadRow, showDetail, copyText, normalizeSnapshot, buildThreadDump, '
    + 'fetchSnapshot, startMonitoring, stopMonitoring, syncWithServer, resetSession, filteredThreads, HeapMemory, HeapTrend, register };';

function fixture(widths = null) {
    const toasts = [], dialogs = [];
    const state = new Map([['user', { id: 1 }]]);
    const subscriptions = new Map();
    const timers = new Map();
    const node = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(),
        replaceChildren(...next) { this.children = next; } });
    const platform = {
        React: { useReducer: () => [0, () => {}], useEffect: () => {}, useRef: current => ({ current }),
            useMemo: compute => compute(), useState: value => [value, () => {}], useId: () => 'field-error',
            createElement: node },
        api: { asList, parseBody: text => Object.values(JSON.parse(text))[0] },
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
    const localStorage = { getItem: key => key === 'thread-viewer.column-widths' ? widths : null };
    const document = { getElementById: () => ({}) };
    const context = vm.createContext({ platform, navigator, localStorage, document, Date,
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
    const subject = context.subject;
    return { ...subject, dialogs, toasts, navigator, api: platform.api,
        startMonitoring: () => subject.startMonitoring(subject.store.control),
        stopMonitoring: () => subject.stopMonitoring(subject.store.control),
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
const keyTarget = {};
const keyEvent = (key, extra = {}) => {
    const target = keyTarget;
    return { key, target, currentTarget: target, defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; }, ...extra };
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
    f.store.control = { phase: 'active', runId: 'next' };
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

function wireCapture(state, snapshot) {
    return JSON.stringify({ 'com.mirth.connect.plugins.threadviewer.shared.MonitoringSnapshot': { state, snapshot } });
}

function wireSample(uptime, allocatedBytes, runId = 'next') {
    return wireCapture({ runId, active: true }, memorySample(uptime, allocatedBytes));
}

test('fetches raw engine JSON and keeps a one-byte delta near the Java long limit', async () => {
    const f = fixture();
    f.store.control = { phase: 'active', runId: 'next' };
    let samples = 0;
    f.api.get = async (path, params, options) => {
        assert.equal(path, '/extensions/threadviewer/monitoring/next/threads');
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
    f.store.control = { phase: 'active', runId: 'next' };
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
const confirmControl = async path => {
    const id = path.split('/').at(-2);
    return path.endsWith('/activate') ? { runId: id, active: true }
        : { runId: id === 'next' ? 'later' : 'next', active: false };
};

test('stopped rates remain visible and earlier requests cannot mutate a new or reset session', async () => {
    const f = fixture();
    f.store.control = { phase: 'active', runId: 'old' };
    f.api.post = confirmControl;
    f.api.get = async () => wireSample(1000, 10 * MB, 'old');
    await f.fetchSnapshot();
    f.api.get = async () => wireSample(3000, 20 * MB, 'old');
    await f.fetchSnapshot();

    let finishOld;
    f.api.get = () => new Promise(resolve => { finishOld = resolve; });
    const oldCapture = f.fetchSnapshot();
    await f.stopMonitoring();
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
    finishOld(wireSample(4000, 30 * MB, 'old'));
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
    f.store.control = { phase: 'active', runId: 'old' };
    f.api.get = async () => wireSample(1000, 10 * MB, 'old');
    await f.fetchSnapshot();
    f.api.get = async () => wireSample(2000, 20 * MB, 'old');
    await f.fetchSnapshot();
    await f.stopMonitoring();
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
    const stop = f.stopMonitoring();
    deliver(wireSample(3000, 30 * MB));
    await retry;
    await stop;
    assert.equal(f.store.heapHistory, history);
    assert.equal(f.store.snapshot, snapshot);

    f.api.get = withInactiveRun(async () => wireSample(4000, 40 * MB));
    await f.startMonitoring();
    await new Promise(setImmediate);
    assert.deepEqual([...f.store.heapHistory].map(point => point.sampleUptimeMillis), [4000]);
    assert.equal(f.store.snapshot.threads[0].allocatedMBPerSecond, null);
});

test('restart waits for an outstanding Stop and sign-out discards its reply', async () => {
    for (const outcome of ['success', 'failure', 'sign-out']) {
        const f = fixture();
        f.store.control = { phase: 'active', runId: 'old' };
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
        const stop = f.stopMonitoring();
        assert.equal(monitoringButton(f)()['aria-disabled'], true);
        await f.startMonitoring();
        assert.deepEqual(calls, [monitoringPath + '/old/deactivate']);
        if (outcome === 'sign-out') f.resetSession();
        finishStop();
        await stop;
        assert.equal(f.store.control.phase, outcome === 'failure' ? 'stopUnconfirmed' : 'idle');
        if (outcome !== 'sign-out') await f.startMonitoring();
        assert.equal(f.store.control.phase === 'active', outcome !== 'sign-out');
        assert.equal(calls.filter(path => path.endsWith('/activate')).length, outcome === 'sign-out' ? 0 : 1);
    }
});

test('an interrupted stop retains the snapshot and offers an idempotent retry', async () => {
    const f = fixture();
    f.store.control = { phase: 'active', runId: 'old' };
    f.api.get = withInactiveRun(async path => wireSample(1000, MB, path.split('/').at(-2)));
    await f.fetchSnapshot();
    const snapshot = f.store.snapshot;
    let attempts = 0;
    f.api.post = async path => {
        if (++attempts === 1) throw new Error('Connection lost');
        return confirmControl(path);
    };
    f.stopMonitoring();
    assert.match(textContent(f.ThreadViewerTab()), /Stopping monitoring on the engine/);
    await new Promise(setImmediate);
    assert.equal((f.store.control.phase === 'active'), false);
    assert.equal(f.store.snapshot, snapshot);
    const tab = f.ThreadViewerTab();
    assert.match(textContent(tab), /engine has not confirmed the stop/);
    const retry = collect(tab, n => n.type === 'button' && n.children.includes('Retry stop'))[0];
    retry.props.onClick({ detail: 0 });
    retry.props.onClick({ detail: 0 });
    await new Promise(setImmediate);
    assert.equal(attempts, 2);
    assert.match(textContent(f.ThreadViewerTab()), /Monitoring stopped/);
    assert.doesNotMatch(textContent(f.ThreadViewerTab()), /Retry stop/);
    await f.startMonitoring();
    retry.props.onClick({ detail: 0 });
    assert.equal((f.store.control.phase === 'active'), true);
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
        assert.equal((f.store.control.phase === 'active'), recovery === 'active');
        if (recovery !== 'active') {
            if (recovery === 'offline') await f.startMonitoring();
            assert.deepEqual(f.toasts, []);
            const tab = f.ThreadViewerTab();
            assert.match(textContent(tab), /has not confirmed the start/);
            collect(tab, n => n.type === 'button' && n.children.includes('Stop this run'))[0].props.onClick({ detail: 0 });
        } else {
            f.stopMonitoring();
        }
        await new Promise(setImmediate);
        assert.deepEqual(calls, [monitoringPath + '/next/activate', monitoringPath + '/next/deactivate']);
        assert.equal(f.store.control.runId, undefined);
    }
});

test('retrying a stop after another client starts never retargets the new run', async () => {
    const f = fixture();
    f.store.control = { phase: 'active', runId: 'old' };
    const calls = [];
    f.api.post = async path => {
        calls.push(path);
        if (calls.length === 1) throw new Error('Stop acknowledgement lost');
        return { runId: 'newer', active: true };
    };
    f.stopMonitoring();
    await new Promise(setImmediate);
    f.stopMonitoring();
    await new Promise(setImmediate);
    assert.deepEqual(calls, Array(2).fill(monitoringPath + '/old/deactivate'));
    assert.match(textContent(f.ThreadViewerTab()), /newer monitoring run is active/);
    assert.equal(f.store.control.runId, undefined);
});

test('a peer ending or replacing a run stops polling and retains its last sample', async () => {
    for (const active of [false, true]) {
        const f = fixture();
        f.store.control = { phase: 'active', runId: 'original' };
        f.api.get = async () => wireSample(1000, MB, 'original');
        await f.fetchSnapshot();
        f.api.get = async () => wireSample(2000, 3 * MB, 'original');
        await f.fetchSnapshot();
        const old = f.store.snapshot;
        const history = f.store.heapHistory;
        const staleStop = collect(f.ThreadViewerTab(), n => n.type === 'button' && n.children.includes('Stop Monitoring'))[0];
        const posts = [];
        f.api.post = async path => { posts.push(path); return {runId: 'replacement', active: true}; };
        f.api.get = async path => {
            assert.equal(path, monitoringPath + '/original/threads');
            return wireCapture({runId: 'replacement', active});
        };
        await f.fetchSnapshot();
        assert.equal((f.store.control.phase === 'active'), false);
        assert.equal(f.store.control.runId, undefined);
        assert.equal(f.timers.size, 0);
        assert.equal(f.store.snapshot, old);
        assert.equal(f.store.heapHistory, history);
        assert.equal(old.threads[0].allocatedMBPerSecond, 2);
        assert.match(textContent(f.ThreadViewerTab()), active ? /newer monitoring run/ : /run has ended/);
        f.api.get = async path => path === monitoringPath ? {runId: 'replacement', active}
            : wireSample(9000, 20 * MB, 'replacement');
        await f.startMonitoring();
        await new Promise(setImmediate);
        staleStop.props.onClick({ detail: 0 });
        assert.equal((f.store.control.phase === 'active'), true);
        assert.equal(f.store.heapHistory.length, 1);
        assert.equal(f.store.snapshot.threads[0].allocatedMBPerSecond, null);
        assert.deepEqual(posts, active ? [] : [monitoringPath + '/replacement/activate']);
    }
});

test('Start waits for a retired run after a lost Stop reply, without implicitly stopping it', async () => {
    const f = fixture();
    f.store.control = { phase: 'active', runId: 'old' };
    const calls = [];
    let state = { runId: 'old', active: true };
    f.api.get = async path => path === monitoringPath ? state : wireSample(1000, MB);
    f.api.post = async path => {
        calls.push(path);
        if (calls.length === 1) throw new Error('Stop delivery unknown');
        return confirmControl(path);
    };
    await f.stopMonitoring();
    await f.startMonitoring();
    assert.deepEqual(calls, [monitoringPath + '/old/deactivate']);
    assert.equal(f.store.control.phase, 'stopUnconfirmed');
    assert.equal(f.store.control.runId, 'old');

    state = inactiveRun;
    await f.startMonitoring();
    assert.deepEqual(calls, [monitoringPath + '/old/deactivate', monitoringPath + '/next/activate']);
    assert.equal(f.store.control.runId, 'next');
    assert.equal((f.store.control.phase === 'active'), true);
});

function monitoringButton(f) {
    // One mounted tab keeps the same ref while React updates the button's handlers.
    let ref;
    f.platform.React.useRef = current => ref ??= { current };
    return (label = { active: 'Stop Monitoring', starting: 'Cancel Start' }[f.store.control.phase] ?? 'Start Monitoring') =>
        collect(f.ThreadViewerTab(), n => n.type === 'button' && n.children.includes(label))[0].props;
}

const orderingCases = readFileSync(new URL('../../../test-fixtures/monitoring-ordering.tsv', import.meta.url), 'utf8')
    .trim().split('\n').slice(1).map(row => row.split('\t'));

for (const [input, transition, firstCommand, expectedActive] of orderingCases) {
    test(`Cancel Start with ${input}: peer join ${transition}`, async () => {
        const f = fixture();
        const button = monitoringButton(f);
        const peer = { runId: 'peer', active: true };
        let state = peer;
        let deliver;
        f.api.get = path => {
            if (path !== monitoringPath) return Promise.resolve(wireCapture(state, memorySample(1000, MB)));
            if (!deliver) return new Promise(resolve => { deliver = resolve; });
            return Promise.resolve(state);
        };
        const writes = [];
        f.api.post = async path => {
            writes.push(path);
            state = inactiveRun;
            return state;
        };

        const start = button().onClick({ detail: 0 });
        const cancel = button('Cancel Start');
        const element = {};
        const pointerEvent = { currentTarget: element, pointerId: 1 };
        if (input === 'pointer') cancel.onPointerDown({ ...pointerEvent, button: 0 });
        else cancel.onKeyDown(keyEvent(' ', { currentTarget: element }));
        if (transition === 'beforeRelease') {
            deliver(state);
            await start;
            assert.equal(f.store.control.phase, 'active');
        }

        if (input === 'pointer') button().onClick({ ...pointerEvent, detail: 1 });
        else button().onKeyUp(keyEvent(' ', { currentTarget: element }));
        if (transition === 'afterRelease') {
            deliver(state);
            await start;
            assert.equal(f.store.control.phase, 'idle');
            await button('Start Monitoring').onClick({ detail: 0 });
        }

        assert.equal(writes[0] ?? 'none', firstCommand);
        assert.equal(state.active, expectedActive === 'true');
        assert.equal(f.store.control.runId, peer.runId);
        await button('Stop Monitoring').onClick({ detail: 0 });
        assert.deepEqual(writes, [monitoringPath + '/peer/deactivate']);
    });
}

for (const input of ['pointer', 'space']) {
    test(`held Cancel with ${input} remains valid across dispatch for the same Start`, async () => {
        const f = fixture();
        const button = monitoringButton(f);
        const writes = [];
        let deliverLookup;
        let deliverActivation;
        f.api.get = path => path === monitoringPath
            ? new Promise(resolve => { deliverLookup = resolve; })
            : Promise.resolve(wireSample(1000, MB));
        f.api.post = path => {
            writes.push(path);
            return path.endsWith('/activate')
                ? new Promise(resolve => { deliverActivation = resolve; })
                : Promise.resolve(confirmControl(path));
        };
        const start = button().onClick({ detail: 0 });
        const press = (props, event) => input === 'pointer'
            ? props.onPointerDown({ ...event, button: 0 })
            : props.onKeyDown(keyEvent(' ', event));
        const release = (props, event) => input === 'pointer'
            ? props.onClick({ ...event, detail: 1 })
            : props.onKeyUp(keyEvent(' ', event));
        const cancelEvent = { currentTarget: {}, pointerId: 1 };
        press(button('Cancel Start'), cancelEvent);
        deliverLookup(inactiveRun);
        await new Promise(setImmediate);
        assert.deepEqual(writes, [monitoringPath + '/next/activate']);
        release(button('Cancel Start'), cancelEvent);
        assert.match(textContent(f.ThreadViewerTab()), /Start canceled here\. The engine may still start this run\./);

        const stopEvent = { currentTarget: {}, pointerId: 1 };
        press(button('Stop this run'), stopEvent);
        deliverActivation({ ...inactiveRun, active: true });
        await start;
        assert.match(textContent(f.ThreadViewerTab()), /Start canceled here\. This run is active on the engine\./);
        assert.equal(f.timers.size, 0);
        assert.deepEqual(writes, [monitoringPath + '/next/activate']);

        await release(button('Stop this run'), stopEvent);
        assert.deepEqual(writes, [monitoringPath + '/next/activate', monitoringPath + '/next/deactivate']);
    });
}

test('a late activation reply clears only its own canceled recovery for a retired run', async () => {
    const f = fixture();
    const button = monitoringButton(f);
    const replies = [];
    const writes = [];
    f.api.get = withInactiveRun(async () => wireSample(1000, MB));
    f.api.post = path => {
        writes.push(path);
        return new Promise(resolve => replies.push(resolve));
    };
    const start = button().onClick({ detail: 0 });
    await new Promise(setImmediate);
    button('Cancel Start').onClick({ detail: 0 });
    const retryStart = button().onClick({ detail: 0 });
    await new Promise(setImmediate);
    button('Cancel Start').onClick({ detail: 0 });

    const replacement = { runId: 'replacement', active: true };
    replies[0](replacement);
    await start;
    assert.match(textContent(f.ThreadViewerTab()), /The engine may still start this run/);
    assert.equal(f.store.control.runId, inactiveRun.runId);
    replies[1](replacement);
    await retryStart;
    assert.equal(f.store.control.phase, 'idle');
    assert.match(textContent(f.ThreadViewerTab()), /newer monitoring run/);
    assert.deepEqual(writes, [monitoringPath + '/next/activate', monitoringPath + '/next/activate']);
    assert.equal(f.timers.size, 0);
});

test('Cancel during a retry lookup restores the original Start confirmation', async () => {
    for (const retired of [false, true]) {
        const f = fixture();
        const button = monitoringButton(f);
        const writes = [];
        let reads = 0;
        let deliverRetryLookup;
        let deliverActivation;
        f.api.get = () => ++reads === 1
            ? Promise.resolve(inactiveRun)
            : new Promise(resolve => { deliverRetryLookup = resolve; });
        f.api.post = path => {
            writes.push(path);
            return new Promise(resolve => { deliverActivation = resolve; });
        };
        const original = button().onClick({ detail: 0 });
        await new Promise(setImmediate);
        button('Cancel Start').onClick({ detail: 0 });
        const retry = button().onClick({ detail: 0 });
        const reply = { runId: retired ? 'replacement' : inactiveRun.runId, active: true };
        deliverActivation(reply);
        await original;
        assert.equal(f.store.control.phase, 'starting');

        button('Cancel Start').onClick({ detail: 0 });
        deliverRetryLookup(reply);
        await retry;
        assert.equal(f.store.control.phase, retired ? 'idle' : 'startUnconfirmed');
        assert.match(textContent(f.ThreadViewerTab()), retired
            ? /newer monitoring run/
            : /Start canceled here\. This run is active on the engine\./);
        assert.deepEqual(writes, [monitoringPath + '/next/activate']);
        assert.equal(f.timers.size, 0);
    }
});

test('Cancel after dispatch keeps its exact run available for an explicit Stop', async () => {
    const f = fixture();
    const button = monitoringButton(f);
    const posts = [];
    let deliver;
    f.api.get = withInactiveRun(async () => wireSample(1000, MB));
    f.api.post = path => {
        posts.push(path);
        if (path.endsWith('/activate')) return new Promise(resolve => { deliver = resolve; });
        return confirmControl(path);
    };
    const start = button().onClick({ detail: 0 });
    await new Promise(setImmediate);
    button('Cancel Start').onClick({ detail: 0 });
    deliver({ ...inactiveRun, active: true });
    await start;
    assert.equal(f.store.control.phase, 'startUnconfirmed');
    assert.equal(f.store.control.runId, inactiveRun.runId);
    assert.deepEqual(posts, [monitoringPath + '/next/activate']);

    const retry = button('Stop this run');
    retry.onPointerDown({ button: 0, pointerId: 1 });
    retry.onPointerCancel({ pointerId: 1 });
    retry.onClick({ detail: 1, pointerId: 1 });
    assert.deepEqual(posts, [monitoringPath + '/next/activate']);
    await retry.onClick({ detail: 0 });
    assert.deepEqual(posts, [monitoringPath + '/next/activate', monitoringPath + '/next/deactivate']);
});

test('a held monitoring button cannot reverse its action on peer stop or initial join', async () => {
    for (const wasMonitoring of [true, false]) {
        for (const pointer of [true, false]) {
            const f = fixture();
            const button = monitoringButton(f);
            const down = props => pointer ? props.onPointerDown({ button: 0 }) : props.onKeyDown(keyEvent(' '));
            const release = props => {
                if (pointer) props.onClick({ detail: 1 });
                else props.onKeyUp(keyEvent(' '));
            };
            const state = { runId: 'peer', active: !wasMonitoring };
            const posts = [];
            f.api.get = async path => path === monitoringPath ? state : wireCapture(state,
                state.active ? memorySample(1000, MB) : undefined);
            f.api.post = async path => {
                posts.push(path);
                return { runId: 'peer', active: path.endsWith('/activate') };
            };
            if (wasMonitoring) f.store.control = { phase: 'active', runId: 'old' };
            down(button());
            if (wasMonitoring) await f.fetchSnapshot();
            else await f.syncWithServer();
            assert.equal((f.store.control.phase === 'active'), !wasMonitoring);
            const updated = button();
            if (!pointer) updated.onKeyDown(keyEvent(' ', { repeat: true }));
            release(updated);
            await new Promise(setImmediate);
            assert.deepEqual(posts, [], 'Release must not send the opposite command');
            down(updated);
            release(updated);
            await new Promise(setImmediate);
            assert.deepEqual(posts, [monitoringPath + '/peer/' + (wasMonitoring ? 'activate' : 'deactivate')]);
        }
    }
});

test('Enter and click-only activation do not consume a held Space press', async () => {
    for (const input of ['Enter', 'click-only']) {
        const f = fixture();
        const button = monitoringButton(f);
        const peer = { runId: 'peer', active: true };
        let state = peer;
        const posts = [];
        f.api.get = async path => path === monitoringPath ? state : wireCapture(state, memorySample(1000, MB));
        f.api.post = async path => {
            posts.push(path);
            state = await confirmControl(path);
            return state;
        };

        const press = keyEvent(' ');
        button().onKeyDown(press);
        assert.equal(press.defaultPrevented, true);
        await f.syncWithServer();
        assert.equal((f.store.control.phase === 'active'), true);
        if (input === 'Enter') {
            const enter = keyEvent('Enter');
            button().onKeyDown(enter);
            assert.equal(enter.defaultPrevented, false, 'A fresh Enter retains its native click');
        }
        button().onClick({ detail: 0 });
        await new Promise(setImmediate);
        assert.equal((f.store.control.phase === 'active'), false);
        assert.deepEqual(posts, [monitoringPath + '/peer/deactivate']);

        const release = keyEvent(' ');
        button().onKeyUp(release);
        assert.equal(release.defaultPrevented, true);
        await new Promise(setImmediate);
        assert.deepEqual(posts, [monitoringPath + '/peer/deactivate']);
    }
});

test('a Space press cancelled by blur stays cancelled after refocus and key repeat', async () => {
    const f = fixture();
    const button = monitoringButton(f);
    const peer = { runId: 'peer', active: true };
    const posts = [];
    f.api.get = async path => path === monitoringPath ? peer : wireCapture(peer, memorySample(1000, MB));
    f.api.post = async path => {
        posts.push(path);
        return inactiveRun;
    };

    const original = button();
    original.onKeyDown(keyEvent(' '));
    original.onBlur();
    await f.syncWithServer();
    assert.equal((f.store.control.phase === 'active'), true);

    const updated = button();
    const repeat = keyEvent(' ', { repeat: true });
    const release = keyEvent(' ');
    updated.onKeyDown(repeat);
    updated.onKeyUp(release);
    assert.equal(repeat.defaultPrevented, true);
    assert.equal(release.defaultPrevented, true);
    assert.deepEqual(posts, []);

    updated.onKeyDown(keyEvent(' '));
    updated.onBlur();
    updated.onKeyUp(keyEvent(' '));
    assert.deepEqual(posts, [], 'Focus loss cancels even when the command stays the same');

    updated.onKeyDown(keyEvent(' '));
    assert.deepEqual(posts, [], 'A fresh Space press waits for release');
    updated.onKeyUp(keyEvent(' '));
    updated.onKeyUp(keyEvent(' '));
    await new Promise(setImmediate);
    assert.deepEqual(posts, [monitoringPath + '/peer/deactivate']);
});

test('a press during Stop cannot start monitoring after the acknowledgement arrives', async () => {
    const f = fixture();
    const button = monitoringButton(f);
    f.store.control = { phase: 'active', runId: 'old' };
    let finishStop;
    const posts = [];
    f.api.post = path => {
        posts.push(path);
        if (path.endsWith('/deactivate')) return new Promise(resolve => { finishStop = resolve; });
        return confirmControl(path);
    };
    f.api.get = withInactiveRun(async () => wireSample(1000, MB));
    const stop = button().onClick({ detail: 0 }); // assistive or programmatic click without a preceding press
    assert.deepEqual(posts, [monitoringPath + '/old/deactivate']);
    assert.equal(button()['aria-disabled'], true);
    let prevented = false;
    button().onKeyDown(keyEvent('Enter', { repeat: true, preventDefault: () => { prevented = true; } }));
    assert.equal(prevented, true, 'Holding Enter cannot activate the next command');
    button().onKeyDown(keyEvent(' '));
    finishStop(inactiveRun);
    await stop;
    button().onKeyUp(keyEvent(' '));
    assert.deepEqual(posts, [monitoringPath + '/old/deactivate']);
    button().onKeyDown(keyEvent(' '));
    button().onKeyUp(keyEvent(' '));
    await new Promise(setImmediate);
    assert.deepEqual(posts, [monitoringPath + '/old/deactivate', monitoringPath + '/next/activate']);
});

test('the heap section starts collapsed with current values and expands to show the chart', () => {
    const f = fixture();
    const snapshot = f.normalizeSnapshot(memorySample(8000, 20 * MB));
    f.store.snapshot = snapshot;
    f.store.heapHistory = [f.normalizeSnapshot(memorySample(1000, 0)), snapshot];
    const heapNode = () => collect(f.ThreadViewerTab(), n => n.type === f.HeapMemory)[0];
    const render = () => f.HeapMemory(heapNode().props);
    const toggle = heap => collect(heap, n => n.type === 'button')[0];
    const chartOf = heap => collect(heap, n => n.type === f.HeapTrend);

    const collapsed = render();
    assert.equal(collapsed.props['aria-label'], 'JVM heap');
    assert.equal(toggle(collapsed).props['aria-expanded'], false);
    assert.match(textContent(toggle(collapsed)), /JVM heap/);
    const summary = textContent(collapsed);
    assert.match(summary, /384 MiB used.*512 MiB committed.*Last capture/);
    assert.ok(summary.includes(`${new Intl.NumberFormat().format(1024)} MiB max`));
    assert.equal(chartOf(collapsed).length, 0);

    toggle(collapsed).props.onClick();
    const expanded = render();
    assert.equal(toggle(expanded).props['aria-expanded'], true);
    assert.match(textContent(expanded), /384 MiB used/);
    const chart = f.HeapTrend(chartOf(expanded)[0].props);
    assert.match(collect(chart, n => n.type === 'canvas')[0].props['aria-label'], /2 samples over 7 s/);
    assert.equal(heapNode().props.expanded, true, 'The chart stays open when the tab re-mounts');

    f.resetSession();
    assert.equal(heapNode().props.expanded, false);

    const legacy = f.HeapMemory({ snapshot: f.normalizeSnapshot(raw()), history: [], expanded: true });
    assert.match(textContent(legacy.children[0]), /Unavailable/);
    const legacyChart = f.HeapTrend(chartOf(legacy)[0].props);
    assert.match(textContent(legacyChart), /Heap data unavailable/);
    assert.equal(collect(legacyChart, n => n.type === 'canvas')[0].props['aria-hidden'], true);
});

test('allocation sort keeps unavailable values last in both directions', () => {
    const f = fixture();
    const snapshot = f.normalizeSnapshot(memorySample(8000, 20 * MB));
    const thread = snapshot.threads[0];
    snapshot.threads = [thread, { ...thread, threadId: 91, allocatedMBPerSecond: 10 },
        { ...thread, threadId: 92, allocatedMBPerSecond: 2 }];
    f.store.snapshot = snapshot;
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
    f.store.control = { phase: 'active', runId: 'next' };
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

test('captures every five seconds and waits for a slow capture before scheduling the next', async () => {
    const f = fixture();
    assert.equal(collect(f.ThreadViewerTab(), n => n.type === 'input' && n.props.type === 'number').length, 0);
    f.store.control = { phase: 'active', runId: 'next' };
    f.api.get = async () => wireSample(5000, 20 * MB);
    await f.fetchSnapshot();
    assert.deepEqual([...f.timers.values()].map(timer => timer.delay), [5000]);

    let finish;
    f.api.get = () => new Promise(resolve => { finish = resolve; });
    const inFlight = f.fetchSnapshot();
    assert.equal(f.timers.size, 0);
    finish(wireSample(10000, 30 * MB));
    await inFlight;
    assert.deepEqual([...f.timers.values()].map(timer => timer.delay), [5000]);
    assert.equal(f.store.snapshot.threads[0].allocatedMBPerSecond, 2);
    f.api.post = confirmControl;
    f.stopMonitoring();
    assert.equal(f.timers.size, 0);
});

test('a different signed-in user starts with a cleared viewer and a fresh engine check', async () => {
    const f = fixture();
    f.register(f.platform);
    f.store.control = { phase: 'active', runId: 'old' };
    f.store.heapExpanded = true;
    f.api.get = async () => wireSample(1000, MB, 'old');
    await f.fetchSnapshot();
    f.store.synced = true;
    f.store.mountedViews = 1;
    const reads = [];
    f.api.get = async path => {
        reads.push(path);
        return inactiveRun;
    };
    f.setUser({ id: 2 });
    assert.equal(f.store.snapshot, null);
    assert.equal(f.store.control.runId, undefined);
    assert.equal((f.store.control.phase === 'active'), false);
    assert.equal(f.store.heapExpanded, false);
    await new Promise(setImmediate);
    assert.deepEqual(reads, [monitoringPath]);
    f.setUser({ id: 2 });
    assert.equal(reads.length, 1, 'The same user keeps the viewer');
});
