package com.mirth.connect.plugins.threadviewer.client;

import static com.mirth.connect.plugins.threadviewer.client.ThreadPresentationTest.*;
import static org.junit.jupiter.api.Assertions.*;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.awt.Dimension;
import java.awt.Point;
import java.awt.event.ActionEvent;
import java.awt.event.InputEvent;
import java.awt.event.KeyEvent;
import java.awt.event.MouseEvent;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import javax.swing.JButton;
import javax.swing.JComboBox;
import javax.swing.JLabel;
import javax.swing.RowSorter;
import javax.swing.SortOrder;
import javax.swing.JTable;
import javax.swing.JTextArea;
import javax.swing.JViewport;
import javax.swing.KeyStroke;
import javax.swing.SwingUtilities;
import javax.swing.event.DocumentEvent;
import javax.swing.event.DocumentListener;

import org.junit.jupiter.api.Test;

import com.mirth.connect.plugins.threadviewer.client.ThreadMemoryHistory.HeapSample;
import com.mirth.connect.client.core.ClientException;
import com.mirth.connect.plugins.threadviewer.shared.MonitoringSnapshot;
import com.mirth.connect.plugins.threadviewer.shared.MonitoringState;
import com.mirth.connect.plugins.threadviewer.shared.ThreadSnapshot;
import com.mirth.connect.plugins.threadviewer.shared.ThreadViewerServletInterface;

class ThreadViewerPanelTest {

    @Test
    void channelFilterSurvivesRenameAndDoesNotMixDuplicateNames() throws Exception {
        onEdt(() -> {
            ThreadViewerPanel panel = new ThreadViewerPanel();
            ThreadSnapshot first = snapshot(thread(1, "id-one", "Same name"), thread(2, "id-two", "Same name"));
            first.setChannels(List.of(channel("id-one", "Same name"), channel("id-two", "Same name")));
            update(panel, first);
            JComboBox<?> channels = field(panel, "channelCombo", JComboBox.class);
            channels.setSelectedIndex(1);
            JTable table = field(panel, "table", JTable.class);
            assertEquals(1, table.getRowCount());
            assertEquals("Thread 1", table.getValueAt(0, 0));

            ThreadSnapshot renamed = snapshot(thread(1, "id-one", "Renamed"), thread(2, "id-two", "Same name"));
            renamed.setChannels(List.of(channel("id-one", "Renamed"), channel("id-two", "Same name")));
            update(panel, renamed);

            assertEquals("id-one", ((ThreadPresentation.ChannelOption) channels.getSelectedItem()).id);
            assertTrue(channels.getSelectedItem().toString().startsWith("Renamed"));
            assertEquals(1, table.getRowCount());
            assertEquals("Thread 1", table.getValueAt(0, 0));

            update(panel, snapshot(thread(2, "id-two", "Same name")));
            assertEquals("id-one", ((ThreadPresentation.ChannelOption) channels.getSelectedItem()).id);
            assertEquals(0, table.getRowCount());
        });
    }

    @Test
    void detailTracksTheSameThreadAcrossReorderingReuseAndDisappearance() throws Exception {
        onEdt(() -> {
            ThreadViewerPanel panel = new ThreadViewerPanel();
            var firstThread = thread(7, "old-channel", "Old channel");
            firstThread.setCpuTimeNanos(20_000_000);
            firstThread.setStackTrace(new String[]{"old.Frame.run(Frame.java:1)"});
            update(panel, snapshot(firstThread, thread(8, "other", "Other")));
            JTable table = field(panel, "table", JTable.class);
            table.setRowSelectionInterval(0, 0);
            JTextArea detail = field(panel, "stackArea", JTextArea.class);
            assertTrue(detail.getText().contains("old.Frame"));

            var reusedThread = thread(7, "new-channel", "New channel");
            reusedThread.setName("New execution on shared worker");
            reusedThread.setCpuTimeNanos(21_000_000);
            reusedThread.setStackTrace(new String[]{"new.Frame.run(Frame.java:2)"});
            var otherThread = thread(8, "other", "Other");
            otherThread.setCpuTimeNanos(40_000_000);
            update(panel, snapshot(otherThread, reusedThread));

            assertEquals(1, table.getSelectedRow());
            assertTrue(detail.getText().contains("New channel [new-channel]"));
            assertTrue(detail.getText().contains("new.Frame"));
            assertFalse(detail.getText().contains("old.Frame"));

            update(panel, snapshot(otherThread));
            assertEquals(-1, table.getSelectedRow());
            assertTrue(detail.getText().contains("no longer present"));
            assertFalse(detail.getText().contains("New channel"));
        });
    }

    @Test
    void associationFilterSeparatesIdleOwnershipFromExecution() throws Exception {
        onEdt(() -> {
            ThreadViewerPanel panel = new ThreadViewerPanel();
            var execution = thread(1, "channel", "Channel");
            execution.setAssociationKind("execution");
            var ownership = thread(2, "channel", "Channel");
            ownership.setAssociationKind("ownership");
            update(panel, snapshot(execution, ownership));
            field(panel, "associationCombo", JComboBox.class).setSelectedItem("Channel ownership");
            JTable table = field(panel, "table", JTable.class);
            assertEquals(1, table.getRowCount());
            assertEquals("Thread 2", table.getValueAt(0, 0));
            int association = table.getColumnModel().getColumnIndex("Association");
            assertEquals("Channel ownership", table.getValueAt(0, association));
        });
    }

    @Test
    void memorySummaryAndSortableAllocationRatesHandleMissingData() throws Exception {
        onEdt(() -> {
            ThreadViewerPanel panel = new ThreadViewerPanel();
            JTable table = field(panel, "table", JTable.class);
            JLabel heapLabel = field(panel, "heapLabel", JLabel.class);
            HeapTrend trend = field(panel, "heapTrend", HeapTrend.class);
            int allocated = table.getColumnModel().getColumnIndex("Allocation rate (MB/s)");
            long mb = 1_000_000;
            long mib = 1024 * 1024;

            var firstThread = thread(1, "channel", "Channel");
            firstThread.setAllocatedBytes(mb);
            var secondThread = thread(2, "channel", "Channel");
            secondThread.setAllocatedBytes(2 * mb);
            var first = snapshot(firstThread, secondThread);
            first.setJvmStartTimeMillis(100L);
            first.setSampleUptimeMillis(1_000L);
            first.setHeapUsedBytes(128 * mib);
            first.setHeapCommittedBytes(256 * mib);
            first.setHeapMaxBytes(1024 * mib);
            update(panel, first);
            assertEquals("JVM heap   128.0 MiB used / 1.0 GiB max   |   256.0 MiB committed", heapLabel.getText());
            assertTrue(trend.isVisible());
            assertTrue(trend.getAccessibleContext().getAccessibleDescription().contains("One used heap reading of 128.0 MiB"));
            assertEquals("—", ((JLabel) table.prepareRenderer(table.getCellRenderer(0, allocated), 0, allocated)).getText());

            var firstLater = thread(1, "channel", "Channel");
            firstLater.setAllocatedBytes(6 * mb);
            var secondLater = thread(2, "channel", "Channel");
            secondLater.setAllocatedBytes(32 * mb);
            var next = snapshot(firstLater, secondLater, thread(3, "channel", "Channel"));
            next.setJvmStartTimeMillis(100L);
            next.setSampleUptimeMillis(3_500L);
            next.setHeapUsedBytes(130 * mib);
            next.setHeapCommittedBytes(256 * mib);
            update(panel, next);
            assertTrue(heapLabel.getText().contains("— max"));
            assertTrue(trend.getAccessibleContext().getAccessibleDescription().contains(
                    "Over 2.5 seconds, used heap went from 128.0 MiB to 130.0 MiB. Range 128.0 MiB to 130.0 MiB."));
            table.getRowSorter().setSortKeys(List.of(new RowSorter.SortKey(
                    table.convertColumnIndexToModel(allocated), SortOrder.DESCENDING)));
            var header = table.getTableHeader();
            var allocationColumn = table.getColumnModel().getColumn(allocated);
            var renderedHeader = header.getDefaultRenderer().getTableCellRendererComponent(
                    table, allocationColumn.getHeaderValue(), false, false, -1, allocated);
            assertTrue(allocationColumn.getMinWidth() >= renderedHeader.getPreferredSize().width);
            assertEquals("Thread 2", table.getValueAt(0, 0));
            assertEquals(12.0, table.getValueAt(0, allocated));
            assertEquals(2.0, table.getValueAt(1, allocated));
            assertEquals("Thread 3", table.getValueAt(2, 0));

            table.getRowSorter().toggleSortOrder(table.convertColumnIndexToModel(allocated));
            assertEquals(2.0, table.getValueAt(0, allocated));
            assertEquals(12.0, table.getValueAt(1, allocated));
            assertEquals("Thread 3", table.getValueAt(2, 0));

            update(panel, snapshot(thread(1, "channel", "Channel")));
            assertEquals("JVM heap unavailable", heapLabel.getText());
            assertFalse(trend.isVisible());
            assertEquals("No used heap readings.", trend.getAccessibleContext().getAccessibleDescription());
            assertEquals("—", ((JLabel) table.prepareRenderer(table.getCellRenderer(0, allocated), 0, allocated)).getText());
        });
    }

