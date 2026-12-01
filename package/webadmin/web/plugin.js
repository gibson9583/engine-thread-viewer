// web/plugin.jsx
import { platform } from "@oie/web-shell";

// web/tv-css.generated.js
var TV_CSS = `/*! tailwindcss v4.3.2 | MIT License | https://tailwindcss.com */
@layer properties;
@layer theme, utilities;
@layer theme {
  :root, :host {
    --font-mono: var(--font-mono);
    --spacing: 0.25rem;
    --font-weight-semibold: 600;
    --font-weight-bold: 700;
  }
}
@layer utilities {
  .\\@container {
    container-type: inline-size;
  }
  .invisible {
    visibility: hidden;
  }
  .visible {
    visibility: visible;
  }
  .static {
    position: static;
  }
  .sticky {
    position: sticky;
  }
  .top-0 {
    top: 0;
  }
  .container {
    width: 100%;
    @media (width >= 40rem) {
      max-width: 40rem;
    }
    @media (width >= 48rem) {
      max-width: 48rem;
    }
    @media (width >= 64rem) {
      max-width: 64rem;
    }
    @media (width >= 80rem) {
      max-width: 80rem;
    }
    @media (width >= 96rem) {
      max-width: 96rem;
    }
  }
  .m-0 {
    margin: 0;
  }
  .mt-1 {
    margin-top: var(--spacing);
  }
  .flex {
    display: flex;
  }
  .hidden {
    display: none;
  }
  .table {
    display: table;
  }
  .h-full {
    height: 100%;
  }
  .max-h-\\[55vh\\] {
    max-height: 55vh;
  }
  .min-h-0 {
    min-height: 0;
  }
  .w-full {
    width: 100%;
  }
  .max-w-0 {
    max-width: 0;
  }
  .min-w-0 {
    min-width: 0;
  }
  .flex-1 {
    flex: 1;
  }
  .flex-none {
    flex: none;
  }
  .table-fixed {
    table-layout: fixed;
  }
  .transform {
    transform: var(--tw-rotate-x,) var(--tw-rotate-y,) var(--tw-rotate-z,) var(--tw-skew-x,) var(--tw-skew-y,);
  }
  .cursor-pointer {
    cursor: pointer;
  }
  .resize {
    resize: both;
  }
  .flex-col {
    flex-direction: column;
  }
  .flex-wrap {
    flex-wrap: wrap;
  }
  .items-center {
    align-items: center;
  }
  .gap-1 {
    gap: var(--spacing);
  }
  .gap-2 {
    gap: calc(var(--spacing) * 2);
  }
  .truncate {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .overflow-auto {
    overflow: auto;
  }
  .overflow-x-hidden {
    overflow-x: hidden;
  }
  .overflow-y-auto {
    overflow-y: auto;
  }
  .rounded-\\[4px\\] {
    border-radius: 4px;
  }
  .border {
    border-style: var(--tw-border-style);
    border-width: 1px;
  }
  .border-b {
    border-bottom-style: var(--tw-border-style);
    border-bottom-width: 1px;
  }
  .border-\\[var\\(--bg3\\)\\] {
    border-color: var(--bg3);
  }
  .bg-bg0 {
    background-color: var(--bg0);
  }
  .bg-bg1 {
    background-color: var(--bg1);
  }
  .p-2 {
    padding: calc(var(--spacing) * 2);
  }
  .p-3 {
    padding: calc(var(--spacing) * 3);
  }
  .px-1 {
    padding-inline: var(--spacing);
  }
  .px-2 {
    padding-inline: calc(var(--spacing) * 2);
  }
  .py-0 {
    padding-block: 0;
  }
  .text-left {
    text-align: left;
  }
  .text-right {
    text-align: right;
  }
  .text-\\[12px\\] {
    font-size: 12px;
  }
  .font-\\[650\\] {
    --tw-font-weight: 650;
    font-weight: 650;
  }
  .font-bold {
    --tw-font-weight: var(--font-weight-bold);
    font-weight: var(--font-weight-bold);
  }
  .font-semibold {
    --tw-font-weight: var(--font-weight-semibold);
    font-weight: var(--font-weight-semibold);
  }
  .\\[word-break\\:break-word\\] {
    word-break: break-word;
  }
  .whitespace-nowrap {
    white-space: nowrap;
  }
  .whitespace-pre-wrap {
    white-space: pre-wrap;
  }
  .text-err {
    color: var(--err);
  }
  .text-text {
    color: var(--text);
  }
  .text-text-dim {
    color: var(--text-dim);
  }
  .text-text-faint {
    color: var(--text-faint);
  }
  .outline {
    outline-style: var(--tw-outline-style);
    outline-width: 1px;
  }
  .blur {
    --tw-blur: blur(8px);
    filter: var(--tw-blur,) var(--tw-brightness,) var(--tw-contrast,) var(--tw-grayscale,) var(--tw-hue-rotate,) var(--tw-invert,) var(--tw-saturate,) var(--tw-sepia,) var(--tw-drop-shadow,);
  }
  .filter {
    filter: var(--tw-blur,) var(--tw-brightness,) var(--tw-contrast,) var(--tw-grayscale,) var(--tw-hue-rotate,) var(--tw-invert,) var(--tw-saturate,) var(--tw-sepia,) var(--tw-drop-shadow,);
  }
  .select-none {
    -webkit-user-select: none;
    user-select: none;
  }
}
.thread-viewer-panel {
  container: thread-viewer / size;
}
.thread-viewer-panel .thread-viewer-toolbar {
  flex: none;
  max-block-size: max(3rem, 25cqh);
  overflow-y: auto;
  gap: 6px;
  padding: 6px 8px;
  padding-inline-start: 13px;
  background: var(--bg2);
  font-size: 11px;
}
.thread-viewer-panel .thread-viewer-toolbar > .sep {
  margin-inline-start: 0;
}
.thread-viewer-toolbar .btn[aria-disabled="true"] {
  opacity: 0.42;
  cursor: not-allowed;
  transform: none;
}
.thread-viewer-toolbar select {
  width: auto;
  max-width: min(240px, 100%);
  min-width: 0;
  height: 31px;
  padding-top: 0;
  padding-bottom: 0;
}
.thread-viewer-toolbar input.thread-viewer-search {
  width: 180px;
  max-width: 100%;
  min-width: 0;
  height: 31px;
}
.thread-viewer-diagnostics {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 12px;
  padding: 2px 8px 2px 13px;
  background: var(--bg2);
  font-size: 11px;
}
.thread-viewer-diagnostics .thread-viewer-status {
  min-width: 0;
  max-block-size: 3lh;
  overflow-y: auto;
  overflow-wrap: anywhere;
}
.thread-viewer tbody td {
  line-height: 19px;
}
.thread-viewer .thread-viewer-sort {
  appearance: none;
  display: flex;
  align-items: center;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}
.thread-viewer .thread-viewer-sort:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
  border-radius: 2px;
}
.thread-viewer-panel .thread-viewer-heap {
  container: thread-viewer-heap / inline-size;
  flex: none;
  border-bottom: 1px solid var(--line);
  background: var(--bg1);
  color: var(--text-dim);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.thread-viewer-heap + .thread-viewer-table-viewport {
  min-block-size: calc(3.5rem + 2 * var(--head-pad-y, 7px) + 2 * var(--row-pad-y, 5px));
}
.thread-viewer-heap-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  padding: 4px 8px;
}
.thread-viewer-heap-summary strong {
  color: var(--text);
}
.thread-viewer-heap-toggle {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.thread-viewer-heap-toggle:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
  border-radius: 2px;
}
.thread-viewer-heap-history {
  margin: 0;
  padding: 2px 8px 6px;
}
.thread-viewer-heap-plot {
  display: flex;
  gap: 8px;
}
.thread-viewer-heap-scale {
  display: flex;
  flex: none;
  flex-direction: column;
  justify-content: space-between;
  text-align: end;
}
.thread-viewer-heap-series {
  position: relative;
  flex: 1 1 0;
  min-inline-size: 0;
  border-block: 1px solid var(--line);
}
.thread-viewer-heap-chart {
  display: block;
  inline-size: 100%;
  block-size: 76px;
}
.thread-viewer-heap-empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding-inline: 6px;
  text-align: center;
}
.thread-viewer-heap-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
  margin-top: 4px;
}
.thread-viewer-heap-used::before, .thread-viewer-heap-committed::before {
  content: '';
  display: inline-block;
  width: 14px;
  margin-inline-end: 5px;
  vertical-align: middle;
}
.thread-viewer-heap-used::before {
  border-top: 2px solid var(--accent);
}
.thread-viewer-heap-committed::before {
  border-top: 2px dashed var(--text-dim);
}
@container thread-viewer-heap (max-width: 42rem) {
  .thread-viewer-heap-chart {
    block-size: 60px;
  }
}
@container thread-viewer (max-height: 22rem) {
  .thread-viewer-heap-chart {
    block-size: 40px;
  }
}
@container thread-viewer (max-height: 18rem) {
  .thread-viewer-heap-summary {
    flex-wrap: nowrap;
    overflow-x: auto;
  }
  .thread-viewer-heap-summary > * {
    flex: none;
  }
  .thread-viewer-heap-chart {
    block-size: 32px;
  }
}
@property --tw-rotate-x {
  syntax: "*";
  inherits: false;
}
@property --tw-rotate-y {
  syntax: "*";
  inherits: false;
}
@property --tw-rotate-z {
  syntax: "*";
  inherits: false;
}
@property --tw-skew-x {
  syntax: "*";
  inherits: false;
}
@property --tw-skew-y {
  syntax: "*";
  inherits: false;
}
@property --tw-border-style {
  syntax: "*";
  inherits: false;
  initial-value: solid;
}
@property --tw-font-weight {
  syntax: "*";
  inherits: false;
}
@property --tw-outline-style {
  syntax: "*";
  inherits: false;
  initial-value: solid;
}
@property --tw-blur {
  syntax: "*";
  inherits: false;
}
@property --tw-brightness {
  syntax: "*";
  inherits: false;
}
@property --tw-contrast {
  syntax: "*";
  inherits: false;
}
@property --tw-grayscale {
  syntax: "*";
  inherits: false;
}
@property --tw-hue-rotate {
  syntax: "*";
  inherits: false;
}
@property --tw-invert {
  syntax: "*";
  inherits: false;
}
@property --tw-opacity {
  syntax: "*";
  inherits: false;
}
@property --tw-saturate {
  syntax: "*";
  inherits: false;
}
@property --tw-sepia {
  syntax: "*";
  inherits: false;
}
@property --tw-drop-shadow {
  syntax: "*";
  inherits: false;
}
@property --tw-drop-shadow-color {
  syntax: "*";
  inherits: false;
}
@property --tw-drop-shadow-alpha {
  syntax: "<percentage>";
  inherits: false;
  initial-value: 100%;
}
@property --tw-drop-shadow-size {
  syntax: "*";
  inherits: false;
}
@layer properties {
  @supports ((-webkit-hyphens: none) and (not (margin-trim: inline))) or ((-moz-orient: inline) and (not (color:rgb(from red r g b)))) {
    *, ::before, ::after, ::backdrop {
      --tw-rotate-x: initial;
      --tw-rotate-y: initial;
      --tw-rotate-z: initial;
      --tw-skew-x: initial;
      --tw-skew-y: initial;
      --tw-border-style: solid;
      --tw-font-weight: initial;
      --tw-outline-style: solid;
      --tw-blur: initial;
      --tw-brightness: initial;
      --tw-contrast: initial;
      --tw-grayscale: initial;
      --tw-hue-rotate: initial;
      --tw-invert: initial;
      --tw-opacity: initial;
      --tw-saturate: initial;
      --tw-sepia: initial;
      --tw-drop-shadow: initial;
      --tw-drop-shadow-color: initial;
      --tw-drop-shadow-alpha: 100%;
      --tw-drop-shadow-size: initial;
    }
  }
}
`;

