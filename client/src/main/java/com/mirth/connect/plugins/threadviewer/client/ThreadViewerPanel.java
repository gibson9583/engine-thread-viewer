package com.mirth.connect.plugins.threadviewer.client;

import java.awt.Color;
import java.awt.Component;
import java.awt.Dimension;
import java.awt.Font;
import java.awt.Point;
import java.awt.event.ActionEvent;
import java.awt.event.MouseEvent;
import java.io.File;
import java.io.IOException;
import java.lang.reflect.InvocationTargetException;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.FutureTask;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;

import javax.swing.BorderFactory;
import javax.swing.DefaultButtonModel;
import javax.swing.JButton;
import javax.swing.JComboBox;
import javax.swing.JFileChooser;
import javax.swing.JLabel;
import javax.swing.JOptionPane;
import javax.swing.JPanel;
import javax.swing.JScrollPane;
import javax.swing.JSplitPane;
import javax.swing.JTable;
import javax.swing.JTextArea;
import javax.swing.JTextField;
import javax.swing.JViewport;
import javax.swing.ListSelectionModel;
import javax.swing.RowFilter;
import javax.swing.SortOrder;
import javax.swing.SwingUtilities;
import javax.swing.border.TitledBorder;
import javax.swing.event.DocumentEvent;
import javax.swing.event.DocumentListener;
import javax.swing.event.ListSelectionEvent;
import javax.swing.table.AbstractTableModel;
import javax.swing.table.DefaultTableCellRenderer;
import javax.swing.table.JTableHeader;
import javax.swing.table.TableRowSorter;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import com.mirth.connect.client.ui.UIConstants;
import com.mirth.connect.plugins.threadviewer.client.ThreadPresentation.ChannelOption;
import com.mirth.connect.plugins.threadviewer.shared.MonitoringSnapshot;
import com.mirth.connect.plugins.threadviewer.shared.MonitoringState;
import com.mirth.connect.plugins.threadviewer.shared.ThreadInfo;
import com.mirth.connect.plugins.threadviewer.shared.ThreadSnapshot;
import com.mirth.connect.plugins.threadviewer.shared.ThreadViewerServletInterface;

import net.miginfocom.swing.MigLayout;

public class ThreadViewerPanel extends JPanel {

    private record MonitoringRun(ThreadViewerServletInterface servlet, String id) {}
    private enum Phase { IDLE, LOOKING_UP, ACTIVATING, ACTIVE, STOPPING, START_CANCELED, START_UNCONFIRMED, STOP_UNCONFIRMED }
    private enum ActivationDispatch { QUEUED, DISPATCHED, CANCELED }
    private static final class StartAttempt {
        final AtomicReference<ActivationDispatch> dispatch = new AtomicReference<>(ActivationDispatch.QUEUED);
        MonitoringState result; // Accessed only on the EDT.
    }
    private record Control(Phase phase, MonitoringRun target, Control previous, StartAttempt attempt) {
        Control(Phase phase, MonitoringRun target, Control previous) {
            this(phase, target, previous, null);
        }
    }
    private enum ControlAction { START, CANCEL_START, STOP }

    private static final Logger logger = LogManager.getLogger(ThreadViewerPanel.class);

    private static final int POLL_INTERVAL_SECONDS = 5;
    private static final int SESSION_STOP_TIMEOUT_SECONDS = 3;
    private static final Color BORDER_COLOR = new Color(180, 180, 180);
    private static final int CPU_COLUMN = 2;
    private static final int ALLOCATION_COLUMN = 3;
    private static final String ALLOCATION_TOOLTIP = "Megabytes allocated per second by this thread over the last sampling interval. "
            + "One MB is 1,000,000 bytes. Shared threads may serve several channels.";

    private static final String[] COLUMN_NAMES = {
        "Thread Name", "State", "Lifetime CPU (ms)", "Allocation rate (MB/s)", "Category",
        "Blocked", "Waited", "Channel", "Connector", "Role", "Association"
    };

    // Controls
    private final JButton toggleBtn;
    private final JButton retryStopBtn;
    private final JButton refreshBtn;
    private final JButton exportBtn;
    private final JLabel statusLabel;
    private final JLabel deadlockLabel;
    private final JLabel heapLabel;
    private final HeapTrend heapTrend;
    private final JTextField searchField;
    private final JComboBox<ChannelOption> channelCombo;
    private final JComboBox<String> categoryCombo;
    private final JComboBox<String> stateCombo;
    private final JComboBox<String> associationCombo;

    // Thread data
    private final ThreadTableModel tableModel;
    private final JTable table;
    private final TableRowSorter<ThreadTableModel> sorter;
    private final JTextArea stackArea;

    // Cached snapshot — retained after stop for browsing and export
    private final AtomicReference<ThreadSnapshot> lastSnapshot = new AtomicReference<>();
    private final ThreadMemoryHistory memoryHistory = new ThreadMemoryHistory();

    // State
    private boolean refreshPending;
    // The EDT owns transitions. Workers only read or post a result for their captured state.
    private volatile Control control = new Control(Phase.IDLE, null, null);
    // Start, Stop and retry reach the engine in click order, independently of slow captures.
    private final ExecutorService controls = new ThreadPoolExecutor(0, 1, 30, TimeUnit.SECONDS,
            new LinkedBlockingQueue<>(), task -> {
                Thread worker = new Thread(task, "plugin-ThreadViewer-control");
                worker.setDaemon(true);
                return worker;
            });
    private volatile boolean updatingChannels = false;
    private boolean updatingThreads;
    private long detailRevision;
    private ScheduledExecutorService scheduler;
    private ScheduledFuture<?> pollFuture;
    private final Supplier<ThreadViewerServletInterface> servlets;

