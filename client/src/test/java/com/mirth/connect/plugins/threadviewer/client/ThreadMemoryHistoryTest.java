package com.mirth.connect.plugins.threadviewer.client;

import static com.mirth.connect.plugins.threadviewer.client.ThreadPresentationTest.snapshot;
import static com.mirth.connect.plugins.threadviewer.client.ThreadPresentationTest.thread;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

import com.mirth.connect.plugins.threadviewer.shared.ThreadInfo;
import com.mirth.connect.plugins.threadviewer.shared.ThreadSnapshot;

class ThreadMemoryHistoryTest {
    private static final long MB = 1_000_000;
    private static final long MIB = 1024 * 1024;

    @Test
    void ratesUseConsecutiveCountersFromTheSameJvmAndMonitoringSession() {
        ThreadMemoryHistory history = new ThreadMemoryHistory();
        assertTrue(history.update(sample(1, 1000, worker(1, MB), worker(2, MB))).isEmpty());
        var rates = history.update(sample(1, 3000, worker(1, 7 * MB), worker(2, MB), worker(3, MB)));
        assertEquals(2, rates.size());
        assertEquals(3.0, rates.get(1L));
        assertEquals(0.0, rates.get(2L));

        assertTrue(history.update(sample(1, 4000, worker(1, MB), worker(2, null))).isEmpty());
        assertTrue(history.update(sample(1, 5000, worker(2, MB), worker(3, MB))).isEmpty());
        assertTrue(history.update(sample(1, 5000, worker(2, MB))).isEmpty());
        assertTrue(history.update(sample(2, 1000, worker(2, 2 * MB))).isEmpty());
        assertEquals(1, history.heapSamples().size());

        history.clearAllocationBaseline();
        assertTrue(history.update(sample(2, 2000, worker(2, 3 * MB))).isEmpty());
        assertEquals(2, history.heapSamples().size());
        history.reset();
        assertTrue(history.heapSamples().isEmpty());
    }

    @Test
    void heapHistoryKeepsAtMostSixtySamplesWithinFiveMinutes() {
        ThreadMemoryHistory history = new ThreadMemoryHistory();
        for (int uptime = 0; uptime < 65; uptime++) {
            history.update(sample(1, uptime));
        }
        assertEquals(60, history.heapSamples().size());
        assertEquals(5, history.heapSamples().get(0).uptimeMillis());

        history.update(sample(1, 300_050));
        assertEquals(50, history.heapSamples().get(0).uptimeMillis());
        history.update(sample(1, 1));
        assertEquals(1, history.heapSamples().size());
        assertEquals(1, history.heapSamples().get(0).uptimeMillis());
    }

    private static ThreadSnapshot sample(long jvmStart, long uptime, ThreadInfo... threads) {
        ThreadSnapshot sample = snapshot(threads);
        sample.setJvmStartTimeMillis(jvmStart);
        sample.setSampleUptimeMillis(uptime);
        sample.setHeapUsedBytes(10 * MIB);
        return sample;
    }

    private static ThreadInfo worker(long id, Long allocatedBytes) {
        ThreadInfo thread = thread(id, "channel", "Channel");
        thread.setAllocatedBytes(allocatedBytes);
        return thread;
    }
}