// web/thread-model.js
var CATEGORIES = [
  "Channel Processing",
  "Channel Management",
  "Executor",
  "Database Pool",
  "HTTP / Servlet",
  "Event System",
  "Plugin",
  "Scheduler",
  "JMX / Management",
  "System / JVM",
  "Other"
];
var ASSOCIATIONS = {
  execution: "Current execution",
  ownership: "Channel ownership",
  management: "Channel management",
  unassigned: "Unassigned",
  unknown: "Not reported"
};
function asBool(value) {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) return asBool(v);
  }
  return false;
}
var num = (value, fallback = 0) => {
  if (value === void 0 || value === null || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
var str = (value) => value === void 0 || value === null || value === "" ? null : String(value);
var id = (value) => str(value)?.toLowerCase() ?? null;
var BYTES_PER_MB = 1e6;
var BYTES_PER_MIB = 1024 ** 2;
var HEAP_HISTORY_MILLIS = 5 * 6e4;
var HEAP_HISTORY_LIMIT = 60;
function nullableCounter(value) {
  if (typeof value !== "number" && !(typeof value === "string" && /^\d+$/.test(value))) return null;
  const counter = Number(value);
  return Number.isSafeInteger(counter) && counter >= 0 ? counter : null;
}
function preserveAllocationCounters(text) {
  if (!text.trimStart().startsWith("{")) return text;
  return text.replace(/([,{]\s*"allocatedBytes"\s*:\s*)([1-9]\d{15,})(?=\s*[,}])/g, '$1"$2"');
}
function allocationCounter(value) {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : null;
  }
  if (typeof value !== "string" || !/^\d{1,19}$/.test(value)) return null;
  const bytes = BigInt(value);
  return bytes <= 9223372036854775807n ? bytes : null;
}
function normalizeThread(t, asList) {
  if (!t || typeof t !== "object") return null;
  const cpuTimeNanos = num(t.cpuTimeNanos, -1);
  const connectorMetadataId = num(t.connectorMetadataId, -1);
  return {
    threadId: num(t.threadId),
    name: String(t.name ?? ""),
    state: String(t.state ?? ""),
    daemon: asBool(t.daemon),
    priority: num(t.priority),
    threadGroup: str(t.threadGroup),
    cpuTimeNanos,
    userTimeNanos: num(t.userTimeNanos, -1),
    cpuMs: cpuTimeNanos >= 0 ? Math.floor(cpuTimeNanos / 1e6) : -1,
    allocatedBytes: allocationCounter(t.allocatedBytes),
    allocatedMBPerSecond: null,
    blockedCount: num(t.blockedCount),
    blockedTimeMs: num(t.blockedTimeMs, -1),
    waitedCount: num(t.waitedCount),
    waitedTimeMs: num(t.waitedTimeMs, -1),
    lockName: str(t.lockName),
    lockOwnerId: num(t.lockOwnerId, -1),
    lockOwnerName: str(t.lockOwnerName),
    stackTrace: asList(t.stackTrace, "string").filter((frame) => typeof frame === "string"),
    category: str(t.category) || "Other",
    channelName: str(t.channelName),
    savedChannelName: str(t.savedChannelName),
    channelId: id(t.channelId),
    connectorName: str(t.connectorName),
    connectorMetadataId: connectorMetadataId >= 0 ? connectorMetadataId : null,
    role: str(t.role),
    // Old servers did not distinguish execution from ownership; do not infer
    // either from the presence of a channel ID on a legacy response.
    associationKind: str(t.associationKind) || "unknown",
    resolutionStatus: str(t.resolutionStatus) || "unknown",
    matchReason: str(t.matchReason),
    deadlocked: asBool(t.deadlocked),
    jstackDump: str(t.jstackDump)
  };
}
function decodeSnapshot(raw, asList) {
  if (!raw || typeof raw !== "object") return null;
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
    threads: asList(raw.threads, "threadInfo").map((t) => normalizeThread(t, asList)).filter((t) => t && t.name),
    channels: asList(raw.channels, "channelInfo").filter((c) => c && c.id).map((c) => ({
      id: id(c.id),
      name: str(c.name) || String(c.id),
      savedName: str(c.savedName),
      deployed: asBool(c.deployed)
    }))
  };
}
function addAllocationRates(snapshot, previous) {
  if (!previous || snapshot.jvmStartTimeMillis === null || snapshot.jvmStartTimeMillis !== previous.jvmStartTimeMillis || snapshot.sampleUptimeMillis === null || previous.sampleUptimeMillis === null) return;
  const elapsedSeconds = (snapshot.sampleUptimeMillis - previous.sampleUptimeMillis) / 1e3;
  if (elapsedSeconds <= 0) return;
  const previousBytes = new Map(previous.threads.map((t) => [t.threadId, t.allocatedBytes]));
  for (const thread of snapshot.threads) {
    const before = previousBytes.get(thread.threadId);
    const after = thread.allocatedBytes;
    if (thread.threadId > 0 && before != null && after !== null && after >= before) {
      thread.allocatedMBPerSecond = Number(after - before) / BYTES_PER_MB / elapsedSeconds;
    }
  }
}
function appendHeapSample(history, snapshot) {
  const { jvmStartTimeMillis, sampleUptimeMillis, heapUsedBytes, heapCommittedBytes } = snapshot;
  if (jvmStartTimeMillis === null || sampleUptimeMillis === null) return [];
  const last = history.at(-1);
  if (last && (last.jvmStartTimeMillis !== jvmStartTimeMillis || last.sampleUptimeMillis > sampleUptimeMillis)) {
    history = [];
  } else if (last?.sampleUptimeMillis === sampleUptimeMillis) {
    history = history.slice(0, -1);
  }
  const samples = [...history, { jvmStartTimeMillis, sampleUptimeMillis, heapUsedBytes, heapCommittedBytes }];
  const cutoff = sampleUptimeMillis - HEAP_HISTORY_MILLIS;
  return samples.filter((point) => point.sampleUptimeMillis >= cutoff).slice(-HEAP_HISTORY_LIMIT);
}
var heapNumber = new Intl.NumberFormat(void 0, { maximumFractionDigits: 1 });
var formatHeapBytes = (bytes) => bytes === null ? "Unavailable" : `${heapNumber.format(bytes / BYTES_PER_MIB)} MiB`;
var formatAllocationRate = (rate) => rate === null ? "\u2014" : rate > 0 && rate < 0.01 ? "<0.01" : rate.toFixed(2);
function channelOptions(snapshot, selectedId = "") {
  const byId = new Map((snapshot?.channels || []).map((c) => [c.id, { ...c }]));
  for (const t of snapshot?.threads || []) {
    if (t.channelId && !byId.has(t.channelId)) {
      byId.set(t.channelId, {
        id: t.channelId,
        name: t.channelName || t.channelId,
        savedName: t.savedChannelName,
        deployed: null
      });
    }
  }
  if (selectedId && !byId.has(selectedId)) {
    byId.set(selectedId, { id: selectedId, name: selectedId, missing: true });
  }
  const channels = [...byId.values()];
  const names = /* @__PURE__ */ new Map();
  for (const c of channels) names.set(c.name, (names.get(c.name) || 0) + 1);
  return channels.map((c) => ({
    ...c,
    label: c.missing ? `${c.id} (not in this snapshot)` : names.get(c.name) > 1 ? `${c.name} [${c.id}]` : c.name,
    title: `${c.name} [${c.id}]${c.savedName && c.savedName !== c.name ? `; saved name: ${c.savedName}` : ""}`
  })).sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
}
function categoryOptions(snapshot, selected = "") {
  return [.../* @__PURE__ */ new Set([...CATEGORIES, ...(snapshot?.threads || []).map((t) => t.category), selected])].filter(Boolean).sort();
}
function associationLabel(kind) {
  return Object.hasOwn(ASSOCIATIONS, kind) ? ASSOCIATIONS[kind] : kind;
}
function filterThreads(snapshot, filters) {
  const { search = "", channel = "", category = "", state = "", association = "" } = filters;
  const query = search.trim().toLowerCase();
  return (snapshot?.threads || []).filter((t) => {
    if (channel && t.channelId !== channel) return false;
    if (category && t.category !== category) return false;
    if (state && t.state !== state) return false;
    if (association && t.associationKind !== association) return false;
    if (!query) return true;
    return [
      t.name,
      t.channelName,
      t.savedChannelName,
      t.channelId,
      t.connectorName,
      t.connectorMetadataId,
      t.role,
      ...t.stackTrace
    ].filter((v) => v !== null && v !== void 0).join(" ").toLowerCase().includes(query);
  });
}
var formatTimeMs = (value) => value >= 0 ? `${value.toFixed(1)} ms` : "Unavailable";
var formatTimeNanos = (value) => formatTimeMs(value < 0 ? -1 : value / 1e6);
function attributionLines(t) {
  const lines = [
    `Association: ${associationLabel(t.associationKind)}`,
    `Resolution: ${t.resolutionStatus === "unknown" ? "Not reported by this server" : t.resolutionStatus}`
  ];
  if (t.matchReason) lines.push(`Match reason: ${t.matchReason}`);
  if (t.channelId) lines.push(`Channel: ${t.channelName || "(name unavailable)"} [${t.channelId}]`);
  if (t.savedChannelName && t.savedChannelName !== t.channelName) {
    lines.push(`Saved channel name: ${t.savedChannelName} (differs from captured channel name)`);
  }
  if (t.connectorName || t.connectorMetadataId !== null) {
    lines.push(`Connector: ${t.connectorName || "(name unavailable)"}${t.connectorMetadataId !== null ? ` [metadata ID=${t.connectorMetadataId}]` : ""}`);
  }
  if (t.role) lines.push(`Role: ${t.role}`);
  return lines;
}
function detailText(t) {
  let s = `Thread: ${t.name} (id=${t.threadId})
`;
  s += `State: ${t.state}  |  Daemon: ${t.daemon}  |  Priority: ${t.priority}  |  Group: ${t.threadGroup ?? ""}
`;
  s += `Lifetime thread CPU: ${formatTimeNanos(t.cpuTimeNanos)}  |  Lifetime thread user time: ${formatTimeNanos(t.userTimeNanos)}
`;
  s += "CPU/user totals belong to this thread, including work for previous channels.\n";
  s += `Blocked: ${t.blockedCount} (${formatTimeMs(t.blockedTimeMs)})  |  Waited: ${t.waitedCount} (${formatTimeMs(t.waitedTimeMs)})
`;
  s += attributionLines(t).join("\n") + "\n";
  if (t.lockName) {
    s += `Waiting on: ${t.lockName}
`;
    if (t.lockOwnerId >= 0) s += `Lock owner: ${t.lockOwnerName} (id=${t.lockOwnerId})
`;
  }
  if (t.deadlocked) s += "*** DEADLOCKED ***\n";
  s += `
--- Stack Trace (${t.stackTrace.length} frames) ---
`;
  for (const frame of t.stackTrace) s += "    at " + frame + "\n";
  return s;
}