    public ThreadViewerPanel() {
        this(ThreadViewerApiClient::getServlet);
    }

    ThreadViewerPanel(Supplier<ThreadViewerServletInterface> servlets) {
        super(new MigLayout("insets 4, fill, wrap 1", "[grow,fill]", "[][grow,fill]"));
        this.servlets = servlets;
        setBackground(UIConstants.BACKGROUND_COLOR);

        // ── Controls section ─────────────────────────────────
        JPanel controlPanel = new JPanel(new MigLayout("insets 8, fillx, wrap 2, hidemode 3",
                "[right]10[grow,fill]"));
        controlPanel.setBackground(UIConstants.BACKGROUND_COLOR);
        controlPanel.setBorder(BorderFactory.createTitledBorder(
                BorderFactory.createLineBorder(BORDER_COLOR),
                "Controls", TitledBorder.DEFAULT_JUSTIFICATION,
                TitledBorder.DEFAULT_POSITION));

        toggleBtn = monitoringButton("Start Monitoring", () -> switch (control.phase()) {
            case LOOKING_UP, ACTIVATING -> ControlAction.CANCEL_START;
            case ACTIVE -> ControlAction.STOP;
            default -> ControlAction.START;
        });
        retryStopBtn = monitoringButton("Retry stop", () -> ControlAction.STOP);
        retryStopBtn.setEnabled(false);
        retryStopBtn.setVisible(false);

        refreshBtn = new JButton("Refresh Now");
        refreshBtn.setEnabled(false);
        refreshBtn.addActionListener(this::onRefresh);

        exportBtn = new JButton("Export Thread Dump");
        exportBtn.setEnabled(false);
        exportBtn.addActionListener(e -> exportThreadDump());

        statusLabel = new JLabel("Monitoring stopped.");
        deadlockLabel = new JLabel("");
        deadlockLabel.setForeground(Color.RED);
        deadlockLabel.setFont(deadlockLabel.getFont().deriveFont(Font.BOLD));

        JPanel btnRow = new JPanel(new MigLayout("insets 0, gap 8"));
        btnRow.setBackground(UIConstants.BACKGROUND_COLOR);
        btnRow.add(toggleBtn);
        btnRow.add(retryStopBtn, "hidemode 3");
        btnRow.add(refreshBtn);
        btnRow.add(exportBtn);
        btnRow.add(statusLabel);
        btnRow.add(deadlockLabel);
        controlPanel.add(btnRow, "span 2, growx");

        heapLabel = new JLabel("JVM heap —");
        heapLabel.setToolTipText("Used heap, JVM heap limit, and heap memory reserved by the JVM.");
        heapTrend = new HeapTrend();
        JPanel heapRow = new JPanel(new MigLayout("insets 0, gap 8, hidemode 3"));
        heapRow.setOpaque(false);
        heapRow.add(heapLabel);
        heapRow.add(heapTrend);
        controlPanel.add(heapRow, "span 2, left");

        // Filters
        searchField = new JTextField();
        searchField.getDocument().addDocumentListener(new DocumentListener() {
            @Override public void insertUpdate(DocumentEvent e) { applyFilters(); }
            @Override public void removeUpdate(DocumentEvent e) { applyFilters(); }
            @Override public void changedUpdate(DocumentEvent e) { applyFilters(); }
        });

        channelCombo = new JComboBox<>(new ChannelOption[]{ThreadPresentation.ALL_CHANNELS});
        channelCombo.addActionListener(e -> applyFilters());

        categoryCombo = new JComboBox<>(new String[]{
            "All Categories", "Channel Processing", "Channel Management", "Database Pool", "Executor",
            "HTTP / Servlet", "Event System", "Plugin", "Scheduler",
            "JMX / Management", "System / JVM", "Other"});
        categoryCombo.addActionListener(e -> applyFilters());

        stateCombo = new JComboBox<>(new String[]{
            "All States", "RUNNABLE", "WAITING", "TIMED_WAITING",
            "BLOCKED", "NEW", "TERMINATED"});
        stateCombo.addActionListener(e -> applyFilters());

        associationCombo = new JComboBox<>(new String[]{
            "All Associations", "Current execution", "Channel ownership", "Channel management", "Unassigned"});
        associationCombo.setToolTipText("Current task context, persistent channel ownership, or a management operation.");
        associationCombo.addActionListener(e -> applyFilters());

        JButton clearBtn = new JButton("Clear Filters");
        clearBtn.addActionListener(e -> clearFilters());

        controlPanel.add(new JLabel("Search:"));
        controlPanel.add(searchField, "width 200!");
        controlPanel.add(new JLabel("Channel:"));
        controlPanel.add(channelCombo, "width 300!");
        controlPanel.add(new JLabel("Category:"));
        controlPanel.add(categoryCombo, "width 200!");
        controlPanel.add(new JLabel("State:"));
        controlPanel.add(stateCombo, "width 200!");
        controlPanel.add(new JLabel("Association:"));
        controlPanel.add(associationCombo, "width 200!");
        controlPanel.add(clearBtn, "span 2, left");
        JLabel cpuNote = new JLabel(ThreadPresentation.CPU_NOTE);
        controlPanel.add(cpuNote, "span 2, left");

        add(controlPanel);

        // ── Thread data section ──────────────────────────────
        tableModel = new ThreadTableModel();
        table = new JTable(tableModel);
        table.setRowHeight(UIConstants.ROW_HEIGHT);
        table.setSelectionMode(ListSelectionModel.SINGLE_SELECTION);
        table.setGridColor(UIConstants.GRID_COLOR);
        table.getColumnModel().getColumn(1).setCellRenderer(new StateCellRenderer());
        table.getColumnModel().getColumn(CPU_COLUMN).setCellRenderer(new DefaultTableCellRenderer() {
            @Override protected void setValue(Object value) {
                setHorizontalAlignment(javax.swing.SwingConstants.RIGHT);
                super.setValue(value != null ? value : "Unavailable");
            }
        });
        table.getColumnModel().getColumn(ALLOCATION_COLUMN).setCellRenderer(new DefaultTableCellRenderer() {
            @Override protected void setValue(Object value) {
                setHorizontalAlignment(javax.swing.SwingConstants.RIGHT);
                if (value instanceof Double rate && !rate.isNaN()) {
                    super.setValue(rate > 0 && rate < 0.01 ? "<0.01" : String.format(Locale.ROOT, "%.2f", rate));
                } else {
                    super.setValue("—");
                }
            }
        });
        table.setTableHeader(new JTableHeader(table.getColumnModel()) {
            @Override public String getToolTipText(MouseEvent event) {
                int column = columnAtPoint(event.getPoint());
                return column >= 0 && table.convertColumnIndexToModel(column) == ALLOCATION_COLUMN
                        ? ALLOCATION_TOOLTIP : super.getToolTipText(event);
            }
        });

        int[] widths = {280, 100, 125, 140, 120, 60, 60, 150, 130, 150, 130};
        for (int i = 0; i < widths.length; i++) {
            table.getColumnModel().getColumn(i).setPreferredWidth(widths[i]);
        }
        JTableHeader header = table.getTableHeader();
        int allocationWidth = header.getFontMetrics(header.getFont()).stringWidth(COLUMN_NAMES[ALLOCATION_COLUMN]) + 24;
        table.getColumnModel().getColumn(ALLOCATION_COLUMN).setMinWidth(allocationWidth);

        sorter = new TableRowSorter<>(tableModel) {
            @Override public Comparator<?> getComparator(int column) {
                if (column == ALLOCATION_COLUMN && getSortKeys().stream().anyMatch(key ->
                        key.getColumn() == column && key.getSortOrder() == SortOrder.DESCENDING)) {
                    // NaN sorts last naturally in ascending order. Keep it last when the sorter reverses this comparison.
                    return Comparator.comparingDouble((Double rate) -> rate.isNaN() ? Double.NEGATIVE_INFINITY : rate);
                }
                return super.getComparator(column);
            }
        };
        sorter.setSortsOnUpdates(true);
        table.setRowSorter(sorter);
        sorter.setSortKeys(List.of(
                new javax.swing.RowSorter.SortKey(CPU_COLUMN, SortOrder.DESCENDING)));
        table.getSelectionModel().addListSelectionListener(this::onThreadSelected);

        JScrollPane tableScroll = new JScrollPane(table);

        stackArea = new JTextArea("Select a thread to view its stack trace.");
        stackArea.setFont(new Font(Font.MONOSPACED, Font.PLAIN, 12));
        stackArea.setEditable(false);
        JScrollPane stackScroll = new JScrollPane(stackArea);
        stackScroll.setPreferredSize(new Dimension(400, 180));

        JSplitPane splitPane = new JSplitPane(
                JSplitPane.VERTICAL_SPLIT, tableScroll, stackScroll);
        splitPane.setResizeWeight(0.7);
        splitPane.setDividerSize(UIConstants.DIVIDER_SIZE);

        add(splitPane, "grow");
    }