    @Test
    void accessibleHeapTrendIncludesInteriorExtremesAndGapsWithinTheVisibleTimeSpan() throws Exception {
        onEdt(() -> {
            HeapTrend trend = new HeapTrend();
            var accessible = trend.getAccessibleContext();
            long mib = 1024L * 1024;
            var missing = new HeapSample(1000, null, 900 * mib);
            var first = new HeapSample(2000, 100 * mib, null);
            var last = new HeapSample(6500, 100 * mib, null);
            trend.setSamples(List.of(missing));
            assertEquals("No used heap readings.", accessible.getAccessibleDescription());
            trend.setSamples(List.of(missing, first));
            assertTrue(accessible.getAccessibleDescription().contains("Over 1 second, used heap had one reading of 100.0 MiB."));
            trend.setSamples(List.of(first, last));
            assertTrue(accessible.getAccessibleDescription().contains("Over 4.5 seconds, used heap stayed at 100.0 MiB."));

            trend.setSamples(List.of(first, new HeapSample(3000, 80 * mib, null),
                    new HeapSample(4000, null, null), new HeapSample(5000, 200 * mib, null), last));
            assertTrue(accessible.getAccessibleDescription().contains("Over 4.5 seconds, used heap went from 100.0 MiB to 100.0 MiB."
                    + " Range 80.0 MiB to 200.0 MiB. Some readings are unavailable."));
        });
    }

    @Test
    void allocationRendererDistinguishesLowActivityFromAnIdleThread() throws Exception {
        onEdt(() -> {
            ThreadViewerPanel panel = new ThreadViewerPanel();
            JTable table = field(panel, "table", JTable.class);
            int column = table.getColumnModel().getColumnIndex("Allocation rate (MB/s)");
            var renderer = table.getColumnModel().getColumn(column).getCellRenderer();
            java.util.function.Function<Double, String> render = rate -> ((JLabel) renderer
                    .getTableCellRendererComponent(table, rate, false, false, 0, column)).getText();

            assertEquals("—", render.apply(null));
            assertEquals("—", render.apply(Double.NaN));
            assertEquals("0.00", render.apply(0.0));
            assertEquals("<0.01", render.apply(0.000821));
            assertEquals("<0.01", render.apply(0.0099));
            assertEquals("0.01", render.apply(0.01));
        });
    }

    @Test
    void restartHidesRetainedMemoryUntilACaptureSucceeds() throws Exception {
        var firstRead = new CountDownLatch(1);
        var allowFailure = new CountDownLatch(1);
        var errorDisplayed = new CountDownLatch(1);
        var freshCapture = new CountDownLatch(1);
        var reads = new AtomicInteger();
        var panelRef = new AtomicReference<ThreadViewerPanel>();
        ThreadSnapshot next = memorySample(5_000L, 9_000_000L);
        var api = new TestServlet() {
            @Override ThreadSnapshot sample() throws ClientException {
                if (reads.incrementAndGet() == 1) {
                    firstRead.countDown();
                    awaitReply(allowFailure);
                    throw new ClientException("Unavailable");
                }
                return next;
            }
        };
        try {
            onEdt(() -> {
                var panel = new ThreadViewerPanel(() -> api);
                panelRef.set(panel);
                update(panel, memorySample(1_000L, 1_000_000L));
                update(panel, memorySample(2_000L, 3_000_000L));
                var table = field(panel, "table", JTable.class);
                table.setRowSelectionInterval(0, 0);
                var lastSnapshot = field(panel, "lastSnapshot", AtomicReference.class);
                table.getModel().addTableModelListener(event -> {
                    if (lastSnapshot.get() == next) freshCapture.countDown();
                });
                field(panel, "statusLabel", JLabel.class).addPropertyChangeListener("text", event -> {
                    if ("Error: Unavailable".equals(event.getNewValue())) errorDisplayed.countDown();
                });
                assertMemoryDisplay(panel, "2.00", true);
                panel.activateMonitoring();
                assertMemoryDisplay(panel, "—", false);
            });
            assertTrue(firstRead.await(3, TimeUnit.SECONDS));
            onEdt(() -> assertMemoryDisplay(panelRef.get(), "—", false));
            allowFailure.countDown();
            assertTrue(errorDisplayed.await(3, TimeUnit.SECONDS));
            onEdt(() -> {
                var panel = panelRef.get();
                assertMemoryDisplay(panel, "—", false);
                panel.deactivateMonitoring();
                assertMemoryDisplay(panel, "2.00", true);
            });
            drainControls(panelRef.get());
            onEdt(panelRef.get()::activateMonitoring);
            assertTrue(freshCapture.await(3, TimeUnit.SECONDS));
            onEdt(() -> assertMemoryDisplay(panelRef.get(), "—", true));
        } finally {
            allowFailure.countDown();
            if (panelRef.get() != null) onEdt(panelRef.get()::deactivateMonitoring);
        }
    }

    private static ThreadSnapshot memorySample(long uptime, long bytes) {
        var worker = thread(1, "channel", "Channel");
        worker.setAllocatedBytes(bytes);
        var sample = snapshot(worker);
        sample.setJvmStartTimeMillis(100L);
        sample.setSampleUptimeMillis(uptime);
        sample.setHeapUsedBytes(16L * 1024 * 1024);
        return sample;
    }

    private static void assertMemoryDisplay(ThreadViewerPanel panel, String expectedRate, boolean showHeap) throws Exception {
        var table = field(panel, "table", JTable.class);
        int column = table.getColumnModel().getColumnIndex("Allocation rate (MB/s)");
        var value = (JLabel) table.prepareRenderer(table.getCellRenderer(0, column), 0, column);
        assertEquals(expectedRate, value.getText());
        assertEquals(showHeap, field(panel, "heapTrend", HeapTrend.class).isVisible());
        var heap = field(panel, "heapLabel", JLabel.class).getText();
        if (showHeap) assertTrue(heap.contains("16.0 MiB used"));
        else assertEquals("JVM heap —", heap);
        assertEquals(0, table.getSelectedRow());
        assertTrue(field(panel, "exportBtn", JButton.class).isEnabled());
    }

