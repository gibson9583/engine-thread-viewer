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

function rememberTick(tick) {
    if (Number.isSafeInteger(tick) && tick < Number.MAX_SAFE_INTEGER) lastEdit = Math.max(lastEdit, tick);
}

function versionedEdit(tick, value) {
    return { version: String(tick).padStart(16, '0') + '-' + value, value };
}

// Reserve an order when the user acts, independently of when the engine is
// identified. Promotions between storage areas and retries reuse this record.
export function samplingEdit(value, stage) {
    const shared = readSavedValue(EDIT_CLOCK_KEY);
    rememberTick(shared);
    const tick = lastEdit = Math.max(Date.now(), lastEdit + 1);
    // An absent local clock can mean that another tab is reserving edits in
    // IndexedDB. Freeing space must not start a second independent clock.
    if (!Number.isSafeInteger(shared) && typeof indexedDB !== 'undefined') {
        stage(versionedEdit(tick, value));
        return reserveOverflowEdit(tick, value);
    }
    try {
        localStorage.setItem(EDIT_CLOCK_KEY, String(tick));
        return versionedEdit(tick, value);
    } catch {
        return reserveOverflowEdit(tick, value);
    }
}

// Web Admin rotates this public generation on each login. A pending edit can
// survive a reload without assigning it to an unverified engine.
export function pendingSamplingKey(userId) {
    try {
        const login = document.cookie?.match(/(?:^|;\s*)oie-login=([0-9a-f]{32})(?:;|$)/)?.[1];
        const base = document.querySelector?.('meta[name="oie-webadmin-app-base"]')?.content || '';
        return login && userId ? 'thread-viewer.sampling-pending:' + JSON.stringify([base, userId, login]) : null;
    } catch {
        return null;
    }
}

// Only reuse an engine ID that this tab verified under the same Web Admin
// login and mount. A reload can then save directly during a slow ID lookup.
const VERIFIED_ENGINE = 'thread-viewer.verified-engine';
export function verifiedServerId(loginKey, serverId) {
    if (!loginKey) return null;
    try {
        if (serverId) sessionStorage.setItem(VERIFIED_ENGINE, JSON.stringify([loginKey, serverId]));
        const entry = JSON.parse(sessionStorage.getItem(VERIFIED_ENGINE));
        return Array.isArray(entry) && entry[0] === loginKey ? entry[1] : null;
    } catch {
        return null;
    }
}

export function latestRecord(...records) {
    return records.reduce((latest, record) =>
        record && (!latest || record.version > latest.version) ? record : latest, null);
}

export function localSamplingRecord(key, name, edit, clearThrough) {
    if (!key) return null;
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
            if (record < prefix + newest.version || (clearThrough && record <= prefix + clearThrough)) {
                localStorage.removeItem(record);
            }
        }
    } catch {
        // Browser storage can be unavailable. A session edit still applies.
    }
    if (newest) {
        rememberTick(Number(newest.version.slice(0, 16)));
        return newest;
    }
    const legacy = readSavedValue(fieldKey) ?? readSavedValue(key)?.[name];
    return isSamplingValue(field, legacy) ? { version: '', value: legacy } : null;
}

// A full localStorage area cannot allocate a new version key. IndexedDB has
// its own quota and serializes read/compare/write transactions across tabs.
let database;

function openSamplingDatabase() {
    if (!database) {
        database = new Promise((resolve, reject) => {
            const request = indexedDB.open('thread-viewer-sampling', 1);
            request.onupgradeneeded = () => {
                request.result.createObjectStore('fields');
                // On a new database there are no fallback reservations. Use
                // the synchronous clock if this origin can allocate its key.
                try {
                    if (localStorage.getItem(EDIT_CLOCK_KEY) === null) localStorage.setItem(EDIT_CLOCK_KEY, String(Date.now()));
                } catch { /* A full origin will use the IndexedDB clock. */ }
            };
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                db.onclose = () => { database = null; };
                db.onversionchange = () => { db.close(); database = null; };
                resolve(db);
            };
        }).catch(() => { database = null; return null; });
    }
    return database;
}

function readOverflowClock(fields, useClock) {
    const read = fields.get(EDIT_CLOCK_KEY);
    read.onsuccess = () => {
        if (Number.isSafeInteger(read.result)) {
            useClock(read.result);
            return;
        }
        // Migrate older databases which have field records but no clock.
        const existing = fields.getAll();
        existing.onsuccess = () => {
            let floor = 0;
            for (const record of existing.result) {
                if (/^\d{16}-\d+$/.test(record?.version)) floor = Math.max(floor, Number(record.version.slice(0, 16)));
            }
            useClock(floor);
        };
    };
}

async function reserveOverflowEdit(tick, value) {
    const db = await openSamplingDatabase();
    // Opening a brand-new database may just have initialized the local clock.
    // Replacing its value can still fail if its storage area is full.
    const shared = readSavedValue(EDIT_CLOCK_KEY);
    if (Number.isSafeInteger(shared)) {
        try {
            // Another tab may have acted during the open. Retain the order
            // captured before the await and never lower its shared clock.
            localStorage.setItem(EDIT_CLOCK_KEY, String(Math.max(tick, shared)));
            rememberTick(tick);
            return versionedEdit(tick, value);
        } catch { /* Reserve against the durable fallback clock below. */ }
    }
    if (db) {
        try {
            tick = await new Promise((resolve, reject) => {
                const tx = db.transaction('fields', 'readwrite');
                const fields = tx.objectStore('fields');
                readOverflowClock(fields, floor => {
                    tick = Math.max(tick, floor + 1);
                    fields.put(tick, EDIT_CLOCK_KEY);
                });
                tx.oncomplete = () => resolve(tick);
                tx.onabort = () => reject(tx.error);
            });
            rememberTick(tick);
        } catch { /* Both stores may be unavailable. Keep the original action for Retry save. */ }
    }
    return versionedEdit(tick, value);
}

export async function overflowSamplingRecord(key, name, edit, clearThrough) {
    if (!key) return null;
    const db = await openSamplingDatabase();
    if (!db) return null;
    try {
        return await new Promise((resolve, reject) => {
            const tx = db.transaction('fields', edit || clearThrough ? 'readwrite' : 'readonly');
            const fields = tx.objectStore('fields');
            const fieldKey = [key, name];
            const read = fields.get(fieldKey);
            let record;
            read.onsuccess = () => {
                const saved = read.result;
                if (saved && /^\d{16}-\d+$/.test(saved.version) && isSamplingValue(SAMPLING_FIELDS[name], saved.value)) {
                    record = saved;
                    rememberTick(Number(saved.version.slice(0, 16)));
                }
                if (edit && (!record || edit.version > record.version)) {
                    // A local clock can fit even when the field does not.
                    // Keep the fallback floor current for future reservations.
                    const tick = Number(edit.version.slice(0, 16));
                    readOverflowClock(fields, floor => fields.put(Math.max(floor, tick), EDIT_CLOCK_KEY));
                    fields.put(edit, fieldKey);
                    record = edit;
                } else if (clearThrough && record && record.version <= clearThrough) {
                    fields.delete(fieldKey);
                    record = null;
                }
            };
            tx.oncomplete = () => resolve(record || null);
            tx.onabort = () => reject(tx.error);
        });
    } catch {
        return null;
    }
}

export function clearPendingSampling(key, name, version) {
    if (!key) return;
    // Another tab may already have staged its next edit in either store.
    localSamplingRecord(key, name, null, version);
    void overflowSamplingRecord(key, name, null, version);
}
