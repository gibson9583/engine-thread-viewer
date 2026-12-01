package com.mirth.connect.plugins.threadviewer.shared;

import java.io.Serializable;

/** The current monitoring run, or the next run that can be started while inactive. */
public final class MonitoringState implements Serializable {
    private static final long serialVersionUID = 1L;

    private final String runId;
    private final boolean active;

    public MonitoringState(String runId, boolean active) {
        this.runId = runId;
        this.active = active;
    }

    public String getRunId() { return runId; }
    public boolean isActive() { return active; }
    public boolean isActiveRun(String expectedRun) { return active && runId.equals(expectedRun); }
}
