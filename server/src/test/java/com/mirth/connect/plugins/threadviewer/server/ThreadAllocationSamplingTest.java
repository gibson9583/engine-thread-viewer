package com.mirth.connect.plugins.threadviewer.server;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.lang.management.ThreadMXBean;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;

class ThreadAllocationSamplingTest {
    @Test
    void readsOneBatchInSnapshotOrderAndPreservesJvmSentinels() {
        long[] threadIds = {23L, 11L, 17L};
        AtomicInteger reads = new AtomicInteger();
        ThreadMXBean bean = allocationBean((proxy, method, arguments) -> switch (method.getName()) {
            case "isThreadAllocatedMemorySupported", "isThreadAllocatedMemoryEnabled" -> true;
            case "getThreadAllocatedBytes" -> {
                assertArrayEquals(threadIds, (long[]) arguments[0]);
                reads.incrementAndGet();
                yield new long[]{0, -1, 4_294_967_296L};
            }
            default -> throw new AssertionError("Unexpected JVM operation: " + method.getName());
        });

        assertArrayEquals(new long[]{0, -1, 4_294_967_296L}, ThreadSnapshotService.readThreadAllocatedBytes(bean, threadIds));
        assertEquals(1, reads.get());
    }

    @Test
    void leavesDisabledAllocationMeasurementUntouched() {
        ThreadMXBean bean = allocationBean((proxy, method, arguments) -> switch (method.getName()) {
            case "isThreadAllocatedMemorySupported" -> true;
            case "isThreadAllocatedMemoryEnabled" -> false;
            default -> throw new AssertionError("Unexpected JVM operation: " + method.getName());
        });

        assertNull(ThreadSnapshotService.readThreadAllocatedBytes(bean, new long[]{23L}));
    }

    @Test
    void reportsUnavailableWhenTheJvmDoesNotExposeAllocationCounters() {
        ThreadMXBean standardBean = (ThreadMXBean) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[]{ThreadMXBean.class}, (proxy, method, arguments) -> {
                    throw new AssertionError("Unexpected JVM operation: " + method.getName());
                });
        ThreadMXBean unsupportedBean = allocationBean((proxy, method, arguments) -> {
            assertEquals("isThreadAllocatedMemorySupported", method.getName());
            return false;
        });
        assertNull(ThreadSnapshotService.readThreadAllocatedBytes(standardBean, new long[]{23L}));
        assertNull(ThreadSnapshotService.readThreadAllocatedBytes(unsupportedBean, new long[]{23L}));
    }

    @Test
    void keepsTheSnapshotAvailableWhenTheBatchReadFails() {
        ThreadMXBean bean = allocationBean((proxy, method, arguments) -> switch (method.getName()) {
            case "isThreadAllocatedMemorySupported", "isThreadAllocatedMemoryEnabled" -> true;
            case "getThreadAllocatedBytes" -> throw new SecurityException("Allocation counters denied");
            default -> throw new AssertionError("Unexpected JVM operation: " + method.getName());
        });

        assertNull(ThreadSnapshotService.readThreadAllocatedBytes(bean, new long[]{23L}));
    }

    private ThreadMXBean allocationBean(InvocationHandler handler) {
        return (ThreadMXBean) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[]{com.sun.management.ThreadMXBean.class}, handler);
    }
}