    // ── Monitoring lifecycle ─────────────────────────────────

    private JButton monitoringButton(String label, Supplier<ControlAction> action) {
        class CommandModel extends DefaultButtonModel {
            private Control pressedState;
            private ControlAction pressedAction;

            @Override public void setPressed(boolean pressed) {
                if (pressed && !isPressed() && isEnabled()) {
                    pressedState = control;
                    pressedAction = action.get();
                } else if (!pressed && isPressed() && !canRelease()) {
                    setArmed(false);
                }
                super.setPressed(pressed);
                if (!pressed) {
                    pressedState = null;
                    pressedAction = null;
                }
            }

            void execute() {
                if (!canRelease()) return;
                switch (pressedAction) {
                    case START -> activateMonitoring();
                    case CANCEL_START -> cancelStart(control);
                    case STOP -> stopOnEngine(pressedState.target());
                }
            }

            private boolean canRelease() {
                return pressedState == control
                        || pressedAction == ControlAction.CANCEL_START && continuesStart(pressedState, control);
            }
        }
        JButton button = new JButton(label);
        CommandModel model = new CommandModel();
        button.setModel(model);
        button.addActionListener(e -> model.execute());
        return button;
    }

    private void setControl(Control next) {
        control = next;
        Phase phase = next.phase();
        toggleBtn.setText(switch (phase) {
            case LOOKING_UP, ACTIVATING -> "Cancel Start";
            case ACTIVE -> "Stop Monitoring";
            default -> "Start Monitoring";
        });
        toggleBtn.setEnabled(phase != Phase.STOPPING);
        boolean startRecovery = phase == Phase.START_UNCONFIRMED || phase == Phase.START_CANCELED;
        boolean stopAvailable = startRecovery || phase == Phase.STOP_UNCONFIRMED;
        retryStopBtn.setText(startRecovery ? "Stop this run" : "Retry stop");
        retryStopBtn.setEnabled(stopAvailable);
        retryStopBtn.setVisible(stopAvailable);
        refreshBtn.setEnabled(phase == Phase.ACTIVE);
    }

