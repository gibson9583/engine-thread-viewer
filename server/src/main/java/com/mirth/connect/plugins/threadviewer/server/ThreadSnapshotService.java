package com.mirth.connect.plugins.threadviewer.server;

import java.lang.management.LockInfo;
import java.lang.management.ManagementFactory;
import java.lang.management.MemoryUsage;
import java.lang.management.MonitorInfo;
import java.lang.management.RuntimeMXBean;
import java.lang.management.ThreadMXBean;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import com.mirth.connect.server.controllers.ChannelController;
import com.mirth.connect.server.controllers.ControllerFactory;
import com.mirth.connect.plugins.threadviewer.shared.MonitoringSnapshot;
import com.mirth.connect.plugins.threadviewer.shared.MonitoringState;
import com.mirth.connect.plugins.threadviewer.shared.ThreadChannelResolver;
import com.mirth.connect.plugins.threadviewer.shared.ThreadInfo;
import com.mirth.connect.plugins.threadviewer.shared.ThreadSnapshot;

/**
 * Collects JVM thread snapshots enriched with Mirth channel metadata.
 * All methods are called on-demand from the servlet — no background activity.
 */
public class ThreadSnapshotService {

    private static final Logger logger = LogManager.getLogger(ThreadSnapshotService.class);
    private static final int MAX_STACK_DEPTH = 50;
    private static final int DEFAULT_PRIORITY = 5;
    private static final String AQS_CLASS = "AbstractQueuedSynchronizer";

    private volatile MonitoringState monitoring = new MonitoringState(UUID.randomUUID().toString(), false);

    public synchronized boolean activate() {
        ThreadMXBean bean = ManagementFactory.getThreadMXBean();

        if (bean.isThreadCpuTimeSupported() && !bean.isThreadCpuTimeEnabled()) {
            bean.setThreadCpuTimeEnabled(true);
        }
        if (bean.isThreadContentionMonitoringSupported()
                && !bean.isThreadContentionMonitoringEnabled()) {
            bean.setThreadContentionMonitoringEnabled(true);
        }

        monitoring = new MonitoringState(monitoring.getRunId(), true);
        return true;
    }

    public synchronized void deactivate() {
        ThreadMXBean bean = ManagementFactory.getThreadMXBean();
        if (bean.isThreadContentionMonitoringSupported()
                && bean.isThreadContentionMonitoringEnabled()) {
            bean.setThreadContentionMonitoringEnabled(false);
        }
        // Retire even an inactive run so a delayed Start cannot undo its Stop.
        monitoring = new MonitoringState(UUID.randomUUID().toString(), false);
    }

    public boolean isActive() {
        return monitoring.isActive();
    }

    public MonitoringState getMonitoringState() {
        return monitoring;
    }

    public synchronized MonitoringState setMonitoring(String expectedRun, boolean enable) {
        if (monitoring.getRunId().equals(expectedRun)) {
            if (enable) {
                activate();
            } else {
                deactivate();
            }
        }
        return monitoring;
    }

    /** Released clients reject unknown XML fields. Leave the optional memory fields unset. */
    public ThreadSnapshot capture() {
        return isActive() ? collectSnapshot(false) : null;
    }

    public MonitoringSnapshot captureRun(String runId) {
        MonitoringState state = monitoring;
        if (!state.isActiveRun(runId)) return new MonitoringSnapshot(state, null);

        ThreadSnapshot snapshot = collectSnapshot(true);
        // A Stop can complete during a slow thread dump. Retired run IDs are never reused.
        state = monitoring;
        return new MonitoringSnapshot(state, state.isActiveRun(runId) ? snapshot : null);
    }