    @Test
    void refreshingTheSelectedThreadPreservesSelectionScrollAndUnchangedDocument() throws Exception {
        onEdt(() -> {
            ThreadViewerPanel panel = new ThreadViewerPanel();
            var thread = thread(7, "channel", "Channel");
            String[] frames = new String[100];
            java.util.Arrays.fill(frames, "org.example.MessageReader.poll(MessageReader.java:99)");
            thread.setStackTrace(frames);
            update(panel, snapshot(thread));
            field(panel, "table", JTable.class).setRowSelectionInterval(0, 0);
            JTextArea detail = field(panel, "stackArea", JTextArea.class);
            JViewport viewport = (JViewport) detail.getParent();
            viewport.setExtentSize(new Dimension(400, 180));
            viewport.setViewSize(detail.getPreferredSize());
            detail.setCaretPosition(1200);
            detail.moveCaretPosition(1100);
            viewport.setViewPosition(new Point(0, 600));
            AtomicInteger changes = new AtomicInteger();
            detail.getDocument().addDocumentListener(new DocumentListener() {
                @Override public void insertUpdate(DocumentEvent event) { changes.incrementAndGet(); }
                @Override public void removeUpdate(DocumentEvent event) { changes.incrementAndGet(); }
                @Override public void changedUpdate(DocumentEvent event) { changes.incrementAndGet(); }
            });

            update(panel, snapshot(thread));
            assertEquals(0, changes.get(), "Identical details must not rewrite the document");
            assertEquals(1100, detail.getCaret().getDot());
            assertEquals(1200, detail.getCaret().getMark());
            assertEquals(600, viewport.getViewPosition().y);

            thread.setCpuTimeNanos(10_000_000);
            update(panel, snapshot(thread));
            assertTrue(changes.get() > 0);
            assertEquals(1100, detail.getCaret().getDot());
            assertEquals(1200, detail.getCaret().getMark());
            assertEquals(600, viewport.getViewPosition().y);

            thread.setStackTrace(new String[0]);
            update(panel, snapshot(thread));
            assertEquals(detail.getDocument().getLength(), detail.getCaret().getDot());
            assertEquals(detail.getDocument().getLength(), detail.getCaret().getMark());
            assertTrue(viewport.getViewPosition().y < 600, "Scroll must clamp when details shrink");
        });
    }

    @Test
    void selectedThreadScrollSurvivesDeferredCaretRepaint() throws Exception {
        AtomicReference<ThreadViewerPanel> panelRef = new AtomicReference<>();
        var thread = thread(7, "channel", "Channel");
        String[] frames = new String[100];
        java.util.Arrays.fill(frames, "org.example.MessageReader.poll(MessageReader.java:99)");
        thread.setStackTrace(frames);
        onEdt(() -> {
            ThreadViewerPanel panel = new ThreadViewerPanel();
            panelRef.set(panel);
            update(panel, snapshot(thread));
            field(panel, "table", JTable.class).setRowSelectionInterval(0, 0);
            JTextArea detail = field(panel, "stackArea", JTextArea.class);
            JViewport viewport = (JViewport) detail.getParent();
            viewport.setExtentSize(new Dimension(400, 180));
            viewport.setViewSize(detail.getPreferredSize());
            detail.setCaretPosition(1100);
        });
        onEdt(() -> {
            JTextArea detail = field(panelRef.get(), "stackArea", JTextArea.class);
            ((JViewport) detail.getParent()).setViewPosition(new Point(0, 600));
            thread.setCpuTimeNanos(10_000_000);
            update(panelRef.get(), snapshot(thread));
        });
        // The caret repaint and guarded viewport restoration run before this EDT turn.
        onEdt(() -> {
            JTextArea detail = field(panelRef.get(), "stackArea", JTextArea.class);
            assertEquals(1100, detail.getCaretPosition());
            assertEquals(600, ((JViewport) detail.getParent()).getViewPosition().y);
        });
    }

    @Test
    void resetRemovesCachedExportAndDetails() throws Exception {
        AtomicReference<ThreadViewerPanel> panelRef = new AtomicReference<>();
        onEdt(() -> {
            ThreadViewerPanel panel = new ThreadViewerPanel();
            panelRef.set(panel);
            update(panel, snapshot(thread(1, "channel", "Channel")));
            panel.reset();
        });
        onEdt(() -> {
            ThreadViewerPanel panel = panelRef.get();
            assertEquals(0, field(panel, "table", JTable.class).getRowCount());
            assertFalse(field(panel, "exportBtn", JButton.class).isEnabled());
            assertNull(field(panel, "lastSnapshot", AtomicReference.class).get());
            assertEquals("Select a thread to view its stack trace.", field(panel, "stackArea", JTextArea.class).getText());
        });
    }

    @Test
    void aHeldCancelCannotCancelAnExplicitlyRetriedStart() throws Exception {
        CountDownLatch firstActivation = new CountDownLatch(1);
        CountDownLatch releaseActivation = new CountDownLatch(1);
        CountDownLatch receivedSnapshot = new CountDownLatch(1);
        AtomicInteger activations = new AtomicInteger();
        BlockingQueue<String> controls = new LinkedBlockingQueue<>();
        AtomicReference<ThreadViewerPanel> panelRef = new AtomicReference<>();
        var api = new TestServlet() {
            @Override public MonitoringState activateRun(String runId) throws ClientException {
                int activation = activations.incrementAndGet();
                controls.add("activate " + activation);
                if (activation == 1) {
                    firstActivation.countDown();
                    awaitReply(releaseActivation);
                }
                return super.activateRun(runId);
            }
            @Override public MonitoringState deactivateRun(String runId) throws ClientException {
                controls.add("deactivate");
                return super.deactivateRun(runId);
            }
            @Override ThreadSnapshot sample() { return snapshot(thread(42, "current", "Current")); }
        };
        try {
            onEdt(() -> {
                ThreadViewerPanel panel = new ThreadViewerPanel(() -> api);
                panelRef.set(panel);
                field(panel, "table", JTable.class).getModel().addTableModelListener(e -> receivedSnapshot.countDown());
                panel.activateMonitoring();
            });
            assertTrue(firstActivation.await(3, TimeUnit.SECONDS));
            onEdt(() -> {
                var toggle = field(panelRef.get(), "toggleBtn", JButton.class);
                assertEquals("Cancel Start", toggle.getText());
                spaceKey(toggle, false);
                panelRef.get().deactivateMonitoring();
                panelRef.get().activateMonitoring();
                spaceKey(toggle, true);
                assertEquals("Cancel Start", toggle.getText(), "The held Cancel belongs to the original attempt");
            });
            releaseActivation.countDown();
            assertEquals("activate 1", controls.poll(3, TimeUnit.SECONDS));
            assertTrue(receivedSnapshot.await(3, TimeUnit.SECONDS));
            onEdt(() -> assertEquals("Thread 42", field(panelRef.get(), "table", JTable.class).getValueAt(0, 0)));
            assertTrue(controls.isEmpty());
            onEdt(() -> panelRef.get().deactivateMonitoring());
            assertEquals("deactivate", controls.poll(3, TimeUnit.SECONDS));
            assertTrue(controls.isEmpty());
        } finally {
            releaseActivation.countDown();
            if (panelRef.get() != null) onEdt(() -> panelRef.get().deactivateMonitoring());
        }
    }