// web/plugin.jsx
var React = platform.React;
var api = platform.api;
var { h, modal, toast, downloadFile, fmtDate } = platform.ui;
var EXT = "/extensions/threadviewer";
var POLL_MS = 5e3;
var STYLE_ID = "thread-viewer-style";
var STATES = ["RUNNABLE", "WAITING", "TIMED_WAITING", "BLOCKED", "NEW", "TERMINATED"];
var notInstalled = (e) => e && (e.status === 404 || e.status === 501);
function ensureStyle() {
  if (!document.getElementById(STYLE_ID)) {
    document.head.appendChild(h("style", { id: STYLE_ID }, TV_CSS));
  }
}
var normalizeSnapshot = (raw) => decodeSnapshot(raw, api.asList);
var store = {
  control: { phase: "idle" },
  snapshot: null,
  // last normalized snapshot — retained after Stop
  allocationBaseline: null,
  heapHistory: [],
  heapHistoryGeneration: null,
  heapExpanded: false,
  mountedViews: 0,
  generation: 0,
  error: null,
  // last fetch error message
  notInstalledStatus: null,
  // Filters, sort and selection survive re-mounts too (the tab re-mounts on every
  // dashboard selection change).
  filters: { search: "", channel: "", category: "", state: "", association: "" },
  sort: { key: "cpu", dir: "desc" },
  selectedThreadId: null,
  listeners: /* @__PURE__ */ new Set(),
  timer: null,
  fetching: false,
  synced: false
};
function emit() {
  if (store.selectedThreadId !== null && !visibleThread(store.selectedThreadId)) {
    store.selectedThreadId = null;
  }
  store.listeners.forEach((fn) => fn());
}
var WIDTHS_KEY = "thread-viewer.column-widths";
function loadWidths() {
  try {
    const raw = JSON.parse(localStorage.getItem(WIDTHS_KEY));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, width]) => typeof width === "number" && Number.isFinite(width)).map(([key, width]) => [key, Math.max(50, Math.min(2e3, width))]));
  } catch {
    return {};
  }
}
store.colWidths = loadWidths();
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
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    try {
      localStorage.setItem(WIDTHS_KEY, JSON.stringify(store.colWidths));
    } catch {
    }
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}
function clearPoll() {
  if (store.timer) {
    clearTimeout(store.timer);
    store.timer = null;
  }
}
function armPoll() {
  clearPoll();
  store.timer = setTimeout(fetchSnapshot, POLL_MS);
}
function signedInUserId() {
  const id2 = platform.store?.getState?.("user")?.id;
  return id2 != null && id2 !== "" ? String(id2) : null;
}
function invalidateSampleRequests() {
  clearPoll();
  store.fetching = false;
  store.allocationBaseline = null;
  store.generation++;
}
var isMonitoring = () => store.control.phase === "active";
function setControl(phase, details = {}) {
  store.control = { phase, ...details };
  return store.control;
}
function resetSession() {
  invalidateSampleRequests();
  setControl("idle");
  store.synced = false;
  store.snapshot = null;
  store.heapHistory = [];
  store.heapExpanded = false;
  store.error = null;
  store.notInstalledStatus = null;
  emit();
}
async function fetchSnapshot() {
  clearPoll();
  const control = store.control;
  if (control.phase !== "active" || store.fetching) return;
  if (!(platform.store && platform.store.getState && platform.store.getState("user"))) {
    armPoll();
    return;
  }
  const path = platform.router && platform.router.currentPath && platform.router.currentPath() || "";
  if (!(path === "/dashboard" || path.startsWith("/dashboard?") || path.startsWith("/dashboard/"))) {
    armPoll();
    return;
  }
  store.fetching = true;
  const generation = store.generation;
  const runId = control.runId;
  try {
    const text = await api.get(EXT + "/monitoring/" + encodeURIComponent(runId) + "/threads", null, { raw: true });
    if (store.control !== control) return;
    const capture = api.parseBody(preserveAllocationCounters(text));
    const state = monitoringState(capture?.state);
    if (state.runId !== runId || !state.active) {
      setControl("idle", { notice: state.active ? "superseded" : "ended" });
      store.error = null;
      store.notInstalledStatus = null;
      invalidateSampleRequests();
      emit();
      return;
    }
    const snapshot = normalizeSnapshot(capture.snapshot);
    if (!snapshot) throw new Error("The server returned an empty thread snapshot.");
    addAllocationRates(snapshot, store.allocationBaseline);
    const history = store.heapHistoryGeneration === generation ? store.heapHistory : [];
    store.heapHistory = appendHeapSample(history, snapshot);
    store.heapHistoryGeneration = generation;
    store.allocationBaseline = snapshot;
    store.snapshot = snapshot;
    store.error = null;
    store.notInstalledStatus = null;
  } catch (e) {
    if (store.control === control) {
      store.error = e.message;
      if (notInstalled(e)) {
        store.notInstalledStatus = e.status;
        store.allocationBaseline = null;
      }
    }
  } finally {
    if (store.control === control) {
      store.fetching = false;
      armPoll();
      emit();
    }
  }
}
function monitoringState(raw) {
  if (!raw?.runId || typeof raw.runId !== "string" || ![true, false, "true", "false"].includes(raw.active)) {
    throw new Error("The engine returned an invalid monitoring state.");
  }
  return { runId: raw.runId, active: asBool(raw.active) };
}
var readMonitoringState = () => api.get(EXT + "/monitoring").then(monitoringState);
var changeRun = (runId, command) => api.post(EXT + "/monitoring/" + encodeURIComponent(runId) + "/" + command).then(monitoringState);
var canStart = ({ phase }) => ["idle", "startUnconfirmed", "stopUnconfirmed"].includes(phase);
function followRun(runId) {
  setControl("active", { runId });
  store.error = null;
  store.notInstalledStatus = null;
  fetchSnapshot();
}
function restoreUnresolvedRun(control) {
  const { phase, ...details } = control;
  const reply = control.cancellation?.reply;
  if (reply && reply.runId !== control.runId) {
    setControl("idle", { notice: reply.active ? "superseded" : "ended" });
  } else {
    setControl(phase, details);
  }
}
function canceledStartFor(attempt) {
  const control = store.control;
  if (control.cancellation?.attemptId === attempt.attemptId) return control;
  const { unresolved } = control;
  return unresolved?.cancellation?.attemptId === attempt.attemptId ? unresolved : null;
}
function confirmCanceledStart(attempt, state) {
  const control = canceledStartFor(attempt);
  if (!control || state.runId === control.runId && !state.active) return;
  control.cancellation.reply = state;
  if (store.control !== control) return;
  if (state.runId !== control.runId) {
    setControl("idle", { notice: state.active ? "superseded" : "ended" });
  }
  emit();
}
async function startMonitoring(from) {
  if (store.control !== from || !canStart(from)) return;
  const unresolved = from.phase !== "idle" ? from : null;
  invalidateSampleRequests();
  const attemptId = Symbol();
  let attempt = setControl("starting", { attemptId, unresolved });
  emit();
  try {
    let state = await readMonitoringState();
    if (store.control !== attempt) return;
    if (from.phase === "stopUnconfirmed" && state.runId === from.runId) {
      restoreUnresolvedRun(from);
    } else if (from.phase === "startUnconfirmed" && state.runId !== from.runId) {
      setControl("idle", { notice: state.active ? "superseded" : "ended" });
    } else if (state.active) {
      followRun(state.runId);
    } else {
      const runId = state.runId;
      attempt = setControl("starting", { attemptId, runId });
      emit();
      try {
        state = await changeRun(runId, "activate");
      } catch {
        if (store.control !== attempt && !canceledStartFor(attempt)) return;
        state = await readMonitoringState();
      }
      if (store.control !== attempt) {
        confirmCanceledStart(attempt, state);
        return;
      }
      if (state.runId !== runId) {
        setControl("idle", { notice: state.active ? "superseded" : "ended" });
      } else if (state.active) {
        followRun(runId);
      } else {
        setControl("startUnconfirmed", { runId });
      }
    }
  } catch (e) {
    if (store.control !== attempt) return;
    if (attempt.runId) {
      setControl("startUnconfirmed", { runId: attempt.runId });
    } else if (unresolved) {
      restoreUnresolvedRun(unresolved);
    } else {
      setControl("idle");
      if (notInstalled(e)) store.notInstalledStatus = e.status;
      else toast("Failed to activate thread monitoring: " + e.message, "error");
    }
  }
  emit();
}
function cancelStart(pressed) {
  const attempt = store.control;
  if (attempt.phase !== "starting" || attempt.attemptId !== pressed.attemptId) return;
  if (attempt.runId) {
    setControl("startUnconfirmed", {
      runId: attempt.runId,
      cancellation: { attemptId: attempt.attemptId, reply: null }
    });
  } else if (attempt.unresolved) restoreUnresolvedRun(attempt.unresolved);
  else setControl("idle");
  emit();
}
async function stopMonitoring(from) {
  if (store.control !== from || !["active", "startUnconfirmed", "stopUnconfirmed"].includes(from.phase)) return;
  const { runId } = from;
  invalidateSampleRequests();
  const attempt = setControl("stopping", { runId });
  emit();
  try {
    const state = await changeRun(runId, "deactivate");
    if (store.control !== attempt) return;
    if (state.runId === runId) setControl("stopUnconfirmed", { runId });
    else setControl("idle", { notice: state.active ? "superseded" : null });
  } catch {
    if (store.control !== attempt) return;
    setControl("stopUnconfirmed", { runId });
  }
  emit();
}
async function syncWithServer() {
  if (store.synced || store.control.phase !== "idle") return;
  store.synced = true;
  const control = store.control;
  try {
    const state = await readMonitoringState();
    if (state.active && store.control === control) {
      followRun(state.runId);
      emit();
    }
  } catch (e) {
    if (store.control === control && notInstalled(e)) {
      store.notInstalledStatus = e.status;
      emit();
    }
  }
}
function filteredThreads() {
  const snap = store.snapshot;
  if (!snap) return [];
  let rows = filterThreads(snap, store.filters);
  const { key, dir } = store.sort;
  const col = COLUMNS.find((c) => c.key === key) || COLUMNS[2];
  const sign = dir === "desc" ? -1 : 1;
  rows = rows.slice().sort((a, b) => {
    const va = col.get(a);
    const vb = col.get(b);
    if (va === null) return vb === null ? 0 : 1;
    if (vb === null) return -1;
    const cmp = col.num ? Number(va) - Number(vb) : String(va ?? "").localeCompare(String(vb ?? ""));
    return sign * cmp;
  });
  return rows;
}
function visibleThread(threadId) {
  if (threadId === null || store.notInstalledStatus !== null) return null;
  const thread = store.snapshot?.threads.find((t) => t.threadId === threadId);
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
  const thread = selectThread(threadId);
  if (thread) showDetail(thread);
}
function stateColor(state) {
  switch (state) {
    case "RUNNABLE":
      return "var(--ok)";
    case "BLOCKED":
      return "var(--err)";
    case "TIMED_WAITING":
      return "var(--warn)";
    default:
      return null;
  }
}
async function copyText(text) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
    await navigator.clipboard.writeText(text);
    toast("Copied to clipboard");
  } catch (e) {
    toast("Could not copy to clipboard: " + e.message, "warn");
  }
}
function showDetail(initialThread) {
  let thread = initialThread;
  let present = true;
  let capturedAt = store.snapshot?.timestamp;
  let previousSnapshot, previousMonitoring, previousError;
  const body = h("div", { class: "flex flex-col gap-2 min-w-0" });
  const infoRow = (label, value) => [h("dt", label), h("dd", value)];
  const render = () => {
    if (previousSnapshot === store.snapshot && previousMonitoring === isMonitoring() && previousError === store.error) return;
    previousSnapshot = store.snapshot;
    previousMonitoring = isMonitoring();
    previousError = store.error;
    const latest = store.snapshot?.threads.find((t2) => t2.threadId === initialThread.threadId);
    present = !!latest;
    if (latest) {
      thread = latest;
      capturedAt = store.snapshot.timestamp;
    }
    const t = thread;
    const color = stateColor(t.state);
    const status = h(
      "div",
      { class: "text-text-faint", role: "status" },
      `${store.error && isMonitoring() ? "Snapshot unavailable; retained sample: " + store.error : present ? isMonitoring() ? "Following this thread" : "Monitoring stopped; retained sample" : "Thread no longer present; showing its last captured sample"}. ` + (capturedAt ? `Captured ${fmtDate(capturedAt)}.` : "")
    );
    const info = [
      infoRow("Name", t.name),
      infoRow("State", h(
        "span",
        { class: "font-[650]", style: color ? { color } : null },
        t.state + (t.deadlocked ? "  \u2014 DEADLOCKED" : "")
      )),
      infoRow("Daemon", `${t.daemon}  |  Priority: ${t.priority}  |  Group: ${t.threadGroup ?? ""}`),
      infoRow("Lifetime CPU", `${formatTimeNanos(t.cpuTimeNanos)}  |  Lifetime user time: ${formatTimeNanos(t.userTimeNanos)}`),
      infoRow("Contention", `Blocked: ${t.blockedCount} (${formatTimeMs(t.blockedTimeMs)})  |  Waited: ${t.waitedCount} (${formatTimeMs(t.waitedTimeMs)})`)
    ];
    for (const line of attributionLines(t)) {
      const split = line.indexOf(": ");
      info.push(infoRow(line.slice(0, split), line.slice(split + 2)));
    }
    if (t.lockName) {
      info.push(infoRow("Waiting on", t.lockName));
      if (t.lockOwnerId >= 0) info.push(infoRow("Lock owner", `${t.lockOwnerName} (id=${t.lockOwnerId})`));
    }
    body.replaceChildren(
      status,
      h("dl.kv", { class: "m-0" }, ...info),
      h(
        "div",
        { class: "text-text-faint" },
        "CPU/user totals belong to this thread, including work for previous channels."
      ),
      h("div", { class: "font-semibold mt-1" }, `Stack Trace (${t.stackTrace.length} frames)`),
      h(
        "pre",
        { class: "m-0 whitespace-pre-wrap [word-break:break-word] overflow-x-hidden overflow-y-auto bg-bg0 text-text border border-[var(--bg3)] p-2 rounded-[4px] text-[12px] max-h-[55vh]" },
        t.stackTrace.length ? t.stackTrace.map((f) => "    at " + f).join("\n") : "(no frames)"
      )
    );
  };
  render();
  const dialog = modal({
    title: `Thread details (id=${initialThread.threadId})`,
    size: "wide",
    body,
    onClose: () => store.listeners.delete(render),
    buttons: [
      { label: "Copy", onClick: async () => {
        const sample = capturedAt ? `Captured: ${new Date(capturedAt).toISOString()}
` : "";
        await copyText(sample + (present ? "" : "Thread no longer present; last captured sample.\n") + detailText(thread));
        return false;
      } },
      { label: "Close", primary: true }
    ]
  });
  if (dialog) store.listeners.add(render);
}
var p2 = (x, n = 2) => String(x).padStart(n, "0");
function fmtStamp(millis, sep) {
  const d = new Date(millis);
  return sep === "file" ? `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}` : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}
