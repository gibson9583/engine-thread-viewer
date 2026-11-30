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

export function loadSamplingSettings(key) {
    try {
        const saved = JSON.parse(localStorage.getItem(key));
        return Object.fromEntries(Object.entries(SAMPLING_FIELDS).map(([name, field]) => [
            name, isSamplingValue(field, saved?.[name]) ? saved[name] : field.defaultValue
        ]));
    } catch {
        return DEFAULT_SAMPLING;
    }
}

export function saveSamplingSettings(key, settings) {
    try {
        localStorage.setItem(key, JSON.stringify(settings));
    } catch {
        // Users can still customize this session when browser storage is unavailable.
    }
}