    @Test
    void cancelGesturesFollowTheSharedPeerJoinOrderingMatrix() throws Exception {
        var rows = Files.readAllLines(Path.of("..", "test-fixtures", "monitoring-ordering.tsv"));
        for (String row : rows.subList(1, rows.size())) {
            String[] fields = row.split("\t");
            boolean pointer = fields[0].equals("pointer");
            boolean joinBeforeRelease = fields[1].equals("beforeRelease");
            var lookupEntered = new CountDownLatch(1);
            var releaseLookup = new CountDownLatch(1);
            var captured = new CountDownLatch(1);
            var changes = new LinkedBlockingQueue<String>();
            var reads = new AtomicInteger();
            var panel = new AtomicReference<ThreadViewerPanel>();
            var api = new TestServlet() {
                @Override public MonitoringState getMonitoringState() throws ClientException {
                    if (reads.getAndIncrement() == 0) {
                        lookupEntered.countDown();
                        awaitReply(releaseLookup);
                    }
                    return super.getMonitoringState();
                }
                String peerStartsReplacement() throws ClientException {
                    var retired = super.deactivateRun("0");
                    return super.activateRun(retired.getRunId()).getRunId();
                }
                @Override public MonitoringState activateRun(String id) throws ClientException {
                    changes.add("activate/" + id);
                    return super.activateRun(id);
                }
                @Override public MonitoringState deactivateRun(String id) throws ClientException {
                    changes.add("deactivate/" + id);
                    return super.deactivateRun(id);
                }
                @Override ThreadSnapshot sample() {
                    return snapshot(thread(1, "peer-run", "Peer run"));
                }
            };
            try {
                onEdt(() -> {
                    var viewer = new ThreadViewerPanel(() -> api);
                    panel.set(viewer);
                    field(viewer, "statusLabel", JLabel.class).addPropertyChangeListener("text", event -> {
                        if (event.getNewValue().toString().startsWith("Threads:")) captured.countDown();
                    });
                    field(viewer, "toggleBtn", JButton.class).setSize(140, 28);
                    viewer.activateMonitoring();
                });
                assertTrue(lookupEntered.await(3, TimeUnit.SECONDS), row);
                onEdt(() -> {
                    var button = field(panel.get(), "toggleBtn", JButton.class);
                    assertEquals("Cancel Start", button.getText());
                    monitoringGesture(button, pointer, false);
                });
                String replacement = api.peerStartsReplacement();
                if (joinBeforeRelease) {
                    releaseLookup.countDown();
                    assertTrue(captured.await(3, TimeUnit.SECONDS), row);
                }
                onEdt(() -> monitoringGesture(field(panel.get(), "toggleBtn", JButton.class), pointer, true));
                releaseLookup.countDown();
                drainControls(panel.get());
                String firstCommand = changes.peek();
                assertEquals(fields[2], firstCommand == null ? "none" : firstCommand, row);
                assertEquals(Boolean.parseBoolean(fields[3]), api.isActive(), row);
                if (!joinBeforeRelease) {
                    onEdt(panel.get()::activateMonitoring);
                    assertTrue(captured.await(3, TimeUnit.SECONDS), row);
                }
                onEdt(() -> {
                    var button = field(panel.get(), "toggleBtn", JButton.class);
                    assertEquals("Stop Monitoring", button.getText());
                    monitoringGesture(button, pointer, false);
                    monitoringGesture(button, pointer, true);
                });
                drainControls(panel.get());
                assertEquals("deactivate/" + replacement, changes.poll(), row);
                assertFalse(api.isActive(), row);
            } finally {
                releaseLookup.countDown();
                if (panel.get() != null) onEdt(panel.get()::deactivateMonitoring);
            }
        }
    }

    @Test
    void endingTheSessionStopsDispatchedAndUnconfirmedStartsBeforeTheirReply() throws Exception {
        for (boolean reset : List.of(false, true)) {
            for (boolean cancelFirst : List.of(false, true)) {
                var activated = new CountDownLatch(1);
                var releaseReply = new CountDownLatch(1);
                var stoppedRuns = new LinkedBlockingQueue<String>();
                var panel = new AtomicReference<ThreadViewerPanel>();
                var api = new TestServlet() {
                    @Override public MonitoringState activateRun(String id) throws ClientException {
                        MonitoringState state = super.activateRun(id);
                        activated.countDown();
                        awaitReply(releaseReply);
                        return state;
                    }
                    @Override public MonitoringState deactivateRun(String id) throws ClientException {
                        MonitoringState state = super.deactivateRun(id);
                        stoppedRuns.add(id);
                        return state;
                    }
                    @Override ThreadSnapshot sample() {
                        throw new AssertionError("A finalized session must not start polling");
                    }
                };

                try {
                    onEdt(() -> {
                        var viewer = new ThreadViewerPanel(() -> api);
                        panel.set(viewer);
                        viewer.activateMonitoring();
                    });
                    assertTrue(activated.await(3, TimeUnit.SECONDS));
                    assertTrue(api.isActive());
                    onEdt(() -> {
                        var viewer = panel.get();
                        if (cancelFirst) {
                            var cancel = field(viewer, "toggleBtn", JButton.class);
                            assertEquals("Cancel Start", cancel.getText());
                            cancel.doClick(0);
                            assertTrue(field(viewer, "retryStopBtn", JButton.class).isVisible());
                        }
                        if (reset) viewer.reset();
                        else viewer.stopForSessionEnd();
                        assertEquals("0", stoppedRuns.poll(), "Cleanup must finish before logout or relogin");
                        assertFalse(api.isActive());
                    });
                    releaseReply.countDown();
                    drainControls(panel.get());
                    assertTrue(stoppedRuns.isEmpty());
                    onEdt(() -> {
                        assertEquals("Start Monitoring", field(panel.get(), "toggleBtn", JButton.class).getText());
                        assertFalse(field(panel.get(), "refreshBtn", JButton.class).isEnabled());
                    });
                } finally {
                    releaseReply.countDown();
                    if (panel.get() != null) onEdt(panel.get()::deactivateMonitoring);
                }
            }
        }
    }

    @Test
    void endingTheSessionDuringTheFirstLookupPreservesThePeersRun() throws Exception {
        for (boolean reset : List.of(false, true)) {
            var lookup = new CountDownLatch(1);
            var releaseLookup = new CountDownLatch(1);
            var lookupCount = new AtomicInteger();
            var commands = new LinkedBlockingQueue<String>();
            var panel = new AtomicReference<ThreadViewerPanel>();
            var api = new TestServlet() {
                @Override public MonitoringState getMonitoringState() throws ClientException {
                    MonitoringState state = super.getMonitoringState();
                    if (lookupCount.getAndIncrement() == 0) {
                        lookup.countDown();
                        awaitReply(releaseLookup);
                    }
                    return state;
                }
                void peerStarts() throws ClientException {
                    assertTrue(super.activateRun("0").isActiveRun("0"));
                }
                @Override public MonitoringState activateRun(String id) throws ClientException {
                    commands.add("activate/" + id);
                    return super.activateRun(id);
                }
                @Override public MonitoringState deactivateRun(String id) throws ClientException {
                    commands.add("deactivate/" + id);
                    return super.deactivateRun(id);
                }
                @Override ThreadSnapshot sample() {
                    throw new AssertionError("A finalized session must not start polling");
                }
            };

            try {
                onEdt(() -> {
                    var viewer = new ThreadViewerPanel(() -> api);
                    panel.set(viewer);
                    viewer.activateMonitoring();
                });
                assertTrue(lookup.await(3, TimeUnit.SECONDS));
                api.peerStarts();
                onEdt(() -> {
                    if (reset) panel.get().reset();
                    else panel.get().stopForSessionEnd();
                });
                releaseLookup.countDown();
                drainControls(panel.get());
                assertTrue(commands.isEmpty());
                assertTrue(api.getMonitoringState().isActiveRun("0"));
            } finally {
                releaseLookup.countDown();
                if (panel.get() != null) onEdt(panel.get()::deactivateMonitoring);
            }
        }
    }