function buildThreadDump(snapshot) {
  let out = fmtStamp(snapshot.timestamp) + "\n";
  out += "JVM thread snapshot\n\n";
  for (const t of snapshot.threads) {
    if (t.jstackDump) {
      out += t.jstackDump;
    } else {
      out += `"${t.name}" #${t.threadId} ${t.daemon ? "daemon " : ""}prio=${t.priority}
`;
      out += `   java.lang.Thread.State: ${t.state}
`;
      for (const frame of t.stackTrace) out += `	at ${frame}
`;
    }
    out += "\n";
  }
  let hasDeadlock = false;
  for (const t of snapshot.threads) {
    if (t.deadlocked) {
      if (!hasDeadlock) {
        out += "Found one Java-level deadlock:\n";
        out += "=============================\n";
        hasDeadlock = true;
      }
      out += `"${t.name}":
`;
      if (t.lockName) out += `  waiting to lock ${t.lockName}
`;
      if (t.lockOwnerId >= 0) out += `  which is held by "${t.lockOwnerName}"
`;
    }
  }
  if (!hasDeadlock) out += "Found 0 deadlocks.\n";
  out += "\n";
  return out;
}
function exportThreadDump() {
  const snapshot = store.snapshot;
  if (!snapshot || !snapshot.threads.length) {
    toast("No thread data to export.", "warn");
    return;
  }
  downloadFile(
    "thread-dump-" + fmtStamp(snapshot.timestamp, "file") + ".txt",
    buildThreadDump(snapshot),
    "text/plain"
  );
}
function describeHeapSeries(history, field, label) {
  const values = history.map((sample) => sample[field]).filter((value) => value != null);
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
  const scaleMax = Math.max(
    maxBytes ?? 0,
    ...history.flatMap((point) => [point.heapUsedBytes ?? 0, point.heapCommittedBytes ?? 0])
  );
  React.useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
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
        ["heapCommittedBytes", "--text-dim", [5, 4]],
        ["heapUsedBytes", "--accent", []]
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
    window.addEventListener("resize", draw);
    const unsubscribeTheme = platform.store?.subscribe?.("theme", draw);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", draw);
      unsubscribeTheme?.();
    };
  }, [history, start, elapsed, scaleMax]);
  const seconds = Math.round(elapsed / 1e3);
  const duration = seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : `${seconds || "<1"} s`;
  const sampleLabel = sampleCount === 1 ? "1 sample" : `${sampleCount} samples over ${duration}`;
  const chartDescription = sampleCount ? [
    `Heap used and committed, ${sampleLabel}.`,
    describeHeapSeries(history, "heapUsedBytes", "Used"),
    describeHeapSeries(history, "heapCommittedBytes", "Committed")
  ].join(" ") : void 0;
  return /* @__PURE__ */ React.createElement("div", { className: "thread-viewer-heap-history" }, /* @__PURE__ */ React.createElement("div", { className: "thread-viewer-heap-plot" }, /* @__PURE__ */ React.createElement("div", { className: "thread-viewer-heap-scale", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("span", null, sampleCount || maxBytes !== null ? formatHeapBytes(scaleMax) : "\u2014"), /* @__PURE__ */ React.createElement("span", null, "0 MiB")), /* @__PURE__ */ React.createElement("div", { className: "thread-viewer-heap-series" }, /* @__PURE__ */ React.createElement(
    "canvas",
    {
      ref: canvasRef,
      role: sampleCount ? "img" : void 0,
      "aria-hidden": sampleCount ? void 0 : true,
      "aria-label": chartDescription,
      className: "thread-viewer-heap-chart"
    }
  ), !sampleCount && /* @__PURE__ */ React.createElement("span", { className: "thread-viewer-heap-empty" }, emptyText))), /* @__PURE__ */ React.createElement("div", { className: "thread-viewer-heap-legend" }, /* @__PURE__ */ React.createElement("span", { className: "thread-viewer-heap-used" }, "Used"), /* @__PURE__ */ React.createElement("span", { className: "thread-viewer-heap-committed" }, "Committed"), sampleCount > 0 && /* @__PURE__ */ React.createElement("span", null, sampleCount === 1 ? sampleLabel : `${sampleCount} samples \xB7 ${duration}`)));
}
function toggleHeapChart() {
  store.heapExpanded = !store.heapExpanded;
  emit();
}
function HeapMemory({ snapshot, history, retained, expanded }) {
  const { heapUsedBytes = null, heapCommittedBytes = null, heapMaxBytes = null } = snapshot ?? {};
  const hasHeap = heapUsedBytes !== null || heapCommittedBytes !== null || heapMaxBytes !== null;
  const sampleCount = history.filter((point) => point.heapUsedBytes !== null || point.heapCommittedBytes !== null).length;
  const emptyText = snapshot && !hasHeap ? "Heap data unavailable." : "Waiting for a timed heap sample.";
  return /* @__PURE__ */ React.createElement("section", { className: "thread-viewer-heap", "aria-label": "JVM heap" }, /* @__PURE__ */ React.createElement("div", { className: "thread-viewer-heap-summary" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "thread-viewer-heap-toggle",
      "aria-expanded": !!expanded,
      title: expanded ? "Hide the heap chart" : "Show the heap chart",
      onClick: toggleHeapChart
    },
    /* @__PURE__ */ React.createElement("span", { "aria-hidden": "true" }, expanded ? "\u25BE" : "\u25B8"),
    /* @__PURE__ */ React.createElement("strong", null, "JVM heap")
  ), hasHeap && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", null, heapUsedBytes === null ? "Used unavailable" : `${formatHeapBytes(heapUsedBytes)} used`, " / ", heapMaxBytes === null ? "max unavailable" : `${formatHeapBytes(heapMaxBytes)} max`), /* @__PURE__ */ React.createElement("span", null, heapCommittedBytes === null ? "Committed unavailable" : `${formatHeapBytes(heapCommittedBytes)} committed`)), snapshot && !hasHeap && /* @__PURE__ */ React.createElement("span", null, "Unavailable"), retained && snapshot && (hasHeap || sampleCount > 0) && /* @__PURE__ */ React.createElement("span", null, "Last capture")), expanded && /* @__PURE__ */ React.createElement(HeapTrend, { history, maxBytes: heapMaxBytes, sampleCount, emptyText }));
}
function displayedAllocationRate(thread) {
  return isMonitoring() && store.snapshot !== store.allocationBaseline ? null : thread.allocatedMBPerSecond;
}
var COLUMNS = [
  { key: "name", label: "Thread Name", get: (t) => t.name, width: 320 },
  { key: "state", label: "State", get: (t) => t.state, width: 110 },
  {
    key: "cpu",
    label: "Lifetime CPU (ms)",
    get: (t) => t.cpuMs,
    num: true,
    width: 140,
    title: "Lifetime thread CPU, including work for previous channels; an em dash means unavailable"
  },
  {
    key: "allocation",
    label: "Allocation rate (MB/s)",
    get: displayedAllocationRate,
    num: true,
    width: 148,
    title: "Average thread allocations since the previous capture, including objects that were later collected. An em dash means unavailable."
  },
  { key: "category", label: "Category", get: (t) => t.category, width: 140 },
  { key: "blocked", label: "Blocked", get: (t) => t.blockedCount, num: true, width: 70 },
  { key: "waited", label: "Waited", get: (t) => t.waitedCount, num: true, width: 70 },
  { key: "channel", label: "Channel", get: (t) => t.channelName || "", width: 160 },
  { key: "association", label: "Association", get: (t) => associationLabel(t.associationKind), width: 150 },
  { key: "role", label: "Role", get: (t) => t.role || "", width: 160 },
  { key: "connector", label: "Connector", get: (t) => t.connectorName || "", width: 150 }
];
function ThreadRow({ t }) {
  const color = stateColor(t.state);
  return /* @__PURE__ */ React.createElement(
    "tr",
    {
      className: "cursor-pointer" + (store.selectedThreadId === t.threadId ? " selected" : ""),
      title: "Click or press Space to select; double-click or press Enter for details and the stack trace",
      tabIndex: 0,
      "aria-label": `Thread ${t.name}, ${t.state}`,
      "aria-selected": store.selectedThreadId === t.threadId,
      onClick: () => selectThread(t.threadId),
      onKeyDown: (e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (e.key === " ") selectThread(t.threadId);
          else if (!e.repeat) openThread(t.threadId);
        }
      },
      onDoubleClick: () => openThread(t.threadId)
    },
    /* @__PURE__ */ React.createElement("td", { className: "truncate mono", title: t.name }, t.name),
    /* @__PURE__ */ React.createElement("td", { title: t.state, className: "font-[650]", style: color ? { color } : null }, t.state, t.deadlocked ? " \u26A0" : ""),
    /* @__PURE__ */ React.createElement("td", { className: "num" }, t.cpuMs >= 0 ? t.cpuMs : "\u2014"),
    /* @__PURE__ */ React.createElement("td", { className: "num" }, formatAllocationRate(displayedAllocationRate(t))),
    /* @__PURE__ */ React.createElement("td", null, t.category),
    /* @__PURE__ */ React.createElement("td", { className: "num" }, t.blockedCount),
    /* @__PURE__ */ React.createElement("td", { className: "num" }, t.waitedCount),
    /* @__PURE__ */ React.createElement("td", { className: "truncate", title: `${t.channelName || ""} [${t.channelId || "unassigned"}]${t.savedChannelName && t.savedChannelName !== t.channelName ? `; saved name: ${t.savedChannelName}` : ""}` }, t.channelName || t.channelId || ""),
    /* @__PURE__ */ React.createElement("td", { className: "truncate", title: `${associationLabel(t.associationKind)}; ${t.resolutionStatus}${t.matchReason ? ": " + t.matchReason : ""}` }, associationLabel(t.associationKind)),
    /* @__PURE__ */ React.createElement("td", { className: "truncate", title: t.role || "" }, t.role || ""),
    /* @__PURE__ */ React.createElement("td", { className: "truncate", title: t.connectorName || "" }, t.connectorName || "")
  );
}
function controlButtonProps(control, action, presses) {
  const intent = { control, action };
  const dispatch = (press) => {
    if (press && (press.action === cancelStart || press.control === store.control)) {
      return press.action(press.control);
    }
  };
  return {
    onPointerDown(e) {
      if (e.button === 0 && e.isPrimary !== false) {
        presses.current.pointer = { intent, element: e.currentTarget, id: e.pointerId };
      }
    },
    onPointerCancel(e) {
      if (presses.current.pointer?.id === e.pointerId) delete presses.current.pointer;
    },
    onKeyDown(e) {
      if (e.key === " ") {
        e.preventDefault();
        if (!e.repeat) presses.current.space = { intent, element: e.currentTarget };
      } else if (e.key === "Enter" && e.repeat) {
        e.preventDefault();
      }
    },
    onKeyUp(e) {
      if (e.key !== " ") return;
      e.preventDefault();
      const press = presses.current.space;
      delete presses.current.space;
      if (press && press.element === e.currentTarget) return dispatch(press.intent);
    },
    onBlur() {
      delete presses.current.space;
    },
    onClick(e) {
      if (e.detail === 0) return dispatch(intent);
      const press = presses.current.pointer;
      const id2 = e.pointerId ?? e.nativeEvent?.pointerId;
      if (!press || press.element !== e.currentTarget || id2 != null && id2 !== press.id) return;
      delete presses.current.pointer;
      return dispatch(press.intent);
    }
  };
}
function ThreadViewerTab() {
  ensureStyle();
  const [, force] = React.useReducer((x) => x + 1, 0);
  React.useEffect(() => {
    store.listeners.add(force);
    store.mountedViews++;
    syncWithServer();
    return () => {
      store.listeners.delete(force);
      store.mountedViews--;
    };
  }, []);
  const { control, snapshot, error, notInstalledStatus, filters, sort, heapHistory } = store;
  const { phase, notice } = control;
  const monitoring = phase === "active";
  const starting = phase === "starting";
  const stopping = phase === "stopping";
  const unresolvedRun = phase === "startUnconfirmed" || phase === "stopUnconfirmed";
  const pressedActions = React.useRef({});
  const mainAction = monitoring ? stopMonitoring : starting ? cancelStart : startMonitoring;
  const mainLabel = monitoring ? "Stop Monitoring" : starting ? "Cancel Start" : "Start Monitoring";
  const setFilter = (key, value) => {
    store.filters = { ...store.filters, [key]: value };
    emit();
  };
  const clearFilters = () => {
    store.filters = { search: "", channel: "", category: "", state: "", association: "" };
    emit();
  };
  const setSort = (key) => {
    const col = COLUMNS.find((c) => c.key === key);
    store.sort = sort.key === key ? { key, dir: sort.dir === "desc" ? "asc" : "desc" } : { key, dir: col && col.num ? "desc" : "asc" };
    emit();
  };
  const rows = filteredThreads();
  const channels = channelOptions(snapshot, filters.channel);
  const categories = categoryOptions(snapshot, filters.category);
  const associations = [.../* @__PURE__ */ new Set([
    "execution",
    "ownership",
    "management",
    "unassigned",
    ...(snapshot?.threads || []).map((t) => t.associationKind),
    filters.association
  ])].filter(Boolean);
  let status;
  if (starting) {
    status = "Starting monitoring\u2026";
  } else if (stopping) {
    status = "Stopping monitoring on the engine\u2026";
  } else if (control.cancellation) {
    status = control.cancellation.reply?.active ? "Start canceled here. This run is active on the engine." : "Start canceled here. The engine may still start this run.";
  } else if (unresolvedRun || notice) {
    status = {
      startUnconfirmed: "The engine has not confirmed the start. Start again or stop this run.",
      stopUnconfirmed: "The engine has not confirmed the stop. Retry stop or wait for this run to end.",
      superseded: "Local polling stopped. A newer monitoring run is active on the engine.",
      ended: "This monitoring run has ended."
    }[notice ?? phase];
  } else if (monitoring) {
    status = snapshot ? `Threads: ${snapshot.totalThreadCount}  |  Daemon: ${snapshot.daemonThreadCount}  |  Peak: ${snapshot.peakThreadCount}` : "Starting\u2026";
    if (error) status = "Error: " + error;
  } else {
    status = snapshot ? `Monitoring stopped. (Last snapshot: ${snapshot.totalThreadCount} threads)` : "Monitoring stopped.";
  }
  let emptyText = null;
  if (notInstalledStatus !== null) {
    emptyText = `Thread Viewer is unavailable on this engine (HTTP ${notInstalledStatus}). Check that matching Thread Viewer components are installed and reconnect.`;
  } else if (!snapshot) {
    emptyText = monitoring ? error ? `Thread snapshot unavailable: ${error}` : "Waiting for the first thread snapshot\u2026" : starting ? "Waiting for the engine\u2026" : "Click Start Monitoring to begin capturing thread snapshots.";
  } else if (!rows.length) {
    emptyText = "No threads match the current filters.";
  }
  return /* @__PURE__ */ React.createElement("div", { className: "thread-viewer-panel flex flex-col h-full min-h-0" }, /* @__PURE__ */ React.createElement("div", { className: "taskbar thread-viewer-toolbar" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "btn btn-sm " + (monitoring || starting ? "" : "btn-primary"),
      "aria-disabled": stopping || void 0,
      ...controlButtonProps(control, mainAction, pressedActions)
    },
    mainLabel
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "btn btn-sm",
      disabled: !monitoring,
      title: "Fetch a snapshot now",
      onClick: fetchSnapshot
    },
    "Refresh Now"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "btn btn-sm",
      disabled: !snapshot || !snapshot.threads.length,
      title: "Export a jstack-compatible thread dump",
      onClick: exportThreadDump
    },
    "Export Thread Dump"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "btn btn-sm",
      disabled: !!emptyText || !rows.some((t) => t.threadId === store.selectedThreadId),
      title: "Open the selected thread's details and stack trace",
      onClick: () => openThread(store.selectedThreadId)
    },
    "Details"
  ), /* @__PURE__ */ React.createElement("span", { className: "sep" }), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Search threads / stacks\u2026",
      "aria-label": "Search thread, channel, connector, role or stack trace",
      className: "thread-viewer-search",
      value: filters.search,
      onChange: (e) => setFilter("search", e.target.value)
    }
  ), /* @__PURE__ */ React.createElement(
    "select",
    {
      value: filters.channel,
      title: "Filter by stable channel ID",
      "aria-label": "Filter by channel",
      onChange: (e) => setFilter("channel", e.target.value)
    },
    /* @__PURE__ */ React.createElement("option", { value: "" }, "All Channels"),
    channels.map((c) => /* @__PURE__ */ React.createElement("option", { key: c.id, value: c.id, title: c.title }, c.label))
  ), /* @__PURE__ */ React.createElement(
    "select",
    {
      value: filters.category,
      title: "Filter by thread category",
      "aria-label": "Filter by thread category",
      onChange: (e) => setFilter("category", e.target.value)
    },
    /* @__PURE__ */ React.createElement("option", { value: "" }, "All Categories"),
    categories.map((c) => /* @__PURE__ */ React.createElement("option", { key: c, value: c }, c))
  ), /* @__PURE__ */ React.createElement(
    "select",
    {
      value: filters.state,
      title: "Filter by thread state",
      "aria-label": "Filter by thread state",
      onChange: (e) => setFilter("state", e.target.value)
    },
    /* @__PURE__ */ React.createElement("option", { value: "" }, "All States"),
    STATES.map((s) => /* @__PURE__ */ React.createElement("option", { key: s, value: s }, s))
  ), /* @__PURE__ */ React.createElement(
    "select",
    {
      value: filters.association,
      title: "Current execution, persistent channel ownership, or channel management",
      "aria-label": "Filter by channel association",
      onChange: (e) => setFilter("association", e.target.value)
    },
    /* @__PURE__ */ React.createElement("option", { value: "" }, "All Associations"),
    associations.map((kind) => /* @__PURE__ */ React.createElement("option", { key: kind, value: kind }, associationLabel(kind)))
  ), /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn-sm", onClick: clearFilters }, "Clear Filters")), /* @__PURE__ */ React.createElement("div", { className: "thread-viewer-diagnostics" }, snapshot && snapshot.deadlockDetected && /* @__PURE__ */ React.createElement("span", { role: "alert", className: "text-err font-bold" }, "DEADLOCK DETECTED"), /* @__PURE__ */ React.createElement("span", { role: "status", className: "thread-viewer-status " + (error && monitoring || unresolvedRun ? "text-err" : "text-text-faint") }, status), unresolvedRun && /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn-sm", ...controlButtonProps(control, stopMonitoring, pressedActions) }, phase === "startUnconfirmed" ? "Stop this run" : "Retry stop")), /* @__PURE__ */ React.createElement(
    HeapMemory,
    {
      snapshot,
      history: heapHistory,
      expanded: store.heapExpanded,
      retained: !monitoring || !store.allocationBaseline || !!error
    }
  ), /* @__PURE__ */ React.createElement("div", { className: "thread-viewer-table-viewport flex-1 min-h-0 overflow-auto" }, /* @__PURE__ */ React.createElement(
    "table",
    {
      className: "dt dt-resizable thread-viewer w-full table-fixed",
      style: { minWidth: COLUMNS.reduce((sum, col) => sum + (store.colWidths[col.key] ?? col.width ?? 140), 0) + "px" }
    },
    /* @__PURE__ */ React.createElement("colgroup", null, COLUMNS.map((col, i) => /* @__PURE__ */ React.createElement(
      "col",
      {
        key: col.key,
        style: i < COLUMNS.length - 1 ? { width: (store.colWidths[col.key] ?? col.width ?? 140) + "px" } : null
      }
    ))),
    /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, COLUMNS.map((col, i) => /* @__PURE__ */ React.createElement(
      "th",
      {
        key: col.key,
        scope: "col",
        className: "sortable",
        title: col.title || "Sort by " + col.label,
        "aria-sort": sort.key === col.key ? sort.dir === "desc" ? "descending" : "ascending" : void 0
      },
      /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          className: "thread-viewer-sort",
          onClick: () => setSort(col.key),
          "aria-label": "Sort by " + col.label
        },
        col.label,
        sort.key === col.key ? /* @__PURE__ */ React.createElement("span", { className: "sort-arrow", "aria-hidden": "true" }, sort.dir === "desc" ? "\u25BC" : "\u25B2") : null
      ),
      i < COLUMNS.length - 1 ? /* @__PURE__ */ React.createElement(
        "div",
        {
          className: "col-resize",
          title: "",
          onPointerDown: (e) => startResize(e, col.key),
          onClick: (e) => e.stopPropagation()
        }
      ) : null
    )))),
    /* @__PURE__ */ React.createElement("tbody", null, emptyText ? /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", { colSpan: COLUMNS.length, className: "text-text-faint p-3" }, emptyText)) : rows.map((t) => /* @__PURE__ */ React.createElement(ThreadRow, { key: t.threadId, t })))
  )));
}
function register(platform2) {
  let userId = signedInUserId();
  platform2.store?.subscribe?.("user", () => {
    const nextUserId = signedInUserId();
    if (nextUserId !== userId) {
      userId = nextUserId;
      resetSession();
      if (userId && store.mountedViews) syncWithServer();
    }
  });
  platform2.registerDashboardTab({
    id: "thread-viewer",
    label: "Thread Viewer",
    order: 40,
    // Declared in ThreadViewerServerPlugin's ExtensionPermission taskNames →
    // "View Thread Viewer". RBAC hides the tab for roles without it; with no
    // RBAC plugin the tab is always visible.
    task: "doShowThreadViewer",
    component: ThreadViewerTab
  });
}
export {
  register
};
