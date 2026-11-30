export const SAMPLING_FIELDS = {
    intervalSeconds: { defaultValue: 5, min: 1, max: 60 },
    historyMinutes: { defaultValue: 5, min: 1, max: 30 }
};

export const DEFAULT_SAMPLING = {
    intervalSeconds: SAMPLING_FIELDS.intervalSeconds.defaultValue,
    historyMinutes: SAMPLING_FIELDS.historyMinutes.defaultValue
};

export function isSamplingValue(field, value) {
    return Number.isInteger(value) && value >= field.min && value <= field.max;
}

export function samplingKey(serverId, userId) {
    if (typeof serverId !== 'string' || !serverId.trim() || !userId) return null;
    return 'thread-viewer.sampling:' + JSON.stringify([serverId.trim(), userId]);
}

function readSavedValue(key) {
    try {
        return JSON.parse(localStorage.getItem(key));
    } catch {
        return null;
    }
}

const EDIT_CLOCK_KEY = 'thread-viewer.sampling-edit-clock';
let lastEdit = 0;

// Stamp the action even when its engine is still unknown. The shared clock
// orders consecutive edits from different tabs within the same millisecond.
export function samplingEdit(value) {
    const saved = readSavedValue(EDIT_CLOCK_KEY);
    const shared = Number.isSafeInteger(saved) && saved < Number.MAX_SAFE_INTEGER ? saved : 0;
    lastEdit = Math.max(Date.now(), lastEdit + 1, shared + 1);
    try {
        localStorage.setItem(EDIT_CLOCK_KEY, String(lastEdit));
    } catch { /* The edit can still apply to this session. */ }
    // Concurrent actions that read the same clock have a stable tie-breaker.
    return { version: String(lastEdit).padStart(16, '0') + '-' + value, value };
}

export function samplingValue(key, name, edit) {
    const field = SAMPLING_FIELDS[name];
    const fieldKey = key + ':' + name;
    const prefix = fieldKey + ':';
    // Separate version keys keep a late write from replacing a newer one,
    // even if two tabs enter this function concurrently.
    if (edit) {
        try {
            localStorage.setItem(prefix + edit.version, String(edit.value));
        } catch { /* Read-only storage can still contain a later edit. */ }
    }
    let newest;
    try {
        const records = [];
        for (let index = 0; index < localStorage.length; index++) {
            const record = localStorage.key(index);
            if (!record?.startsWith(prefix)) continue;
            const version = record.slice(prefix.length);
            const value = readSavedValue(record);
            if (!isSamplingValue(field, value) || !/^\d{16}-\d+$/.test(version)) continue;
            if (!newest || version > newest.version) newest = { version, value };
            records.push(record);
        }
        for (const record of records) {
            if (record < prefix + newest.version) localStorage.removeItem(record);
        }
    } catch {
        // Browser storage can be unavailable. A session edit still applies.
    }
    if (edit && (!newest || edit.version > newest.version)) return edit.value;
    if (newest) return newest.value;
    const legacy = readSavedValue(fieldKey) ?? readSavedValue(key)?.[name];
    return isSamplingValue(field, legacy) ? legacy : field.defaultValue;
}

export function loadSamplingSettings(key, pending) {
    return Object.fromEntries(Object.keys(SAMPLING_FIELDS).map(name =>
        [name, samplingValue(key, name, pending[name])]));
}