    @Test
    void aResponseCompletingAfterResetCannotRestoreOldRowsOrExport() throws Exception {
        CountDownLatch fetchStarted = new CountDownLatch(1);
        CountDownLatch releaseFetch = new CountDownLatch(1);
        CountDownLatch deactivated = new CountDownLatch(1);
        AtomicReference<ThreadViewerPanel> panelRef = new AtomicReference<>();
        var api = new TestServlet() {
            @Override public MonitoringState deactivateRun(String runId) throws ClientException {
                deactivated.countDown();
                return super.deactivateRun(runId);
            }
            @Override ThreadSnapshot sample() throws ClientException {
                fetchStarted.countDown();
                awaitReply(releaseFetch);
                return snapshot(thread(99, "previous-session", "Previous session"));
            }
        };
        try {
            onEdt(() -> {
                ThreadViewerPanel panel = new ThreadViewerPanel(() -> api);
                panelRef.set(panel);
                panel.activateMonitoring();
            });
            assertTrue(fetchStarted.await(3, TimeUnit.SECONDS));
            onEdt(() -> panelRef.get().reset());
            onEdt(() -> assertNull(field(panelRef.get(), "lastSnapshot", AtomicReference.class).get()));
            releaseFetch.countDown();
            assertTrue(deactivated.await(3, TimeUnit.SECONDS));
            onEdt(() -> {
                assertEquals(0, field(panelRef.get(), "table", JTable.class).getRowCount());
                assertNull(field(panelRef.get(), "lastSnapshot", AtomicReference.class).get());
                assertFalse(field(panelRef.get(), "exportBtn", JButton.class).isEnabled());
            });
        } finally {
            releaseFetch.countDown();
            if (panelRef.get() != null) onEdt(() -> panelRef.get().deactivateMonitoring());
        }
    }

    @Test
    void rapidManualRefreshesQueueAtMostOneAdditionalRequest() throws Exception {
        CountDownLatch initialFetch = new CountDownLatch(1);
        CountDownLatch releaseInitial = new CountDownLatch(1);
        CountDownLatch manualFetch = new CountDownLatch(1);
        CountDownLatch releaseManual = new CountDownLatch(1);
        CountDownLatch deactivated = new CountDownLatch(1);
        AtomicInteger requests = new AtomicInteger();
        AtomicReference<ThreadViewerPanel> panelRef = new AtomicReference<>();
        var api = new TestServlet() {
            @Override public MonitoringState deactivateRun(String runId) throws ClientException {
                deactivated.countDown();
                return super.deactivateRun(runId);
            }
            @Override ThreadSnapshot sample() throws ClientException {
                if (requests.incrementAndGet() == 1) {
                    initialFetch.countDown();
                    awaitReply(releaseInitial);
                } else {
                    manualFetch.countDown();
                    awaitReply(releaseManual);
                }
                return snapshot(thread(1, "channel", "Channel"));
            }
        };
        try {
            onEdt(() -> {
                ThreadViewerPanel panel = new ThreadViewerPanel(() -> api);
                panelRef.set(panel);
                panel.activateMonitoring();
            });
            assertTrue(initialFetch.await(3, TimeUnit.SECONDS));
            onEdt(() -> {
                JButton refresh = field(panelRef.get(), "refreshBtn", JButton.class);
                for (int i = 0; i < 10; i++) refresh.doClick(0);
            });
            releaseInitial.countDown();
            assertTrue(manualFetch.await(3, TimeUnit.SECONDS));
            onEdt(() -> panelRef.get().deactivateMonitoring());
            releaseManual.countDown();
            assertTrue(deactivated.await(3, TimeUnit.SECONDS));
            assertEquals(2, requests.get());
        } finally {
            releaseInitial.countDown();
            releaseManual.countDown();
            if (panelRef.get() != null) onEdt(() -> panelRef.get().deactivateMonitoring());
        }
    }

    @Test
    void manualRefreshSchedulesTheNextPollFromItsCompletion() throws Exception {
        var manual = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var reads = new AtomicInteger();
        var api = new TestServlet() {
            @Override ThreadSnapshot sample() {
                if (reads.incrementAndGet() == 2) {
                    manual.countDown();
                    awaitReply(release);
                }
                return memorySample(1_000, 100);
            }
        };
        var panel = new AtomicReference<ThreadViewerPanel>();
        var initial = new CountDownLatch(1);
        var scheduler = new AtomicReference<ScheduledExecutorService>();
        try {
            onEdt(() -> {
                var viewer = new ThreadViewerPanel(() -> api);
                panel.set(viewer);
                field(viewer, "statusLabel", JLabel.class).addPropertyChangeListener("text", event -> {
                    if (event.getNewValue().toString().startsWith("Threads:")) initial.countDown();
                });
                viewer.activateMonitoring();
            });
            assertTrue(initial.await(3, TimeUnit.SECONDS));
            onEdt(() -> {
                var viewer = panel.get();
                var original = field(viewer, "pollFuture", ScheduledFuture.class);
                scheduler.set(field(viewer, "scheduler", ScheduledExecutorService.class));
                field(viewer, "refreshBtn", JButton.class).doClick(0);
                assertTrue(original.isCancelled());
            });
            assertTrue(manual.await(3, TimeUnit.SECONDS));
            onEdt(() -> assertNull(field(panel.get(), "pollFuture", ScheduledFuture.class)));
            release.countDown();
            scheduler.get().submit(() -> {}).get(3, TimeUnit.SECONDS);
            onEdt(() -> {
                var next = field(panel.get(), "pollFuture", ScheduledFuture.class);
                long delay = next.getDelay(TimeUnit.MILLISECONDS);
                assertTrue(delay > 3_500 && delay <= 5_000, "Remaining delay in ms: " + delay);
            });
            assertEquals(2, reads.get());
        } finally {
            release.countDown();
            if (panel.get() != null) onEdt(panel.get()::deactivateMonitoring);
        }
    }

