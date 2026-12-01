package com.mirth.connect.plugins.threadviewer.server;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class MonitoringRunTest {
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
}
