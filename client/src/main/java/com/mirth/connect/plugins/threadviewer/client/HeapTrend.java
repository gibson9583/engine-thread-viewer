package com.mirth.connect.plugins.threadviewer.client;

import java.awt.Dimension;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.math.BigDecimal;
import java.util.List;
import java.util.LongSummaryStatistics;
import java.util.Objects;

import javax.swing.JLabel;

import com.mirth.connect.plugins.threadviewer.client.ThreadMemoryHistory.HeapSample;

final class HeapTrend extends JLabel {
    private static final String SCALE = "Scale runs from zero to the largest committed or used heap shown.";
    private List<HeapSample> samples = List.of();

    HeapTrend() {
        setPreferredSize(new Dimension(112, 19));
        setVisible(false);
        setToolTipText("Used heap over the last five minutes. " + SCALE);
        getAccessibleContext().setAccessibleName("Recent used heap");
        getAccessibleContext().setAccessibleDescription(describeSamples());
    }

    void setSamples(List<HeapSample> samples) {
        this.samples = samples;
        getAccessibleContext().setAccessibleDescription(describeSamples());
        setSamplesVisible(true);
        repaint();
    }

    private String describeSamples() {
        List<Long> used = samples.stream().map(HeapSample::usedBytes).filter(Objects::nonNull).toList();
        if (used.isEmpty()) return "No used heap readings.";
        long span = samples.get(samples.size() - 1).uptimeMillis() - samples.get(0).uptimeMillis();
        if (samples.size() == 1) return "One used heap reading of " + ThreadPresentation.heapSize(used.get(0)) + ". " + SCALE;

        String seconds = BigDecimal.valueOf(span, 3).stripTrailingZeros().toPlainString();
        String duration = seconds + (span == 1000 ? " second" : " seconds");
        LongSummaryStatistics range = used.stream().mapToLong(Long::longValue).summaryStatistics();
        String summary = "Over " + duration + ", used heap ";
        if (used.size() == 1) {
            summary += "had one reading of " + ThreadPresentation.heapSize(used.get(0)) + ".";
        } else if (range.getMin() == range.getMax()) {
            summary += "stayed at " + ThreadPresentation.heapSize(range.getMin()) + ".";
        } else {
            summary += "went from " + ThreadPresentation.heapSize(used.get(0)) + " to "
                    + ThreadPresentation.heapSize(used.get(used.size() - 1)) + ". Range "
                    + ThreadPresentation.heapSize(range.getMin()) + " to " + ThreadPresentation.heapSize(range.getMax()) + ".";
        }
        if (used.size() < samples.size()) summary += " Some readings are unavailable.";
        return summary + " " + SCALE;
    }

    void setSamplesVisible(boolean visible) {
        setVisible(visible && samples.stream().anyMatch(sample -> sample.usedBytes() != null));
    }

    @Override
    protected void paintComponent(Graphics graphics) {
        super.paintComponent(graphics);
        if (samples.isEmpty() || getWidth() < 5 || getHeight() < 5) return;

        Graphics2D chart = (Graphics2D) graphics.create();
        try {
            chart.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            chart.setColor(getForeground());
            int right = getWidth() - 3;
            int bottom = getHeight() - 3;
            long firstUptime = samples.get(0).uptimeMillis();
            long elapsed = samples.get(samples.size() - 1).uptimeMillis() - firstUptime;
            double upperBound = 1;
            for (HeapSample sample : samples) {
                if (sample.usedBytes() != null) upperBound = Math.max(upperBound, sample.usedBytes());
                if (sample.committedBytes() != null) upperBound = Math.max(upperBound, sample.committedBytes());
            }

            int previousX = -1;
            int previousY = 0;
            for (HeapSample sample : samples) {
                if (sample.usedBytes() == null) {
                    previousX = -1;
                    continue;
                }
                int x = elapsed == 0 ? right : 2 + (int) Math.round((right - 2.0)
                        * (sample.uptimeMillis() - firstUptime) / elapsed);
                int y = bottom - (int) Math.round((bottom - 2.0) * sample.usedBytes() / upperBound);
                if (previousX >= 0) chart.drawLine(previousX, previousY, x, y);
                chart.fillOval(x - 1, y - 1, 3, 3);
                previousX = x;
                previousY = y;
            }
        } finally {
            chart.dispose();
        }
    }
}
