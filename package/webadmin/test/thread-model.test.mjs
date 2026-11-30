import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeSnapshot as normalizeSnapshot, preserveAllocationCounters, channelOptions, categoryOptions, filterThreads,
    detailText, addAllocationRates, appendHeapSample, heapHistoryWithin } from '../web/thread-model.js';

import { asList } from './wire-fixture.mjs';

const id = 'e9222026-0922-4000-8000-000000000001';
const otherId = 'e9222026-0922-4000-8000-000000000002';
const thread = (changes = {}) => ({ threadId: 90, name: 'JavaScript Task', state: 'TIMED_WAITING',
    channelId: id, channelName: 'Deployed name', savedChannelName: 'Saved rename',
    connectorName: 'Send (1) Backup', connectorMetadataId: 1, role: 'JavaScript Writer JavaScript Task',
    associationKind: 'execution', resolutionStatus: 'matched', matchReason: 'Deployed channel and connector metadata match',
    cpuTimeNanos: 1200000, userTimeNanos: -1, stackTrace: { string: 'java.lang.Thread.sleep(Native Method)' }, ...changes });
const snapshot = (threads = [thread()], channels = [{ id, name: 'Deployed name', savedName: 'Saved rename', deployed: true }]) =>
    normalizeSnapshot({ threads, channels, timestamp: 1234 }, asList);

test('decodes actual unaliased singleton and multirow channel/thread wire shapes', () => {
    for (const many of [false, true]) {
        const t = thread({ connectorMetadataId: '0', cpuTimeNanos: '1200000', daemon: { boolean: true } });
        const c = { id: id.toUpperCase(), name: 'Deployed name', savedName: 'Saved rename', deployed: 'true' };
        const s = normalizeSnapshot({
            threads: { 'com.mirth.connect.plugins.threadviewer.shared.ThreadInfo': many ? [t, t] : t },
            channels: { 'com.mirth.connect.plugins.threadviewer.shared.ChannelInfo': many ? [c, c] : c }
        }, asList);
        assert.equal(s.threads.length, many ? 2 : 1);
        assert.equal(s.channels.length, many ? 2 : 1);
        assert.equal(s.channels[0].id, id);
        assert.equal(s.channels[0].deployed, true);
        assert.equal(s.threads[0].connectorMetadataId, 0);
        assert.equal(s.threads[0].daemon, true);
        assert.deepEqual(s.threads[0].stackTrace, ['java.lang.Thread.sleep(Native Method)']);
    }
});

test('legacy responses derive stable ID options without inventing association metadata', () => {
    const s = normalizeSnapshot({ threads: { threadInfo: { name: 'Legacy thread', channelId: id,
        channelName: 'Legacy channel', stackTrace: {} } }, deployedChannelNames: { string: 'Legacy channel' } }, asList);
    assert.equal(s.threads[0].associationKind, 'unknown');
    assert.equal(s.threads[0].resolutionStatus, 'unknown');
    assert.equal(s.threads[0].connectorMetadataId, null);
    assert.equal(s.threads[0].cpuMs, -1);
    assert.deepEqual(s.threads[0].stackTrace, []);
    assert.equal(channelOptions(s)[0].id, id);
    assert.equal(filterThreads(s, { channel: id }).length, 1);
    assert.equal(filterThreads(s, { association: 'execution' }).length, 0);
    assert.match(detailText(s.threads[0]), /Not reported by this server/);
});

test('channel filtering survives rename and does not conflate duplicate names', () => {
    const s = snapshot([thread({ channelName: 'Renamed' }), thread({ threadId: 91, channelId: otherId, channelName: 'Renamed' })],
        [{ id, name: 'Renamed' }, { id: otherId, name: 'Renamed' }]);
    const options = channelOptions(s, id);
    assert.deepEqual(options.map(c => c.id), [id, otherId]);
    assert.notEqual(options[0].label, options[1].label);
    assert.equal(filterThreads(s, { channel: id })[0].threadId, 90);
    assert.equal(filterThreads(s, { channel: id }).length, 1);
});

