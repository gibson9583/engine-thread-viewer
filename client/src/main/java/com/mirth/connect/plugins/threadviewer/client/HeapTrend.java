package com.mirth.connect.plugins.threadviewer.client;

import java.awt.Dimension;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.util.List;

import javax.swing.JLabel;

import com.mirth.connect.plugins.threadviewer.client.ThreadMemoryHistory.HeapSample;

final class HeapTrend extends JLabel {
    private List<HeapSample> samples = List.of();

    HeapTrend() {
        setPreferredSize(new Dimension(112, 19));
        setVisible(false);
        String description = "Used heap over the last five minutes. Scale runs from zero to the largest committed or used heap shown.";
        setToolTipText(description);
        getAccessibleContext().setAccessibleName("Recent used heap");
        getAccessibleContext().setAccessibleDescription(description);
    }

    void setSamples(List<HeapSample> samples) {
        this.samples = samples;
        setSamplesVisible(true);
        repaint();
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
