/* Pure snapshot helpers shared by rendering, filtering and regression tests. */

import { SAMPLING_FIELDS } from './sampling-settings.js';

export const CATEGORIES = [
    'Channel Processing', 'Channel Management', 'Executor', 'Database Pool',
    'HTTP / Servlet', 'Event System', 'Plugin', 'Scheduler', 'JMX / Management',
    'System / JVM', 'Other'
];

export const ASSOCIATIONS = {
    execution: 'Current execution',
    ownership: 'Channel ownership',
    management: 'Channel management',
    unassigned: 'Unassigned',
    unknown: 'Not reported'
};

export function asBool(value) {
    if (typeof value === 'boolean') return value;
    if (value === 'true') return true;
    if (value === 'false') return false;
    if (value && typeof value === 'object') {
        for (const v of Object.values(value)) return asBool(v);
    }
    return false;
}

const num = (value, fallback = 0) => {
    if (value === undefined || value === null || value === '') return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};
const str = value => value === undefined || value === null || value === '' ? null : String(value);
const id = value => str(value)?.toLowerCase() ?? null;
const BYTES_PER_MB = 1_000_000;
const BYTES_PER_MIB = 1024 ** 2;
const MAX_HEAP_HISTORY_MINUTES = SAMPLING_FIELDS.historyMinutes.max;
const HEAP_HISTORY_LIMIT = MAX_HEAP_HISTORY_MINUTES * 60 / SAMPLING_FIELDS.intervalSeconds.min + 1;

function nullableCounter(value) {
    if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null;
    const counter = Number(value);
    return Number.isSafeInteger(counter) && counter >= 0 ? counter : null;
}

// The engine sends Java longs as JSON numbers. Preserve large allocation counters
// before JSON.parse can round them. The member delimiter and unescaped quotes
// distinguish an actual field from counter-shaped text in a thread name or stack.
export function preserveAllocationCounters(text) {
    if (!text.trimStart().startsWith('{')) return text;
    return text.replace(/([,{]\s*"allocatedBytes"\s*:\s*)([1-9]\d{15,})(?=\s*[,}])/g, '$1"$2"');
}

function allocationCounter(value) {
    if (typeof value === 'number') {
        return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : null;
    }
    if (typeof value !== 'string' || !/^\d{1,19}$/.test(value)) return null;
    const bytes = BigInt(value);
    return bytes <= 9223372036854775807n ? bytes : null;
}

export function normalizeThread(t, asList) {
    if (!t || typeof t !== 'object') return null;
    const cpuTimeNanos = num(t.cpuTimeNanos, -1);
    const connectorMetadataId = num(t.connectorMetadataId, -1);
    return {
        threadId: num(t.threadId),
        name: String(t.name ?? ''),
        state: String(t.state ?? ''),
        daemon: asBool(t.daemon),
        priority: num(t.priority),
        threadGroup: str(t.threadGroup),
        cpuTimeNanos,
        userTimeNanos: num(t.userTimeNanos, -1),
        cpuMs: cpuTimeNanos >= 0 ? Math.floor(cpuTimeNanos / 1_000_000) : -1,
        allocatedBytes: allocationCounter(t.allocatedBytes),
        allocatedMBPerSecond: null,
        blockedCount: num(t.blockedCount),
        blockedTimeMs: num(t.blockedTimeMs, -1),
        waitedCount: num(t.waitedCount),
        waitedTimeMs: num(t.waitedTimeMs, -1),
        lockName: str(t.lockName),
        lockOwnerId: num(t.lockOwnerId, -1),
        lockOwnerName: str(t.lockOwnerName),
        stackTrace: asList(t.stackTrace, 'string').filter(frame => typeof frame === 'string'),
        category: str(t.category) || 'Other',
        channelName: str(t.channelName),
        savedChannelName: str(t.savedChannelName),
        channelId: id(t.channelId),
        connectorName: str(t.connectorName),
        connectorMetadataId: connectorMetadataId >= 0 ? connectorMetadataId : null,
        role: str(t.role),
        // Old servers did not distinguish execution from ownership; do not infer
        // either from the presence of a channel ID on a legacy response.
        associationKind: str(t.associationKind) || 'unknown',
        resolutionStatus: str(t.resolutionStatus) || 'unknown',
        matchReason: str(t.matchReason),
        deadlocked: asBool(t.deadlocked),
        jstackDump: str(t.jstackDump)
    };
}