    public void activateMonitoring() {
        if (!SwingUtilities.isEventDispatchThread()) {
            Control expected = control;
            SwingUtilities.invokeLater(() -> {
                if (control == expected) activateMonitoring();
            });
            return;
        }
        Control previous = control;
        if (previous.phase() != Phase.IDLE && previous.phase() != Phase.START_UNCONFIRMED
                && previous.phase() != Phase.START_CANCELED && previous.phase() != Phase.STOP_UNCONFIRMED) return;

        Control lookup = new Control(Phase.LOOKING_UP, null, previous, new StartAttempt());
        setControl(lookup);
        memoryHistory.reset();
        setLastMemoryCaptureVisible(false);
        statusLabel.setText("Starting...");

        controls.execute(() -> {
            if (control != lookup) return;
            try {
                var servlet = servlets.get();
                MonitoringState state = requireState(servlet.getMonitoringState());
                SwingUtilities.invokeLater(() -> finishLookup(lookup, servlet, state));
            } catch (Exception e) {
                logger.error("Failed to read thread monitoring state", e);
                SwingUtilities.invokeLater(() -> {
                    if (control != lookup) return;
                    restoreBeforeLookup(previous);
                    if (previous.phase() == Phase.IDLE) {
                        statusLabel.setText("Monitoring could not start: " + e.getMessage());
                    }
                });
            }
        });
    }

    private void finishLookup(Control lookup, ThreadViewerServletInterface servlet, MonitoringState state) {
        if (control != lookup) return;
        Control previous = lookup.previous();
        if (previous.phase() == Phase.STOP_UNCONFIRMED && previous.target().id().equals(state.getRunId())) {
            // A timed-out Stop can still arrive. Do not reuse that run ID.
            restoreBeforeLookup(previous);
            return;
        }
        if ((previous.phase() == Phase.START_UNCONFIRMED || previous.phase() == Phase.START_CANCELED)
                && !previous.target().id().equals(state.getRunId())) {
            finishMonitoring(state.isActive());
            return;
        }
        MonitoringRun target = new MonitoringRun(servlet, state.getRunId());
        if (state.isActive()) {
            startPolling(target);
            return;
        }

        Control activation = new Control(Phase.ACTIVATING, target, previous, lookup.attempt());
        setControl(activation);
        controls.execute(() -> activateRun(activation));
    }

    private void activateRun(Control activation) {
        StartAttempt attempt = activation.attempt();
        if (control != activation
                || !attempt.dispatch.compareAndSet(ActivationDispatch.QUEUED, ActivationDispatch.DISPATCHED)) return;
        MonitoringRun target = activation.target();
        MonitoringState state = null;
        try {
            state = requireState(target.servlet().activateRun(target.id()));
        } catch (Exception failure) {
            if (control != activation && !isCanceledAttempt(control, attempt)) return;
            logger.warn("Engine did not confirm the monitoring start", failure);
            try {
                state = requireState(target.servlet().getMonitoringState());
            } catch (Exception reconciliationFailure) {
                logger.warn("Failed to reconcile the monitoring start", reconciliationFailure);
            }
        }

        MonitoringState result = state;
        SwingUtilities.invokeLater(() -> {
            attempt.result = result;
            if (isCanceledAttempt(control, attempt)) {
                updateCanceledStartStatus(target, result);
                return;
            }
            if (control != activation) return;
            if (result != null && result.isActiveRun(target.id())) {
                startPolling(target);
            } else if (result != null && !result.getRunId().equals(target.id())) {
                finishMonitoring(result.isActive());
            } else {
                showUnconfirmed(Phase.START_UNCONFIRMED, target);
            }
        });
    }

    private void cancelStart(Control expected) {
        if (expected.phase() == Phase.LOOKING_UP) {
            restoreBeforeLookup(expected.previous());
        } else if (expected.phase() == Phase.ACTIVATING) {
            if (cancelQueuedActivation(expected)) {
                Control previous = expected.previous();
                if (previous.target() != null && previous.target().id().equals(expected.target().id())) {
                    restoreBeforeLookup(previous);
                } else {
                    finishMonitoring(false);
                }
            } else {
                showCanceledStart(expected.target(), expected.attempt());
            }
        }
    }

    private static boolean continuesStart(Control previous, Control current) {
        return previous != null && previous.phase() == Phase.LOOKING_UP && current.phase() == Phase.ACTIVATING
                && previous.attempt() == current.attempt();
    }

    private static boolean isCanceledAttempt(Control state, StartAttempt attempt) {
        return state.phase() == Phase.START_CANCELED && state.attempt() == attempt;
    }

    private static boolean cancelQueuedActivation(Control activation) {
        return activation.attempt().dispatch.compareAndSet(ActivationDispatch.QUEUED, ActivationDispatch.CANCELED);
    }

    private void restoreBeforeLookup(Control previous) {
        if (previous.phase() == Phase.IDLE) {
            finishMonitoring(false);
        } else if (previous.phase() == Phase.START_CANCELED) {
            showCanceledStart(previous.target(), previous.attempt());
        } else {
            showUnconfirmed(previous.phase(), previous.target());
        }
    }