    @Test
    void peerStopAndReplacementRetainTheLastCaptureUntilExplicitStart() throws Exception {
        for (boolean replacement : List.of(false, true)) {
            var panel = new AtomicReference<ThreadViewerPanel>();
            var messages = new LinkedBlockingQueue<String>();
            var reads = new AtomicInteger();
            var servlet = new TestServlet() {
                @Override ThreadSnapshot sample() {
                    int n = reads.incrementAndGet();
                    return memorySample(1_000L * n, 2_000_000L * n);
                }
            };
            try {
                onEdt(() -> {
                    var viewer = new ThreadViewerPanel(() -> servlet);
                    panel.set(viewer);
                    field(viewer, "statusLabel", JLabel.class).addPropertyChangeListener("text", event -> {
                        String status = event.getNewValue().toString();
                        if (status.startsWith("Threads:") || status.contains("stopped.")) messages.add(status);
                    });
                    viewer.activateMonitoring();
                });
                assertTrue(messages.poll(3, TimeUnit.SECONDS).startsWith("Threads:"));
                var last = new AtomicReference<ThreadSnapshot>();
                onEdt(() -> {
                    last.set((ThreadSnapshot) field(panel.get(), "lastSnapshot", AtomicReference.class).get());
                    spaceKey(field(panel.get(), "toggleBtn", JButton.class), false);
                    var next = servlet.deactivateRun("0");
                    if (replacement) servlet.activateRun(next.getRunId());
                    field(panel.get(), "refreshBtn", JButton.class).doClick(0);
                });
                String retired = messages.poll(3, TimeUnit.SECONDS);
                assertNotNull(retired);
                assertTrue(retired.contains(replacement ? "newer monitoring run" : "Monitoring stopped."));
                onEdt(() -> {
                    var viewer = panel.get();
                    assertNull(field(viewer, "pollFuture", ScheduledFuture.class));
                    assertFalse(field(viewer, "refreshBtn", JButton.class).isEnabled());
                    assertSame(last.get(), field(viewer, "lastSnapshot", AtomicReference.class).get());
                    assertTrue(field(viewer, "exportBtn", JButton.class).isEnabled());
                    assertEquals(replacement, servlet.isActive());
                    assertEquals(1, reads.get());
                    var toggle = field(viewer, "toggleBtn", JButton.class);
                    spaceKey(toggle, false); // Key repeat while the original Stop is held.
                    spaceKey(toggle, true);
                    assertEquals("Start Monitoring", toggle.getText(), "Releasing Stop must not start another run");
                    spaceKey(toggle, false);
                    spaceKey(toggle, true);
                });
                assertTrue(messages.poll(3, TimeUnit.SECONDS).startsWith("Threads:"));
                onEdt(() -> {
                    var viewer = panel.get();
                    assertEquals(1, field(viewer, "memoryHistory", ThreadMemoryHistory.class).heapSamples().size());
                    field(viewer, "table", JTable.class).setRowSelectionInterval(0, 0);
                    assertMemoryDisplay(viewer, "—", true);
                });
            } finally {
                if (panel.get() != null) onEdt(panel.get()::deactivateMonitoring);
            }
        }
    }

    @Test
    void anUnconfirmedStopCanBeRetriedWhileTheLastCaptureRemainsAvailable() throws Exception {
        var panel = new AtomicReference<ThreadViewerPanel>();
        var captured = new CountDownLatch(1);
        var failed = new CountDownLatch(1);
        var stopped = new CountDownLatch(1);
        var attempts = new AtomicInteger();
        var api = new TestServlet() {
            @Override public MonitoringState deactivateRun(String runId) throws ClientException {
                if (attempts.incrementAndGet() == 1) throw new ClientException("Connection lost");
                return super.deactivateRun(runId);
            }
            @Override ThreadSnapshot sample() { return snapshot(thread(1, "channel", "Channel")); }
        };
        try {
            onEdt(() -> {
                var viewer = new ThreadViewerPanel(() -> api);
                panel.set(viewer);
                field(viewer, "table", JTable.class).getModel().addTableModelListener(e -> captured.countDown());
                field(viewer, "statusLabel", JLabel.class).addPropertyChangeListener("text", event -> {
                    String message = (String) event.getNewValue();
                    if (message.contains("has not confirmed")) failed.countDown();
                    if (message.startsWith("Monitoring stopped.")) stopped.countDown();
                });
                viewer.activateMonitoring();
            });
            assertTrue(captured.await(3, TimeUnit.SECONDS));
            onEdt(() -> panel.get().deactivateMonitoring());
            assertTrue(failed.await(3, TimeUnit.SECONDS));
            onEdt(() -> {
                JButton retry = field(panel.get(), "retryStopBtn", JButton.class);
                assertTrue(retry.isVisible());
                assertTrue(field(panel.get(), "exportBtn", JButton.class).isEnabled());
                assertEquals(1, field(panel.get(), "table", JTable.class).getRowCount());
                retry.doClick(0);
                retry.doClick(0);
            });
            assertTrue(stopped.await(3, TimeUnit.SECONDS));
            assertEquals(2, attempts.get());
            onEdt(() -> assertFalse(field(panel.get(), "retryStopBtn", JButton.class).isVisible()));
        } finally {
            if (panel.get() != null) onEdt(() -> panel.get().deactivateMonitoring());
        }
    }

    @Test
    void aStartCannotReuseAnUnconfirmedStopTargetOrReactivateAHeldRetry() throws Exception {
        var panel = new AtomicReference<ThreadViewerPanel>();
        var captured = new CountDownLatch(1);
        var stopEntered = new CountDownLatch(1);
        var releaseStop = new CountDownLatch(1);
        var commands = new LinkedBlockingQueue<String>();
        var stops = new AtomicInteger();
        var api = new TestServlet() {
            @Override public MonitoringState activateRun(String id) throws ClientException {
                commands.add("activate/" + id);
                return super.activateRun(id);
            }
            @Override public MonitoringState deactivateRun(String id) throws ClientException {
                commands.add("deactivate/" + id);
                if (stops.incrementAndGet() == 1) {
                    stopEntered.countDown();
                    awaitReply(releaseStop);
                    throw new ClientException("Stop reply lost");
                }
                return super.deactivateRun(id);
            }
            @Override ThreadSnapshot sample() {
                return snapshot(thread(1, "thread", "Thread"));
            }
        };
        try {
            onEdt(() -> {
                var viewer = new ThreadViewerPanel(() -> api);
                panel.set(viewer);
                field(viewer, "statusLabel", JLabel.class).addPropertyChangeListener("text", event -> {
                    if (event.getNewValue().toString().startsWith("Threads:")) captured.countDown();
                });
                viewer.activateMonitoring();
            });
            assertTrue(captured.await(3, TimeUnit.SECONDS));
            assertEquals("activate/0", commands.poll());
            onEdt(panel.get()::deactivateMonitoring);
            assertTrue(stopEntered.await(3, TimeUnit.SECONDS));
            onEdt(() -> {
                assertFalse(field(panel.get(), "toggleBtn", JButton.class).isEnabled());
                panel.get().activateMonitoring();
            });
            releaseStop.countDown();
            drainControls(panel.get());
            assertEquals("deactivate/0", commands.poll());
            onEdt(() -> {
                var retry = field(panel.get(), "retryStopBtn", JButton.class);
                assertTrue(retry.isVisible());
                spaceKey(retry, false);
                panel.get().activateMonitoring();
            });
            drainControls(panel.get());
            onEdt(() -> {
                var retry = field(panel.get(), "retryStopBtn", JButton.class);
                assertTrue(retry.isVisible());
                spaceKey(retry, true);
            });
            drainControls(panel.get());
            assertTrue(commands.isEmpty());
            assertTrue(api.isActive());
            onEdt(() -> field(panel.get(), "retryStopBtn", JButton.class).doClick(0));
            drainControls(panel.get());
            assertEquals("deactivate/0", commands.poll());
            assertFalse(api.isActive());
            onEdt(panel.get()::activateMonitoring);
            assertEquals("activate/1", commands.poll(3, TimeUnit.SECONDS));
        } finally {
            releaseStop.countDown();
            if (panel.get() != null) {
                drainControls(panel.get());
                onEdt(panel.get()::deactivateMonitoring);
            }
        }
    }

