package com.mirth.connect.plugins.threadviewer.server;

import static org.junit.jupiter.api.Assertions.*;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;

import com.mirth.connect.plugins.threadviewer.shared.ThreadSnapshot;

class MonitoringRunTest {
    @Test
    void legacySnapshotsOmitAllMemoryFieldsWhileScopedSnapshotsIncludeJvmReadings() {
        var service = new ThreadSnapshotService() {
            @Override ChannelMetadataSnapshot buildChannelMetadata() {
                return ChannelMetadataSnapshot.empty();
            }
        };
        try {
            assertNull(service.capture());
            assertTrue(service.activate());
            var legacy = service.capture();
            assertNull(legacy.getSampleUptimeMillis());
            assertNull(legacy.getJvmStartTimeMillis());
            assertNull(legacy.getHeapUsedBytes());
            assertNull(legacy.getHeapCommittedBytes());
            assertNull(legacy.getHeapMaxBytes());
            assertFalse(legacy.getThreads().isEmpty());
            assertTrue(legacy.getThreads().stream().allMatch(thread -> thread.getAllocatedBytes() == null));

            var current = service.captureRun(service.getMonitoringState().getRunId()).getSnapshot();
            assertNotNull(current.getSampleUptimeMillis());
            assertNotNull(current.getJvmStartTimeMillis());
            assertNotNull(current.getHeapUsedBytes());
        } finally {
            service.deactivate();
        }
    }

    @Test
    void aRepeatedStopCannotRetireANewerRun() {
        var service = new ThreadSnapshotService();
        String first = service.getMonitoringState().getRunId();
        try {
            assertTrue(service.setMonitoring(first, true).isActive());
            var next = service.setMonitoring(first, false);
            assertFalse(next.isActive());
            assertNotEquals(first, next.getRunId());
            assertTrue(service.activate()); // An existing client uses the original endpoint.
            var retried = service.setMonitoring(first, false);
            assertTrue(retried.isActive());
            assertEquals(next.getRunId(), retried.getRunId());
        } finally {
            service.deactivate();
        }
    }

    @Test
    void stoppingAnInactiveRunAlsoCancelsItsLateStart() {
        var service = new ThreadSnapshotService();
        String cancelled = service.getMonitoringState().getRunId();
        String next = service.setMonitoring(cancelled, false).getRunId();
        assertFalse(service.setMonitoring(cancelled, true).isActive());
        assertEquals(next, service.setMonitoring(cancelled, false).getRunId());
        service.deactivate();
        assertFalse(service.setMonitoring(next, true).isActive());
    }

    @Test
    void replacingARunDuringCaptureDiscardsTheSampleWithoutBlockingStop() throws Exception {
        var started = new CountDownLatch(1);
        var finish = new CountDownLatch(1);
        var sample = new ThreadSnapshot();
        var service = new ThreadSnapshotService() {
            @Override ThreadSnapshot collectSnapshot(boolean includeMemory) {
                assertTrue(includeMemory);
                started.countDown();
                try {
                    assertTrue(finish.await(3, TimeUnit.SECONDS));
                } catch (InterruptedException e) {
                    throw new AssertionError(e);
                }
                return sample;
            }
        };
        var worker = Executors.newSingleThreadExecutor();
        String first = service.getMonitoringState().getRunId();
        try {
            assertNull(service.captureRun(first).getSnapshot());
            assertEquals(1, started.getCount());
            service.setMonitoring(first, true);
            var pending = worker.submit(() -> service.captureRun(first));
            assertTrue(started.await(3, TimeUnit.SECONDS));
            String second = service.setMonitoring(first, false).getRunId();
            service.setMonitoring(second, true);
            finish.countDown();
            var result = pending.get(3, TimeUnit.SECONDS);
            assertTrue(result.getState().isActiveRun(second));
            assertNull(result.getSnapshot());
            assertNull(service.captureRun(first).getSnapshot());
            assertSame(sample, service.captureRun(second).getSnapshot());
        } finally {
            finish.countDown();
            worker.shutdownNow();
            service.deactivate();
        }
    }
}