    public void deactivateMonitoring() {
        Control expected = control;
        if (!SwingUtilities.isEventDispatchThread()) {
            SwingUtilities.invokeLater(() -> deactivateMonitoring(expected));
        } else {
            deactivateMonitoring(expected);
        }
    }

    private void deactivateMonitoring(Control expected) {
        Control current = control;
        if (current != expected && !continuesStart(expected, current)) return;
        if (current.phase() == Phase.ACTIVE) {
            stopOnEngine(current.target());
        } else {
            cancelStart(current);
        }
    }

    private void stopLocalPolling() {
        stopPolling();
        refreshPending = false;
        memoryHistory.clearAllocationBaseline();
        setLastMemoryCaptureVisible(true);
        if (scheduler != null) {
            scheduler.shutdownNow();
            scheduler = null;
        }
    }

    private void stopOnEngine(MonitoringRun target) {
        if (target == null) return;
        Control stopping = new Control(Phase.STOPPING, target, null);
        setControl(stopping);
        stopLocalPolling();
        statusLabel.setText("Stopping monitoring on the engine…");
        controls.execute(() -> {
            if (control != stopping) return;
            MonitoringState state = null;
            try {
                state = requireState(target.servlet().deactivateRun(target.id()));
            } catch (Exception e) {
                logger.warn("Engine did not confirm the monitoring stop", e);
            }

            MonitoringState result = state;
            SwingUtilities.invokeLater(() -> {
                if (control != stopping) return;
                if (result == null || result.getRunId().equals(target.id())) {
                    showUnconfirmed(Phase.STOP_UNCONFIRMED, target);
                } else {
                    finishMonitoring(result.isActive());
                }
            });
        });
    }

    private static MonitoringState requireState(MonitoringState state) throws IOException {
        if (state == null || state.getRunId() == null || state.getRunId().isBlank()) {
            throw new IOException("The engine returned an invalid monitoring state.");
        }
        return state;
    }

    // ── Polling ──────────────────────────────────────────────

    private void startPolling(MonitoringRun target) {
        Control active = new Control(Phase.ACTIVE, target, null);
        scheduler = Executors.newSingleThreadScheduledExecutor(task -> {
            Thread worker = new Thread(task, "plugin-ThreadViewer-poller");
            worker.setDaemon(true);
            return worker;
        });
        setControl(active);
        statusLabel.setText("Waiting for first capture...");
        schedulePolls(scheduler, active, 0);
    }

    private void schedulePolls(ScheduledExecutorService sched, Control active, long initialDelay) {
        pollFuture = sched.scheduleWithFixedDelay(
                () -> fetchSnapshot(active), initialDelay, POLL_INTERVAL_SECONDS, TimeUnit.SECONDS);
    }

    private void stopPolling() {
        if (pollFuture != null) {
            pollFuture.cancel(false);
            pollFuture = null;
        }
    }

    void stopForSessionEnd() {
        endSession(false);
    }

    public void reset() {
        endSession(true);
    }

    private void endSession(boolean reset) {
        if (!SwingUtilities.isEventDispatchThread()) {
            try {
                SwingUtilities.invokeAndWait(() -> endSession(reset));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                logger.warn("Interrupted while closing the Thread Viewer session", e);
            } catch (InvocationTargetException e) {
                throw new IllegalStateException("Could not close the Thread Viewer session", e.getCause());
            }
            return;
        }

        Control closing = control;
        MonitoringRun target = switch (closing.phase()) {
            case LOOKING_UP -> closing.previous().target();
            case ACTIVATING -> cancelQueuedActivation(closing) ? closing.previous().target() : closing.target();
            default -> closing.target();
        };
        setControl(new Control(Phase.IDLE, null, null));
        stopLocalPolling();
        MonitoringState state = target == null ? null : retireBeforeSessionEnds(target);
        if (reset) {
            clearSessionDisplay();
        } else if (target != null && (state == null || state.getRunId().equals(target.id()))) {
            statusLabel.setText("The engine did not confirm the monitoring stop.");
        } else {
            showStopped(state != null && state.isActive());
        }
    }