test('metadata includes idle channels; missing or removed selections remain visible', () => {
    const s = snapshot([], [{ id, name: 'Idle' }]);
    assert.equal(channelOptions(s, id)[0].label, 'Idle');
    const missing = channelOptions(s, otherId).find(c => c.id === otherId);
    assert.equal(missing.missing, true);
    assert.match(missing.label, /not in this snapshot/);
    assert.equal(filterThreads(s, { channel: otherId }).length, 0);
    assert.equal(channelOptions(null, id)[0].id, id);
});

test('association filters follow current snapshots when a shared worker changes channels and goes idle', () => {
    const current = snapshot([thread(), thread({ threadId: 91, channelId: otherId, associationKind: 'ownership' })]);
    assert.deepEqual(filterThreads(current, { association: 'execution', channel: id }).map(t => t.threadId), [90]);
    const next = snapshot([thread({ channelId: otherId })]);
    assert.equal(filterThreads(next, { channel: id }).length, 0);
    assert.equal(filterThreads(next, { channel: otherId }).length, 1);
    const idle = snapshot([thread({ channelId: null, channelName: null, savedChannelName: null,
        associationKind: 'unassigned', category: 'Executor' })]);
    assert.equal(filterThreads(idle, { channel: otherId }).length, 0);
    assert.equal(filterThreads(idle, { association: 'unassigned' }).length, 1);
});

test('search covers full connector names, saved names, roles and frames; categories accept new server values', () => {
    const s = snapshot([thread({ category: 'Future category' })]);
    for (const search of ['Send (1) Backup', 'Saved rename', 'Writer JavaScript', 'Thread.sleep']) {
        assert.equal(filterThreads(s, { search }).length, 1, search);
    }
    assert.ok(categoryOptions(s).includes('Channel Management'));
    assert.ok(categoryOptions(s).includes('Executor'));
    assert.ok(categoryOptions(s).includes('Future category'));
});

test('copied details preserve attribution, deployed/saved mismatch and unavailable lifetime metrics', () => {
    const text = detailText(snapshot().threads[0]);
    assert.match(text, /Lifetime thread CPU: 1.2 ms/);
    assert.match(text, /Lifetime thread user time: Unavailable/);
    assert.match(text, /including work for previous channels/);
    assert.match(text, /Connector: Send \(1\) Backup \[metadata ID=1\]/);
    assert.match(text, /Role: JavaScript Writer JavaScript Task/);
    assert.match(text, /Saved channel name: Saved rename \(differs from captured channel name\)/);
    assert.match(text, /Resolution: matched/);
    assert.match(text, /Match reason: Deployed channel and connector metadata match/);
});

const MiB = 1024 ** 2;

function memorySample(uptime, threads = [thread({ allocatedBytes: 0 })], jvmStart = 1000) {
    return normalizeSnapshot({ threads, jvmStartTimeMillis: jvmStart, sampleUptimeMillis: uptime,
        heapUsedBytes: String(12 * MiB), heapCommittedBytes: 16 * MiB, heapMaxBytes: -1 }, asList);
}

test('decodes optional counters without replacing missing quantities or genuine zeroes', () => {
    const legacy = snapshot();
    assert.equal(legacy.heapUsedBytes, null);
    assert.equal(legacy.sampleUptimeMillis, null);
    assert.equal(legacy.threads[0].allocatedBytes, null);
    const sample = memorySample(0, [thread({ allocatedBytes: '0' }), thread({ allocatedBytes: Number.MAX_SAFE_INTEGER + 1 })]);
    assert.equal(sample.heapUsedBytes, 12 * MiB);
    assert.equal(sample.heapCommittedBytes, 16 * MiB);
    assert.equal(sample.heapMaxBytes, null);
    assert.equal(sample.sampleUptimeMillis, 0);
    assert.equal(sample.threads[0].allocatedBytes, 0n);
    assert.equal(sample.threads[1].allocatedBytes, null);
});

test('preserves long counter literals without changing quoted content or unrelated numbers', () => {
    const nearMax = '9223372036854775806';
    const stack = '{"allocatedBytes":9223372036854775806}, "allocatedBytes":9223372036854775807';
    const raw = `{ "allocatedBytes" : ${nearMax} , "frames":${JSON.stringify(stack)}, "other":1000000000000000 }`;
    const parsed = JSON.parse(preserveAllocationCounters(raw));
    assert.equal(parsed.allocatedBytes, nearMax);
    assert.equal(parsed.frames, stack);
    assert.equal(parsed.other, 1000000000000000);
    for (const body of ['{"allocatedBytes":0}', '{"allocatedBytes":"9223372036854775806"}',
        '{"allocatedBytes":-1000000000000000}', '{"allocatedBytes":1000000000000000.5}',
        '<name>{"allocatedBytes":9223372036854775806}</name>']) {
        assert.equal(preserveAllocationCounters(body), body);
    }
});

