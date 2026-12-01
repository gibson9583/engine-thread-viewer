package com.mirth.connect.plugins.threadviewer.shared;

import java.io.Serializable;

/** A sample exists only when the requested run was active throughout capture. */
public final class MonitoringSnapshot implements Serializable {
    private static final long serialVersionUID = 1L;

    private final MonitoringState state;
    private final ThreadSnapshot snapshot;

    public MonitoringSnapshot(MonitoringState state, ThreadSnapshot snapshot) {
        this.state = state;
        this.snapshot = snapshot;
    }

    public MonitoringState getState() { return state; }
    public ThreadSnapshot getSnapshot() { return snapshot; }
}
