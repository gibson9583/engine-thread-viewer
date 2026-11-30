package com.mirth.connect.plugins.threadviewer.client;

import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.mirth.connect.plugins.threadviewer.shared.ThreadInfo;
import com.mirth.connect.plugins.threadviewer.shared.ThreadSnapshot;

final class ThreadMemoryHistory {
    private static final double BYTES_PER_MB = 1_000_000.0;
    private static final int HEAP_SAMPLE_LIMIT = 60;
    private static final long HEAP_WINDOW_MILLIS = 5 * 60 * 1000;

    record HeapSample(long uptimeMillis, Long usedBytes, Long committedBytes) {}

    private final ArrayDeque<HeapSample> heap = new ArrayDeque<>();
    private Long heapJvmStart;
    private ThreadSnapshot previousAllocationSample;

    Map<Long, Double> update(ThreadSnapshot snapshot) {
        Long start = snapshot.getJvmStartTimeMillis();
        Long uptime = snapshot.getSampleUptimeMillis();
        if (start == null || uptime == null || uptime < 0) {
            reset();
            return Map.of();
        }

        HeapSample last = heap.peekLast();
        if (!start.equals(heapJvmStart) || (last != null && uptime < last.uptimeMillis())) {
            reset();
            heapJvmStart = start;
        } else if (last != null && uptime == last.uptimeMillis()) {
            heap.removeLast();
        }
        heap.addLast(new HeapSample(uptime, nonNegative(snapshot.getHeapUsedBytes()),
                nonNegative(snapshot.getHeapCommittedBytes())));
        while (heap.size() > HEAP_SAMPLE_LIMIT || uptime - heap.getFirst().uptimeMillis() > HEAP_WINDOW_MILLIS) {
            heap.removeFirst();
        }

        ThreadSnapshot previous = previousAllocationSample;
        previousAllocationSample = snapshot;
        if (previous == null || uptime <= previous.getSampleUptimeMillis()
                || previous.getThreads() == null || snapshot.getThreads() == null) {
            return Map.of();
        }

        Map<Long, Long> previousBytes = new HashMap<>();
        for (ThreadInfo thread : previous.getThreads()) {
            if (nonNegative(thread.getAllocatedBytes()) != null) {
                previousBytes.put(thread.getThreadId(), thread.getAllocatedBytes());
            }
        }
        double elapsedSeconds = (uptime - previous.getSampleUptimeMillis()) / 1000.0;
        Map<Long, Double> rates = new HashMap<>();
        for (ThreadInfo thread : snapshot.getThreads()) {
            Long earlier = previousBytes.get(thread.getThreadId());
            Long current = thread.getAllocatedBytes();
            if (earlier != null && current != null && current >= earlier) {
                rates.put(thread.getThreadId(), (current - earlier) / BYTES_PER_MB / elapsedSeconds);
            }
        }
        return rates;
    }

    List<HeapSample> heapSamples() {
        return List.copyOf(heap);
    }

    void clearAllocationBaseline() {
        previousAllocationSample = null;
    }

    void reset() {
        heap.clear();
        heapJvmStart = null;
        clearAllocationBaseline();
    }

    private static Long nonNegative(Long value) {
        return value != null && value >= 0 ? value : null;
    }
}
