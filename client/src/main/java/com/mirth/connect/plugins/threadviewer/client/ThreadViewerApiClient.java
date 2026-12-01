package com.mirth.connect.plugins.threadviewer.client;

import com.mirth.connect.client.ui.PlatformUI;
import com.mirth.connect.plugins.threadviewer.shared.ThreadViewerServletInterface;

/**
 * Client-side API calls for the Thread Viewer.
 *
 * ──────────────────────────────────────────────────────────────
 *  TARGET OIE VERSION: 4.6.0
 *
 *  Uses the servlet pattern introduced in 3.4.0:
 *    mirthClient.getServlet(ThreadViewerServletInterface.class)
 *
 *  When upgrading, verify:
 *    - PlatformUI.MIRTH_FRAME.mirthClient  (Client reference)
 *    - Client.getServlet()                 (servlet dispatch)
 * ──────────────────────────────────────────────────────────────
 */
public final class ThreadViewerApiClient {

    private ThreadViewerApiClient() {}

    static ThreadViewerServletInterface getServlet() {
        return PlatformUI.MIRTH_FRAME.mirthClient
                .getServlet(ThreadViewerServletInterface.class);
    }
}