    ThreadSnapshot collectSnapshot(boolean includeMemory) {
        ThreadMXBean bean = ManagementFactory.getThreadMXBean();
        java.lang.management.ThreadInfo[] jmxThreads =
                bean.dumpAllThreads(true, true, MAX_STACK_DEPTH);
        ThreadSnapshot snap = new ThreadSnapshot();
        long[] allocatedBytes = null;
        if (includeMemory) {
            long[] threadIds = Arrays.stream(jmxThreads).mapToLong(java.lang.management.ThreadInfo::getThreadId).toArray();
            allocatedBytes = readThreadAllocatedBytes(bean, threadIds);
            captureMemorySample(snap);
        }

        // Deadlock detection
        long[] deadlockedIds = bean.findDeadlockedThreads();
        Set<Long> deadlockSet = new HashSet<>();
        if (deadlockedIds != null) {
            for (long id : deadlockedIds) {
                deadlockSet.add(id);
            }
        }

        // Build thread ID -> Thread lookup in a single call.
        Map<Long, Thread> threadLookup = new HashMap<>();
        for (Thread t : Thread.getAllStackTraces().keySet()) {
            threadLookup.put(t.getId(), t);
        }

        // Each capture gets one immutable deployed/saved identity snapshot.
        ChannelMetadataSnapshot channelMetadata = buildChannelMetadata();
        ThreadChannelResolver resolver = channelMetadata.resolver();

        // Build the thread list
        List<ThreadInfo> threads = new ArrayList<>(jmxThreads.length);
        Map<String, Integer> stateCounts = new TreeMap<>();
        Map<String, Integer> categoryCounts = new TreeMap<>();

        for (int i = 0; i < jmxThreads.length; i++) {
            ThreadInfo ti = convert(jmxThreads[i], bean, deadlockSet, threadLookup, resolver);
            if (allocatedBytes != null && allocatedBytes[i] >= 0) {
                ti.setAllocatedBytes(allocatedBytes[i]);
            }
            threads.add(ti);
            stateCounts.merge(ti.getState(), 1, Integer::sum);
            categoryCounts.merge(ti.getCategory(), 1, Integer::sum);
        }

        snap.setTimestamp(System.currentTimeMillis());
        snap.setTotalThreadCount(bean.getThreadCount());
        snap.setDaemonThreadCount(bean.getDaemonThreadCount());
        snap.setPeakThreadCount(bean.getPeakThreadCount());
        snap.setTotalStartedThreadCount(bean.getTotalStartedThreadCount());
        snap.setDeadlockDetected(!deadlockSet.isEmpty());
        snap.setThreads(threads);
        snap.setStateCounts(stateCounts);
        snap.setCategoryCounts(categoryCounts);
        snap.setDeployedChannelNames(channelMetadata.deployedNames());
        snap.setChannels(channelMetadata.options(threads));

        return snap;
    }

    static long[] readThreadAllocatedBytes(ThreadMXBean bean, long[] threadIds) {
        try {
            if (bean instanceof com.sun.management.ThreadMXBean allocationBean
                    && allocationBean.isThreadAllocatedMemorySupported()
                    && allocationBean.isThreadAllocatedMemoryEnabled()) {
                return allocationBean.getThreadAllocatedBytes(threadIds);
            }
        } catch (UnsupportedOperationException | SecurityException | NoClassDefFoundError e) {
            // Optional on some JVMs. The rest of the snapshot is still available.
            logger.debug("Thread allocation counters unavailable", e);
        }
        return null;
    }

    private void captureMemorySample(ThreadSnapshot snapshot) {
        try {
            RuntimeMXBean runtime = ManagementFactory.getRuntimeMXBean();
            snapshot.setSampleUptimeMillis(runtime.getUptime());
            snapshot.setJvmStartTimeMillis(runtime.getStartTime());
        } catch (UnsupportedOperationException | SecurityException e) {
            logger.debug("JVM sample time unavailable", e);
        }

        try {
            MemoryUsage heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
            snapshot.setHeapUsedBytes(heap.getUsed());
            snapshot.setHeapCommittedBytes(heap.getCommitted());
            if (heap.getMax() >= 0) {
                snapshot.setHeapMaxBytes(heap.getMax());
            }
        } catch (UnsupportedOperationException | SecurityException e) {
            logger.debug("JVM heap usage unavailable", e);
        }
    }

    ChannelMetadataSnapshot buildChannelMetadata() {
        try {
            ChannelController cc = ControllerFactory.getFactory().createChannelController();
            return ChannelMetadataSnapshot.load(() -> cc.getDeployedChannels(null), () -> cc.getChannels(null),
                    (kind, failure) -> logger.warn("Failed to retrieve {} channel metadata", kind, failure));
        } catch (Exception e) {
            logger.warn("Failed to initialize channel metadata lookup", e);
            return ChannelMetadataSnapshot.empty();
        }
    }

