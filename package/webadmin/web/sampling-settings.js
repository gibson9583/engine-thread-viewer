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

export function loadSamplingSettings(key) {
    const legacy = readSavedValue(key);
    return Object.fromEntries(Object.entries(SAMPLING_FIELDS).map(([name, field]) => {
        const value = readSavedValue(key + ':' + name) ?? legacy?.[name];
        return [name, isSamplingValue(field, value) ? value : field.defaultValue];
    }));
}

export function saveSamplingSetting(key, name, value) {
    try {
        localStorage.setItem(key + ':' + name, JSON.stringify(value));
    } catch {
        // Users can still customize this session when browser storage is unavailable.
    }
}