    @Test
    void aCancelPressedDuringLookupAppliesAfterTheSameStartDispatches() throws Exception {
        for (boolean pointer : List.of(false, true)) {
            var lookup = new CountDownLatch(1);
            var releaseLookup = new CountDownLatch(1);
            var dispatched = new CountDownLatch(1);
            var releaseReply = new CountDownLatch(1);
            var commands = new LinkedBlockingQueue<String>();
            var panel = new AtomicReference<ThreadViewerPanel>();
            var api = new TestServlet() {
                @Override public MonitoringState getMonitoringState() throws ClientException {
                    lookup.countDown();
                    awaitReply(releaseLookup);
                    return super.getMonitoringState();
                }
                @Override public MonitoringState activateRun(String id) throws ClientException {
                    MonitoringState state = super.activateRun(id);
                    dispatched.countDown();
                    awaitReply(releaseReply);
                    return state;
                }
                @Override public MonitoringState deactivateRun(String id) throws ClientException {
                    commands.add("deactivate/" + id);
                    return super.deactivateRun(id);
                }
                @Override ThreadSnapshot sample() {
                    throw new AssertionError("Canceled Start must not poll");
                }
            };
            try {
                onEdt(() -> {
                    panel.set(new ThreadViewerPanel(() -> api));
                    field(panel.get(), "toggleBtn", JButton.class).setSize(150, 30);
                    panel.get().activateMonitoring();
                });
                assertTrue(lookup.await(3, TimeUnit.SECONDS));
                onEdt(() -> {
                    var toggle = field(panel.get(), "toggleBtn", JButton.class);
                    assertEquals("Cancel Start", toggle.getText());
                    monitoringGesture(toggle, pointer, false);
                });
                releaseLookup.countDown();
                assertTrue(dispatched.await(3, TimeUnit.SECONDS));
                onEdt(() -> {
                    var viewer = panel.get();
                    var toggle = field(viewer, "toggleBtn", JButton.class);
                    assertEquals("Cancel Start", toggle.getText());
                    monitoringGesture(toggle, pointer, true);
                    assertEquals("Start Monitoring", toggle.getText());
                    assertEquals("Start canceled here. The engine may still start this run.",
                            field(viewer, "statusLabel", JLabel.class).getText());
                    var recovery = field(viewer, "retryStopBtn", JButton.class);
                    assertTrue(recovery.isVisible());
                    recovery.setSize(150, 30);
                    monitoringGesture(recovery, pointer, false);
                });
                releaseReply.countDown();
                drainControls(panel.get());
                assertTrue(api.isActive());
                assertTrue(commands.isEmpty());
                onEdt(() -> {
                    var viewer = panel.get();
                    assertEquals("Start canceled here. This run is active on the engine.",
                            field(viewer, "statusLabel", JLabel.class).getText());
                    assertFalse(field(viewer, "refreshBtn", JButton.class).isEnabled());
                    monitoringGesture(field(viewer, "retryStopBtn", JButton.class), pointer, true);
                });
                drainControls(panel.get());
                assertEquals(List.of("deactivate/0"), List.copyOf(commands));
                assertFalse(api.isActive());
            } finally {
                releaseLookup.countDown();
                releaseReply.countDown();
                if (panel.get() != null) onEdt(panel.get()::deactivateMonitoring);
            }
        }
    }

    @Test
    void aQueuedActivationCanBeCanceledWithoutOfferingAnEngineStop() throws Exception {
        var lookup = new CountDownLatch(1);
        var releaseLookup = new CountDownLatch(1);
        var workerBlocked = new CountDownLatch(1);
        var releaseWorker = new CountDownLatch(1);
        var commands = new LinkedBlockingQueue<String>();
        var panel = new AtomicReference<ThreadViewerPanel>();
        var api = new TestServlet() {
            @Override public MonitoringState getMonitoringState() throws ClientException {
                lookup.countDown();
                awaitReply(releaseLookup);
                return super.getMonitoringState();
            }
            @Override public MonitoringState activateRun(String id) throws ClientException {
                commands.add("activate/" + id);
                return super.activateRun(id);
            }
            @Override ThreadSnapshot sample() {
                throw new AssertionError("Canceled Start must not poll");
            }
        };
        try {
            onEdt(() -> {
                panel.set(new ThreadViewerPanel(() -> api));
                panel.get().activateMonitoring();
            });
            assertTrue(lookup.await(3, TimeUnit.SECONDS));
            field(panel.get(), "controls", ExecutorService.class).execute(() -> {
                workerBlocked.countDown();
                awaitReply(releaseWorker);
            });
            onEdt(() -> spaceKey(field(panel.get(), "toggleBtn", JButton.class), false));
            releaseLookup.countDown();
            assertTrue(workerBlocked.await(3, TimeUnit.SECONDS));
            onEdt(() -> {
                var toggle = field(panel.get(), "toggleBtn", JButton.class);
                assertEquals("Cancel Start", toggle.getText());
                spaceKey(toggle, true);
                assertEquals("Start Monitoring", toggle.getText());
                assertFalse(field(panel.get(), "retryStopBtn", JButton.class).isVisible());
            });
            releaseWorker.countDown();
            drainControls(panel.get());
            assertTrue(commands.isEmpty());
            assertFalse(api.isActive());
        } finally {
            releaseLookup.countDown();
            releaseWorker.countDown();
            if (panel.get() != null) onEdt(panel.get()::deactivateMonitoring);
        }
    }

    @Test
    void aLateReplyClearsCanceledStartRecoveryForARetiredRun() throws Exception {
        var dispatched = new CountDownLatch(1);
        var releaseRequest = new CountDownLatch(1);
        var commands = new LinkedBlockingQueue<String>();
        var panel = new AtomicReference<ThreadViewerPanel>();
        var api = new TestServlet() {
            @Override public MonitoringState activateRun(String id) throws ClientException {
                dispatched.countDown();
                awaitReply(releaseRequest);
                return super.activateRun(id);
            }
            void peerReplacesRun() throws ClientException {
                MonitoringState next = super.deactivateRun("0");
                super.activateRun(next.getRunId());
            }
            @Override public MonitoringState deactivateRun(String id) throws ClientException {
                commands.add("deactivate/" + id);
                return super.deactivateRun(id);
            }
            @Override ThreadSnapshot sample() {
                throw new AssertionError("Canceled Start must not poll");
            }
        };
        try {
            onEdt(() -> {
                panel.set(new ThreadViewerPanel(() -> api));
                panel.get().activateMonitoring();
            });
            assertTrue(dispatched.await(3, TimeUnit.SECONDS));
            onEdt(() -> {
                field(panel.get(), "toggleBtn", JButton.class).doClick(0);
                var recovery = field(panel.get(), "retryStopBtn", JButton.class);
                assertTrue(recovery.isVisible());
                spaceKey(recovery, false);
            });
            api.peerReplacesRun();
            releaseRequest.countDown();
            drainControls(panel.get());
            onEdt(() -> {
                var recovery = field(panel.get(), "retryStopBtn", JButton.class);
                assertFalse(recovery.isVisible());
                spaceKey(recovery, true);
                assertFalse(field(panel.get(), "refreshBtn", JButton.class).isEnabled());
            });
            assertTrue(commands.isEmpty());
            assertTrue(api.getMonitoringState().isActiveRun("1"));
        } finally {
            releaseRequest.countDown();
            if (panel.get() != null) onEdt(panel.get()::deactivateMonitoring);
        }
    }