test('preserves one-byte allocation deltas across the safe-number boundary and near Long.MAX_VALUE', () => {
    for (const [earlier, later] of [[Number.MAX_SAFE_INTEGER, '9007199254740992'],
        ['9223372036854775806', '9223372036854775807']]) {
        const before = memorySample(1000, [thread({ allocatedBytes: earlier })]);
        const after = memorySample(2000, [thread({ allocatedBytes: later })]);
        addAllocationRates(after, before);
        assert.equal(after.threads[0].allocatedMBPerSecond, 0.000001);
    }
    const invalid = memorySample(1000, [thread({ allocatedBytes: '9223372036854775808' })]);
    assert.equal(invalid.threads[0].allocatedBytes, null);
});

test('calculates allocation from actual JVM elapsed time and keeps unavailable rates distinct', () => {
    const before = memorySample(2500, [thread({ allocatedBytes: 5 * MiB }), thread({ threadId: 91, allocatedBytes: 1 }),
        thread({ threadId: 92, allocatedBytes: 7 }), thread({ threadId: 93 })]);
    const after = memorySample(10500, [thread({ name: 'Reassigned worker', allocatedBytes: 25 * MiB }),
        thread({ threadId: 91, allocatedBytes: 1 }), thread({ threadId: 92, allocatedBytes: 5 }),
        thread({ threadId: 93, allocatedBytes: 20 }), thread({ threadId: 94, allocatedBytes: 100 })]);
    addAllocationRates(after, before);
    assert.deepEqual(after.threads.map(t => t.allocatedMBPerSecond), [2.62144, 0, null, null, null]);

    for (const next of [memorySample(10500), memorySample(500), memorySample(null), memorySample(12000, undefined, 2000)]) {
        addAllocationRates(next, after);
        assert.equal(next.threads[0].allocatedMBPerSecond, null);
    }
    const absent = memorySample(11000, []);
    const returned = memorySample(11500, [thread({ allocatedBytes: 26 * MiB })]);
    addAllocationRates(returned, absent);
    assert.equal(returned.threads[0].allocatedMBPerSecond, null);
});

test('chart window selects existing data without discarding the longer history', () => {
    let history = [];
    for (let index = 0; index < 70; index++) history = appendHeapSample(history, memorySample(index * 5000));
    assert.equal(history.length, 70);
    assert.equal(heapHistoryWithin(history, 5).length, 61);
    assert.equal(heapHistoryWithin(history, 5)[0].sampleUptimeMillis, 45000);
    assert.equal(heapHistoryWithin(history, 1).length, 13);
    assert.equal(heapHistoryWithin(history, 30).length, 70);
    assert.equal(history.at(-1).sampleUptimeMillis, 345000);

    history = appendHeapSample(history, { ...memorySample(345000), heapUsedBytes: MiB });
    assert.equal(history.length, 70);
    assert.equal(history.at(-1).heapUsedBytes, MiB);
    history = appendHeapSample(history, memorySample(2146000));
    assert.equal(history.length, 1);
    history = appendHeapSample(history, memorySample(5000, undefined, 2000));
    assert.equal(history[0].jvmStartTimeMillis, 2000);
    assert.equal(history.length, 1);
});

test('heap retention fits a 30-minute window at one second and bounds extra manual refreshes', () => {
    let history = [];
    for (let index = 0; index <= 1800; index++) history = appendHeapSample(history, memorySample(index * 1000));
    assert.equal(history.length, 1801);
    assert.equal(history[0].sampleUptimeMillis, 0);

    history = appendHeapSample(history, memorySample(1800500));
    history = appendHeapSample(history, memorySample(1800999));
    assert.equal(history.length, 1801);
    assert.equal(history[0].sampleUptimeMillis, 2000);
});