    private MonitoringState retireBeforeSessionEnds(MonitoringRun target) {
        // The host revokes the session after the hook returns. Stop can retire
        // the ID while the activation request or its reply is still in flight.
        var stop = new FutureTask<>(() -> requireState(target.servlet().deactivateRun(target.id())));
        Thread worker = new Thread(stop, "plugin-ThreadViewer-session-stop");
        worker.setDaemon(true);
        worker.start();
        try {
            return stop.get(SESSION_STOP_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            logger.warn("Interrupted while waiting for the Thread Viewer session stop", e);
        } catch (ExecutionException | TimeoutException e) {
            logger.warn("Engine did not confirm the Thread Viewer session stop for run {}", target.id(), e);
        } finally {
            stop.cancel(true);
        }
        return null;
    }

    private void clearSessionDisplay() {
        lastSnapshot.set(null);
        memoryHistory.reset();
        heapLabel.setText("JVM heap —");
        heapTrend.setSamples(memoryHistory.heapSamples());
        tableModel.setThreads(List.of(), Map.of());
        channelCombo.setSelectedIndex(0);
        updateChannelFilter(new ThreadSnapshot());
        clearFilters();
        deadlockLabel.setText("");
        statusLabel.setText("Monitoring stopped.");
        exportBtn.setEnabled(false);
        stackArea.setText("Select a thread to view its stack trace.");
    }

    private void fetchSnapshot(Control active) {
        if (control != active) return;
        MonitoringRun target = active.target();
        try {
            MonitoringSnapshot capture = target.servlet().getRunSnapshot(target.id());
            MonitoringState state = requireState(capture == null ? null : capture.getState());
            boolean sameRun = state.isActiveRun(target.id());
            if (sameRun && capture.getSnapshot() == null) {
                throw new IOException("The server returned an empty thread snapshot.");
            }
            SwingUtilities.invokeLater(() -> {
                if (control != active) return;
                if (sameRun) {
                    updateUI(capture.getSnapshot());
                } else {
                    setControl(new Control(Phase.IDLE, null, null));
                    stopLocalPolling();
                    showStopped(state.isActive());
                }
            });
        } catch (Exception e) {
            logger.warn("Error fetching thread snapshot: {}", e.getMessage());
            SwingUtilities.invokeLater(() -> {
                if (control == active) statusLabel.setText("Error: " + e.getMessage());
            });
        }
    }

    // ── UI updates ───────────────────────────────────────────

    private void showCanceledStart(MonitoringRun target, StartAttempt attempt) {
        setControl(new Control(Phase.START_CANCELED, target, null, attempt));
        setLastMemoryCaptureVisible(true);
        updateCanceledStartStatus(target, attempt.result);
    }

    private void updateCanceledStartStatus(MonitoringRun target, MonitoringState result) {
        if (result != null && !result.getRunId().equals(target.id())) {
            finishMonitoring(result.isActive());
        } else {
            statusLabel.setText(result != null && result.isActive()
                    ? "Start canceled here. This run is active on the engine."
                    : "Start canceled here. The engine may still start this run.");
        }
    }

    private void showUnconfirmed(Phase phase, MonitoringRun target) {
        setControl(new Control(phase, target, null));
        setLastMemoryCaptureVisible(true);
        statusLabel.setText(phase == Phase.START_UNCONFIRMED
                ? "The engine has not confirmed the start. Start again or stop this run."
                : "Local polling stopped. The engine has not confirmed the stop.");
    }

    private void finishMonitoring(boolean replaced) {
        setControl(new Control(Phase.IDLE, null, null));
        setLastMemoryCaptureVisible(true);
        showStopped(replaced);
    }

    private void showStopped(boolean replaced) {
        if (replaced) {
            statusLabel.setText("Local polling stopped. A newer monitoring run is active on the engine.");
            return;
        }
        ThreadSnapshot snapshot = lastSnapshot.get();
        statusLabel.setText(snapshot == null ? "Monitoring stopped." :
                String.format("Monitoring stopped. (Last snapshot: %d threads)", snapshot.getTotalThreadCount()));
    }

    private void setLastMemoryCaptureVisible(boolean visible) {
        ThreadSnapshot snapshot = lastSnapshot.get();
        heapLabel.setText(visible && snapshot != null ? ThreadPresentation.heapSummary(snapshot) : "JVM heap —");
        heapTrend.setSamplesVisible(visible);
        tableModel.setAllocationRatesVisible(visible);
    }

    private void updateUI(ThreadSnapshot snapshot) {
        Long selectedId = selectedThreadId();
        lastSnapshot.set(snapshot);
        Map<Long, Double> allocationRates = memoryHistory.update(snapshot);
        heapLabel.setText(ThreadPresentation.heapSummary(snapshot));
        heapTrend.setSamples(memoryHistory.heapSamples());
        updatingThreads = true;
        try {
            tableModel.setThreads(snapshot.getThreads(), allocationRates);
            updateChannelFilter(snapshot);
            applyFilters();
            restoreThreadSelection(selectedId);
        } finally {
            updatingThreads = false;
        }

        statusLabel.setText(String.format("Threads: %d  |  Daemon: %d  |  Peak: %d",
                snapshot.getTotalThreadCount(), snapshot.getDaemonThreadCount(),
                snapshot.getPeakThreadCount()));
        deadlockLabel.setText(snapshot.isDeadlockDetected() ? "DEADLOCK DETECTED" : "");
        exportBtn.setEnabled(true);
    }

    private void updateChannelFilter(ThreadSnapshot snapshot) {
        updatingChannels = true;
        try {
            ChannelOption selected = (ChannelOption) channelCombo.getSelectedItem();
            channelCombo.removeAllItems();
            for (ChannelOption option : ThreadPresentation.channelOptions(snapshot, selected)) {
                channelCombo.addItem(option);
                if (selected != null && Objects.equals(selected.id, option.id)) {
                    channelCombo.setSelectedItem(option);
                }
            }
            channelCombo.setToolTipText(String.valueOf(channelCombo.getSelectedItem()));
        } finally { updatingChannels = false; }
    }

    // ── Filtering ────────────────────────────────────────────

    private void applyFilters() {
        if (updatingChannels) return;
        List<RowFilter<ThreadTableModel, Integer>> filters = new ArrayList<>();

        String query = searchField.getText().trim().toLowerCase(Locale.ROOT);
        if (!query.isEmpty()) {
            filters.add(new RowFilter<>() {
                @Override public boolean include(Entry<? extends ThreadTableModel, ? extends Integer> entry) {
                    ThreadInfo ti = tableModel.getThreadAt(entry.getIdentifier());
                    if (ti == null) return false;
                    return ThreadPresentation.matchesSearch(ti, query);
                }
            });
        }

        ChannelOption ch = (ChannelOption) channelCombo.getSelectedItem();
        channelCombo.setToolTipText(ch != null ? ch.toString() : null);
        if (ch != null && ch.id != null) {
            filters.add(new RowFilter<>() {
                @Override public boolean include(Entry<? extends ThreadTableModel, ? extends Integer> e) {
                    ThreadInfo ti = tableModel.getThreadAt(e.getIdentifier());
                    return ti != null && ch.id.equals(ti.getChannelId());
                }
            });
        }

        String association = (String) associationCombo.getSelectedItem();
        String associationKind = ThreadPresentation.associationKind(association);
        if (associationKind != null) {
            filters.add(new RowFilter<>() {
                @Override public boolean include(Entry<? extends ThreadTableModel, ? extends Integer> e) {
                    ThreadInfo ti = tableModel.getThreadAt(e.getIdentifier());
                    return ti != null && associationKind.equals(ti.getAssociationKind());
                }
            });
        }

        String cat = (String) categoryCombo.getSelectedItem();
        if (cat != null && !"All Categories".equals(cat)) {
            filters.add(new RowFilter<>() {
                @Override public boolean include(Entry<? extends ThreadTableModel, ? extends Integer> e) {
                    ThreadInfo ti = tableModel.getThreadAt(e.getIdentifier());
                    return ti != null && cat.equals(ti.getCategory());
                }
            });
        }

        String st = (String) stateCombo.getSelectedItem();
        if (st != null && !"All States".equals(st)) {
            filters.add(new RowFilter<>() {
                @Override public boolean include(Entry<? extends ThreadTableModel, ? extends Integer> e) {
                    ThreadInfo ti = tableModel.getThreadAt(e.getIdentifier());
                    return ti != null && st.equals(ti.getState());
                }
            });
        }

        sorter.setRowFilter(filters.isEmpty() ? null : RowFilter.andFilter(filters));
    }

    private void clearFilters() {
        updatingChannels = true;
        try {
            searchField.setText("");
            channelCombo.setSelectedIndex(0);
            categoryCombo.setSelectedIndex(0);
            stateCombo.setSelectedIndex(0);
            associationCombo.setSelectedIndex(0);
        } finally { updatingChannels = false; }
        applyFilters();
    }

    // ── Thread detail ────────────────────────────────────────

    private void onThreadSelected(ListSelectionEvent e) {
        if (updatingThreads || e.getValueIsAdjusting()) return;
        int viewRow = table.getSelectedRow();
        if (viewRow < 0) { stackArea.setText("Select a thread to view its stack trace."); return; }

        int modelRow = table.convertRowIndexToModel(viewRow);
        ThreadInfo ti = tableModel.getThreadAt(modelRow);
        if (ti == null) return;

        updateThreadDetail(ti, false);
    }

    private void updateThreadDetail(ThreadInfo thread, boolean preservePosition) {
        String detail = ThreadPresentation.detail(thread);
        if (detail.equals(stackArea.getText())) return;
        long revision = ++detailRevision;

        int caret = stackArea.getCaret().getDot();
        int anchor = stackArea.getCaret().getMark();
        JViewport viewport = stackArea.getParent() instanceof JViewport ? (JViewport) stackArea.getParent() : null;
        Point position = viewport != null ? viewport.getViewPosition() : null;
        stackArea.setText(detail);
        if (preservePosition) {
            int length = stackArea.getDocument().getLength();
            stackArea.setCaretPosition(Math.min(anchor, length));
            stackArea.moveCaretPosition(Math.min(caret, length));
            if (viewport != null) {
                restoreViewport(viewport, position);
                // DefaultCaret queues scroll-to-caret work. Restore after it,
                // unless another selection, snapshot or user caret move superseded this sample.
                SwingUtilities.invokeLater(() -> {
                    if (detailRevision == revision && Objects.equals(selectedThreadId(), thread.getThreadId())
                            && stackArea.getCaret().getDot() == Math.min(caret, length)
                            && stackArea.getCaret().getMark() == Math.min(anchor, length)) {
                        restoreViewport(viewport, position);
                    }
                });
            }
        } else {
            stackArea.setCaretPosition(0);
        }
    }

    private void restoreViewport(JViewport viewport, Point position) {
        viewport.doLayout();
        Dimension size = viewport.getViewSize();
        Dimension extent = viewport.getExtentSize();
        viewport.setViewPosition(new Point(
                Math.min(position.x, Math.max(0, size.width - extent.width)),
                Math.min(position.y, Math.max(0, size.height - extent.height))));
    }

    private Long selectedThreadId() {
        int selectedRow = table.getSelectedRow();
        if (selectedRow < 0) return null;
        ThreadInfo selected = tableModel.getThreadAt(table.convertRowIndexToModel(selectedRow));
        return selected != null ? selected.getThreadId() : null;
    }

    private void restoreThreadSelection(Long selectedId) {
        table.clearSelection();
        if (selectedId != null) {
            for (int row = 0; row < tableModel.getRowCount(); row++) {
                ThreadInfo thread = tableModel.getThreadAt(row);
                if (thread.getThreadId() == selectedId) {
                    int viewRow = table.convertRowIndexToView(row);
                    if (viewRow >= 0) {
                        table.setRowSelectionInterval(viewRow, viewRow);
                        updateThreadDetail(thread, true);
                    } else {
                        stackArea.setText("The selected thread is hidden by the current filters.");
                    }
                    return;
                }
            }
            stackArea.setText("The selected thread is no longer present in the latest snapshot.");
        } else {
            stackArea.setText("Select a thread to view its stack trace.");
        }
    }

    private void onRefresh(ActionEvent e) {
        ScheduledExecutorService sched = scheduler;
        Control active = control;
        if (active.phase() != Phase.ACTIVE || sched == null || refreshPending) return;
        refreshPending = true;
        stopPolling();
        sched.execute(() -> {
            fetchSnapshot(active);
            SwingUtilities.invokeLater(() -> {
                if (control == active) {
                    refreshPending = false;
                    schedulePolls(sched, active, POLL_INTERVAL_SECONDS);
                }
            });
        });
    }

    // ── Export ────────────────────────────────────────────────

    private void exportThreadDump() {
        ThreadSnapshot snapshot = lastSnapshot.get();
        if (snapshot == null || snapshot.getThreads() == null) {
            JOptionPane.showMessageDialog(this, "No thread data to export.",
                    "Thread Viewer", JOptionPane.WARNING_MESSAGE);
            return;
        }

        String timestamp = new SimpleDateFormat("yyyyMMdd_HHmmss").format(
                new Date(snapshot.getTimestamp()));
        String defaultName = "thread-dump-" + timestamp + ".txt";

        JFileChooser chooser = new JFileChooser();
        chooser.setSelectedFile(new File(defaultName));
        if (chooser.showSaveDialog(this) != JFileChooser.APPROVE_OPTION) {
            return;
        }

        File file = chooser.getSelectedFile();
        boolean replaceExisting = Files.exists(file.toPath());
        if (replaceExisting && JOptionPane.showConfirmDialog(this,
                "Replace the existing file?\n" + file.getAbsolutePath(), "Thread Viewer",
                JOptionPane.YES_NO_OPTION, JOptionPane.WARNING_MESSAGE) != JOptionPane.YES_OPTION) {
            return;
        }
        try {
            ThreadDumpExporter.save(file.toPath(), replaceExisting,
                    writer -> ThreadPresentation.writeDump(writer, snapshot));
            JOptionPane.showMessageDialog(this,
                    "Thread dump exported to:\n" + file.getAbsolutePath(),
                    "Thread Viewer", JOptionPane.INFORMATION_MESSAGE);
        } catch (IOException ex) {
            logger.error("Failed to export thread dump", ex);
            JOptionPane.showMessageDialog(this,
                    "Failed to export: " + ex.getMessage(),
                    "Thread Viewer", JOptionPane.ERROR_MESSAGE);
        }
    }

    // ── Table model ──────────────────────────────────────────

    private static class ThreadTableModel extends AbstractTableModel {
        private List<ThreadInfo> threads = List.of();
        private Map<Long, Double> allocationRates = Map.of();
        private boolean allocationRatesVisible = true;

        void setThreads(List<ThreadInfo> data, Map<Long, Double> allocationRates) {
            this.threads = data != null ? data : List.of();
            this.allocationRates = allocationRates;
            allocationRatesVisible = true;
            fireTableDataChanged();
        }

        void setAllocationRatesVisible(boolean visible) {
            if (allocationRatesVisible != visible) {
                allocationRatesVisible = visible;
                if (!allocationRates.isEmpty()) fireTableRowsUpdated(0, threads.size() - 1);
            }
        }

        ThreadInfo getThreadAt(int row) {
            if (row < 0 || row >= threads.size()) return null;
            return threads.get(row);
        }

        @Override public int getRowCount() { return threads.size(); }
        @Override public int getColumnCount() { return COLUMN_NAMES.length; }
        @Override public String getColumnName(int col) { return COLUMN_NAMES[col]; }

        @Override public Class<?> getColumnClass(int col) {
            return switch (col) {
                case ALLOCATION_COLUMN -> Double.class;
                case CPU_COLUMN, 5, 6 -> Long.class;
                default -> String.class;
            };
        }

        @Override public Object getValueAt(int row, int col) {
            ThreadInfo ti = getThreadAt(row);
            if (ti == null) return "";
            return switch (col) {
                case 0 -> ti.getName();
                case 1 -> ti.getState();
                case CPU_COLUMN -> ti.getCpuTimeNanos() >= 0 ? ti.getCpuTimeNanos() / 1_000_000 : null;
                case ALLOCATION_COLUMN -> allocationRatesVisible
                        ? allocationRates.getOrDefault(ti.getThreadId(), Double.NaN) : Double.NaN;
                case 4 -> ti.getCategory();
                case 5 -> ti.getBlockedCount();
                case 6 -> ti.getWaitedCount();
                case 7 -> ti.getChannelName() != null ? ti.getChannelName() : "";
                case 8 -> ti.getConnectorName() != null ? ti.getConnectorName() : "";
                case 9 -> ti.getRole() != null ? ti.getRole() : "";
                case 10 -> ThreadPresentation.associationLabel(ti.getAssociationKind());
                default -> "";
            };
        }
    }

    // ── State cell renderer ──────────────────────────────────

    private static class StateCellRenderer extends DefaultTableCellRenderer {
        private static final Color GREEN = new Color(0x00, 0x80, 0x00);
        private static final Color RED = new Color(0xCC, 0x00, 0x00);
        private static final Color ORANGE = new Color(0xCC, 0x88, 0x00);

        @Override
        public Component getTableCellRendererComponent(
                JTable table, Object value, boolean isSelected, boolean hasFocus, int row, int col) {
            Component c = super.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, col);
            if (!isSelected && value instanceof String state) {
                switch (state) {
                    case "RUNNABLE"      -> setForeground(GREEN);
                    case "BLOCKED"       -> setForeground(RED);
                    case "TIMED_WAITING" -> setForeground(ORANGE);
                    default              -> setForeground(table.getForeground());
                }
            }
            return c;
        }
    }
}