    @Test
    void aCommittedStartWithALostReplyCanBeFollowedOrExplicitlyStoppedAfterCancel() throws Exception {
        for (boolean stopWhileStarting : List.of(false, true)) {
            var activated = new CountDownLatch(1);
            var releaseReply = new CountDownLatch(1);
            var captured = new CountDownLatch(1);
            var stopped = new CountDownLatch(1);
            var panel = new AtomicReference<ThreadViewerPanel>();
            var servlet = new TestServlet() {
                @Override public MonitoringState activateRun(String id) throws ClientException {
                    super.activateRun(id);
                    activated.countDown();
                    awaitReply(releaseReply);
                    throw new ClientException("Activation acknowledgement lost");
                }
                @Override public MonitoringState deactivateRun(String id) throws ClientException {
                    assertEquals("0", id);
                    var state = super.deactivateRun(id);
                    stopped.countDown();
                    return state;
                }
                @Override ThreadSnapshot sample() {
                    captured.countDown();
                    return snapshot(thread(1, "channel", "Channel"));
                }
            };
            try {
                onEdt(() -> {
                    panel.set(new ThreadViewerPanel(() -> servlet));
                    panel.get().activateMonitoring();
                });
                assertTrue(activated.await(3, TimeUnit.SECONDS));
                if (stopWhileStarting) onEdt(() -> {
                    var viewer = panel.get();
                    field(viewer, "toggleBtn", JButton.class).doClick(0);
                    var stop = field(viewer, "retryStopBtn", JButton.class);
                    assertTrue(stop.isVisible());
                    assertEquals("Stop this run", stop.getText());
                });
                releaseReply.countDown();
                if (stopWhileStarting) {
                    drainControls(panel.get());
                    assertTrue(servlet.isActive());
                    assertEquals(1, stopped.getCount());
                    onEdt(() -> field(panel.get(), "retryStopBtn", JButton.class).doClick(0));
                } else {
                    assertTrue(captured.await(3, TimeUnit.SECONDS));
                    onEdt(() -> panel.get().deactivateMonitoring());
                }
                assertTrue(stopped.await(3, TimeUnit.SECONDS));
                assertFalse(servlet.isActive());
                assertEquals(stopWhileStarting ? 1 : 0, captured.getCount());
            } finally {
                releaseReply.countDown();
                if (panel.get() != null) onEdt(() -> panel.get().deactivateMonitoring());
            }
        }
    }

    @Test
    void anUnreachableEngineKeepsTheOriginalStopActionAcrossStartRetries() throws Exception {
        var messages = new LinkedBlockingQueue<String>();
        var panel = new AtomicReference<ThreadViewerPanel>();
        var servlet = new TestServlet() {
            private boolean offline;

            @Override public MonitoringState getMonitoringState() throws ClientException {
                if (offline) throw new ClientException("Engine unreachable");
                return super.getMonitoringState();
            }
            @Override public MonitoringState activateRun(String id) throws ClientException {
                super.activateRun(id);
                offline = true;
                throw new ClientException("Start reply lost");
            }
            @Override public MonitoringState deactivateRun(String id) throws ClientException {
                assertEquals("0", id);
                offline = false;
                return super.deactivateRun(id);
            }
            @Override ThreadSnapshot sample() { throw new AssertionError("Unexpected capture"); }
        };
        onEdt(() -> {
            panel.set(new ThreadViewerPanel(() -> servlet));
            field(panel.get(), "statusLabel", JLabel.class).addPropertyChangeListener("text", event -> {
                String status = (String) event.getNewValue();
                if (status.contains("has not confirmed") || status.equals("Monitoring stopped.")) messages.add(status);
            });
        });
        try {
            for (int attempt = 0; attempt < 2; attempt++) {
                onEdt(() -> {
                    panel.get().activateMonitoring();
                    spaceKey(field(panel.get(), "toggleBtn", JButton.class), false);
                });
                assertEquals("The engine has not confirmed the start. Start again or stop this run.",
                        messages.poll(3, TimeUnit.SECONDS));
                onEdt(() -> {
                    var toggle = field(panel.get(), "toggleBtn", JButton.class);
                    spaceKey(toggle, true);
                    assertEquals("Start Monitoring", toggle.getText(), "A held Stop must not retry a failed Start");
                });
            }
            onEdt(() -> {
                var stop = field(panel.get(), "retryStopBtn", JButton.class);
                assertTrue(stop.isVisible());
                assertEquals("Stop this run", stop.getText());
                stop.doClick(0);
            });
            assertEquals("Monitoring stopped.", messages.poll(3, TimeUnit.SECONDS));
            assertFalse(servlet.isActive());
        } finally {
            onEdt(() -> panel.get().deactivateMonitoring());
        }
    }

    private static void spaceKey(JButton button, boolean release) {
        var key = button.getInputMap().get(KeyStroke.getKeyStroke(KeyEvent.VK_SPACE, 0, release));
        button.getActionMap().get(key).actionPerformed(new ActionEvent(button, ActionEvent.ACTION_PERFORMED, null));
    }

    private static void monitoringGesture(JButton button, boolean pointer, boolean release) {
        if (pointer) {
            button.dispatchEvent(new MouseEvent(button, release ? MouseEvent.MOUSE_RELEASED : MouseEvent.MOUSE_PRESSED,
                    System.currentTimeMillis(), release ? 0 : InputEvent.BUTTON1_DOWN_MASK,
                    12, 12, 12, 12, 1, false, MouseEvent.BUTTON1));
        } else {
            spaceKey(button, release);
        }
    }

    private static void drainControls(ThreadViewerPanel panel) throws Exception {
        field(panel, "controls", ExecutorService.class).submit(() -> {}).get(3, TimeUnit.SECONDS);
        onEdt(() -> {});
    }

    private abstract static class TestServlet implements ThreadViewerServletInterface {
        private volatile int run;
        private volatile boolean active;

        @Override public MonitoringState getMonitoringState() throws ClientException {
            return new MonitoringState(String.valueOf(run), active);
        }
        @Override public MonitoringState activateRun(String id) throws ClientException {
            if (String.valueOf(run).equals(id)) active = true;
            return getMonitoringState();
        }
        @Override public MonitoringState deactivateRun(String id) throws ClientException {
            if (String.valueOf(run).equals(id)) {
                active = false;
                run++;
            }
            return getMonitoringState();
        }
        abstract ThreadSnapshot sample() throws ClientException;
        @Override public MonitoringSnapshot getRunSnapshot(String id) throws ClientException {
            MonitoringState state = getMonitoringState();
            return new MonitoringSnapshot(state, state.isActiveRun(id) ? sample() : null);
        }
        @Override public ThreadSnapshot getThreadSnapshot() { throw new AssertionError("Unscoped capture"); }
        @Override public boolean activate() { throw new AssertionError("Unscoped activation"); }
        @Override public void deactivate() { throw new AssertionError("Unscoped stop"); }
        @Override public boolean isActive() { return active; }
    }

    // Some transports finish an outstanding read even after the poller is interrupted.
    private static void awaitReply(CountDownLatch latch) {
        long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (true) {
            try {
                assertTrue(latch.await(end - System.nanoTime(), TimeUnit.NANOSECONDS));
                return;
            } catch (InterruptedException ignored) {
                // Wait for the actual reply so the test exercises its stale generation.
            }
        }
    }

    private static void update(ThreadViewerPanel panel, ThreadSnapshot snapshot) throws Exception {
        Method method = ThreadViewerPanel.class.getDeclaredMethod("updateUI", ThreadSnapshot.class);
        method.setAccessible(true);
        method.invoke(panel, snapshot);
    }

    private static <T> T field(ThreadViewerPanel panel, String name, Class<T> type) throws Exception {
        Field field = ThreadViewerPanel.class.getDeclaredField(name);
        field.setAccessible(true);
        return type.cast(field.get(panel));
    }

    private static void onEdt(EdtTask task) throws Exception {
        AtomicReference<Throwable> failure = new AtomicReference<>();
        SwingUtilities.invokeAndWait(() -> {
            try { task.run(); }
            catch (Throwable e) { failure.set(e); }
        });
        if (failure.get() != null) throw new AssertionError(failure.get());
    }

    @FunctionalInterface
    interface EdtTask { void run() throws Exception; }
}