export function decodeSnapshot(raw, asList) {
    if (!raw || typeof raw !== 'object') return null;
    return {
        timestamp: num(raw.timestamp, Date.now()),
        totalThreadCount: num(raw.totalThreadCount),
        daemonThreadCount: num(raw.daemonThreadCount),
        peakThreadCount: num(raw.peakThreadCount),
        deadlockDetected: asBool(raw.deadlockDetected),
        heapUsedBytes: nullableCounter(raw.heapUsedBytes),
        heapCommittedBytes: nullableCounter(raw.heapCommittedBytes),
        heapMaxBytes: nullableCounter(raw.heapMaxBytes),
        jvmStartTimeMillis: nullableCounter(raw.jvmStartTimeMillis),
        sampleUptimeMillis: nullableCounter(raw.sampleUptimeMillis),
        threads: asList(raw.threads, 'threadInfo')
            .map(t => normalizeThread(t, asList)).filter(t => t && t.name),
        channels: asList(raw.channels, 'channelInfo').filter(c => c && c.id).map(c => ({
            id: id(c.id), name: str(c.name) || String(c.id),
            savedName: str(c.savedName), deployed: asBool(c.deployed)
        }))
    };
}

export function addAllocationRates(snapshot, previous) {
    if (!previous || snapshot.jvmStartTimeMillis === null || snapshot.jvmStartTimeMillis !== previous.jvmStartTimeMillis
            || snapshot.sampleUptimeMillis === null || previous.sampleUptimeMillis === null) return;
    const elapsedSeconds = (snapshot.sampleUptimeMillis - previous.sampleUptimeMillis) / 1000;
    if (elapsedSeconds <= 0) return;

    const previousBytes = new Map(previous.threads.map(t => [t.threadId, t.allocatedBytes]));
    for (const thread of snapshot.threads) {
        const before = previousBytes.get(thread.threadId);
        const after = thread.allocatedBytes;
        if (thread.threadId > 0 && before != null && after !== null && after >= before) {
            thread.allocatedMBPerSecond = Number(after - before) / BYTES_PER_MB / elapsedSeconds;
        }
    }
}

export function appendHeapSample(history, snapshot) {
    const { jvmStartTimeMillis, sampleUptimeMillis, heapUsedBytes, heapCommittedBytes } = snapshot;
    if (jvmStartTimeMillis === null || sampleUptimeMillis === null) return [];
    const last = history.at(-1);
    if (last && (last.jvmStartTimeMillis !== jvmStartTimeMillis || last.sampleUptimeMillis > sampleUptimeMillis)) {
        history = [];
    } else if (last?.sampleUptimeMillis === sampleUptimeMillis) {
        history = history.slice(0, -1);
    }
    const samples = [...history, { jvmStartTimeMillis, sampleUptimeMillis, heapUsedBytes, heapCommittedBytes }];
    return heapHistoryWithin(samples, MAX_HEAP_HISTORY_MINUTES).slice(-HEAP_HISTORY_LIMIT);
}

export function heapHistoryWithin(history, minutes) {
    if (!history.length) return history;
    const cutoff = history.at(-1).sampleUptimeMillis - minutes * 60_000;
    const first = history.findIndex(point => point.sampleUptimeMillis >= cutoff);
    return first > 0 ? history.slice(first) : history;
}

const heapNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

export const formatHeapBytes = bytes => bytes === null ? 'Unavailable' : `${heapNumber.format(bytes / BYTES_PER_MIB)} MiB`;
export const formatAllocationRate = rate => rate === null ? '—' : rate > 0 && rate < 0.01 ? '<0.01' : rate.toFixed(2);