    private ThreadInfo convert(
            java.lang.management.ThreadInfo jt,
            ThreadMXBean bean,
            Set<Long> deadlockSet,
            Map<Long, Thread> threadLookup,
            ThreadChannelResolver resolver) {

        ThreadInfo ti = new ThreadInfo();
        ti.setThreadId(jt.getThreadId());
        ti.setName(jt.getThreadName());
        ti.setState(jt.getThreadState().name());
        ti.setBlockedCount(jt.getBlockedCount());
        ti.setBlockedTimeMs(jt.getBlockedTime());
        ti.setWaitedCount(jt.getWaitedCount());
        ti.setWaitedTimeMs(jt.getWaitedTime());
        ti.setDeadlocked(deadlockSet.contains(jt.getThreadId()));

        // Lock info
        ti.setLockName(jt.getLockName());
        ti.setLockOwnerId(jt.getLockName() != null ? jt.getLockOwnerId() : -1);
        ti.setLockOwnerName(jt.getLockOwnerName());

        // CPU / user time
        try {
            ti.setCpuTimeNanos(bean.getThreadCpuTime(jt.getThreadId()));
            ti.setUserTimeNanos(bean.getThreadUserTime(jt.getThreadId()));
        } catch (Exception e) {
            ti.setCpuTimeNanos(-1);
            ti.setUserTimeNanos(-1);
        }

        // Thread metadata from the live Thread object (may have terminated)
        Thread actual = threadLookup.get(jt.getThreadId());
        if (actual != null) {
            ti.setDaemon(actual.isDaemon());
            ti.setPriority(actual.getPriority());
            ThreadGroup g = actual.getThreadGroup();
            ti.setThreadGroup(g != null ? g.getName() : "unknown");
        } else {
            ti.setPriority(DEFAULT_PRIORITY);
            ti.setThreadGroup("unknown");
        }

        // Stack trace (plain frames for table UI)
        StackTraceElement[] stack = jt.getStackTrace();
        if (stack == null) {
            stack = new StackTraceElement[0];
        }
        String[] frames = new String[stack.length];
        for (int i = 0; i < stack.length; i++) {
            frames[i] = stack[i].toString();
        }
        ti.setStackTrace(frames);

        // jstack-format dump (with interleaved lock/monitor info)
        ti.setJstackDump(buildJstackDump(jt, ti));

        // Parse the captured name once; do not read the live name a second time.
        resolver.resolve(jt.getThreadName()).applyTo(ti);

        return ti;
    }

    /**
     * Build jstack-compatible text for a single thread, with interleaved
     * lock/monitor info between stack frames.
     */
    private String buildJstackDump(java.lang.management.ThreadInfo jt, ThreadInfo ti) {
        StringBuilder sb = new StringBuilder(512);

        // Header line
        sb.append('"').append(jt.getThreadName()).append('"');
        sb.append(" #").append(jt.getThreadId());
        if (ti.isDaemon()) sb.append(" daemon");
        sb.append(" prio=").append(ti.getPriority());
        if (ti.getCpuTimeNanos() >= 0) {
            sb.append(String.format(" cpu=%.2fms", ti.getCpuTimeNanos() / 1_000_000.0));
        }
        sb.append('\n');

        // Thread state with qualifier
        Thread.State state = jt.getThreadState();
        sb.append("   java.lang.Thread.State: ").append(state);
        if (state == Thread.State.BLOCKED) {
            sb.append(" (on object monitor)");
        } else if (state == Thread.State.WAITING || state == Thread.State.TIMED_WAITING) {
            String lockName = jt.getLockName();
            if (lockName != null && lockName.contains(AQS_CLASS)) {
                sb.append(" (parking)");
            } else if (lockName != null) {
                sb.append(" (on object monitor)");
            }
        }
        sb.append('\n');

        // Stack frames with interleaved lock info
        StackTraceElement[] stack = jt.getStackTrace();
        if (stack == null) stack = new StackTraceElement[0];
        MonitorInfo[] monitors = jt.getLockedMonitors();
        if (monitors == null) monitors = new MonitorInfo[0];

        for (int i = 0; i < stack.length; i++) {
            sb.append("\tat ").append(stack[i]).append('\n');

            // Lock waited on (at top of stack)
            if (i == 0 && jt.getLockInfo() != null) {
                if (state == Thread.State.BLOCKED) {
                    sb.append("\t- waiting to lock <").append(jt.getLockInfo()).append(">\n");
                } else if (state == Thread.State.WAITING || state == Thread.State.TIMED_WAITING) {
                    String lockName = jt.getLockName();
                    if (lockName != null && lockName.contains(AQS_CLASS)) {
                        sb.append("\t- parking to wait for  <").append(jt.getLockInfo()).append(">\n");
                    } else {
                        sb.append("\t- waiting on <").append(jt.getLockInfo()).append(">\n");
                    }
                }
            }

            // Monitors locked at this frame depth
            for (MonitorInfo mi : monitors) {
                if (mi.getLockedStackDepth() == i) {
                    sb.append("\t- locked <").append(mi).append(">\n");
                }
            }
        }

        // Locked synchronizers (ReentrantLock, etc.)
        LockInfo[] synchronizers = jt.getLockedSynchronizers();
        if (synchronizers != null && synchronizers.length > 0) {
            sb.append("\n   Locked ownable synchronizers:\n");
            for (LockInfo li : synchronizers) {
                sb.append("\t- <").append(li).append(">\n");
            }
        }

        return sb.toString();
    }
}