export function channelOptions(snapshot, selectedId = '') {
    const byId = new Map((snapshot?.channels || []).map(c => [c.id, { ...c }]));
    for (const t of snapshot?.threads || []) {
        if (t.channelId && !byId.has(t.channelId)) {
            byId.set(t.channelId, { id: t.channelId, name: t.channelName || t.channelId,
                savedName: t.savedChannelName, deployed: null });
        }
    }
    // Keep an absent selection visible, so the control cannot display "All"
    // while an invisible old selection still filters out every row.
    if (selectedId && !byId.has(selectedId)) {
        byId.set(selectedId, { id: selectedId, name: selectedId, missing: true });
    }
    const channels = [...byId.values()];
    const names = new Map();
    for (const c of channels) names.set(c.name, (names.get(c.name) || 0) + 1);
    return channels.map(c => ({ ...c,
        label: c.missing ? `${c.id} (not in this snapshot)`
            : names.get(c.name) > 1 ? `${c.name} [${c.id}]` : c.name,
        title: `${c.name} [${c.id}]${c.savedName && c.savedName !== c.name ? `; saved name: ${c.savedName}` : ''}`
    })).sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
}

export function categoryOptions(snapshot, selected = '') {
    return [...new Set([...CATEGORIES, ...(snapshot?.threads || []).map(t => t.category), selected])]
        .filter(Boolean).sort();
}

export function associationLabel(kind) {
    return Object.hasOwn(ASSOCIATIONS, kind) ? ASSOCIATIONS[kind] : kind;
}

export function filterThreads(snapshot, filters) {
    const { search = '', channel = '', category = '', state = '', association = '' } = filters;
    const query = search.trim().toLowerCase();
    return (snapshot?.threads || []).filter(t => {
        if (channel && t.channelId !== channel) return false;
        if (category && t.category !== category) return false;
        if (state && t.state !== state) return false;
        if (association && t.associationKind !== association) return false;
        if (!query) return true;
        return [t.name, t.channelName, t.savedChannelName, t.channelId,
            t.connectorName, t.connectorMetadataId, t.role, ...t.stackTrace]
            .filter(v => v !== null && v !== undefined).join(' ').toLowerCase().includes(query);
    });
}

export const formatTimeMs = value => value >= 0 ? `${value.toFixed(1)} ms` : 'Unavailable';
export const formatTimeNanos = value => formatTimeMs(value < 0 ? -1 : value / 1_000_000);

export function attributionLines(t) {
    const lines = [
        `Association: ${associationLabel(t.associationKind)}`,
        `Resolution: ${t.resolutionStatus === 'unknown' ? 'Not reported by this server' : t.resolutionStatus}`
    ];
    if (t.matchReason) lines.push(`Match reason: ${t.matchReason}`);
    if (t.channelId) lines.push(`Channel: ${t.channelName || '(name unavailable)'} [${t.channelId}]`);
    if (t.savedChannelName && t.savedChannelName !== t.channelName) {
        lines.push(`Saved channel name: ${t.savedChannelName} (differs from captured channel name)`);
    }
    if (t.connectorName || t.connectorMetadataId !== null) {
        lines.push(`Connector: ${t.connectorName || '(name unavailable)'}${t.connectorMetadataId !== null ? ` [metadata ID=${t.connectorMetadataId}]` : ''}`);
    }
    if (t.role) lines.push(`Role: ${t.role}`);
    return lines;
}

export function detailText(t) {
    let s = `Thread: ${t.name} (id=${t.threadId})\n`;
    s += `State: ${t.state}  |  Daemon: ${t.daemon}  |  Priority: ${t.priority}  |  Group: ${t.threadGroup ?? ''}\n`;
    s += `Lifetime thread CPU: ${formatTimeNanos(t.cpuTimeNanos)}  |  Lifetime thread user time: ${formatTimeNanos(t.userTimeNanos)}\n`;
    s += 'CPU/user totals belong to this thread, including work for previous channels.\n';
    s += `Blocked: ${t.blockedCount} (${formatTimeMs(t.blockedTimeMs)})  |  Waited: ${t.waitedCount} (${formatTimeMs(t.waitedTimeMs)})\n`;
    s += attributionLines(t).join('\n') + '\n';
    if (t.lockName) {
        s += `Waiting on: ${t.lockName}\n`;
        if (t.lockOwnerId >= 0) s += `Lock owner: ${t.lockOwnerName} (id=${t.lockOwnerId})\n`;
    }
    if (t.deadlocked) s += '*** DEADLOCKED ***\n';
    s += `\n--- Stack Trace (${t.stackTrace.length} frames) ---\n`;
    for (const frame of t.stackTrace) s += '    at ' + frame + '\n';
    return s;
}
