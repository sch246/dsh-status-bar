/**
 * Live throughput from official Client transient chunks. Attempt identity resets
 * estimation across retries; settled history never represents active generation.
 * Chunk timestamps drive block-aware EWMA estimates and exact usage averages.
 */
import type { SessionEventSource } from '@deepseek-ai/dsh-api-session-controller/client';
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots';
/** Approximate text characters represented by one token (dsh-live-stats default). */
export declare const CHARS_PER_TOKEN = 4;
/** Fixed framing tokens charged per content block (structure the tokenizer prices). */
export declare const BLOCK_OVERHEAD = 4;
/**
 * Minimum inter-chunk interval for the estimated branch's instant rate.
 * Providers flush bursts (tool-call arguments, batched deltas) with dt≈0,
 * so a raw dt would report absurd rates; burst deltas are treated as spaced
 * at this floor instead. 20 ms bounds a burst to the real generation
 * envelope (measured: ≤ ~360 tok/s on real sessions) while genuine
 * high-speed streaming still reads through.
 */
export declare const MIN_DT_MS = 20;
/** Minimum window span for the exact (provider-reported) branch's average. */
export declare const MIN_SPAN_MS = 250;
/**
 * EWMA weight of the newest instant rate (0..1); higher = more responsive.
 * 0.6 keeps the figure snappy (≈2 chunks to a 90% step) while the instant
 * rate's dt floor still damps burst noise.
 */
export declare const EWMA_ALPHA = 0.6;
declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface SessionStandardProps {
        /** Current attempt throughput; zero when no attempt is streaming. */
        useStatusBarLiveRate: SnapshotSelectorHook<number>;
    }
}
/**
 * Project official transient chunks into a per-Session observable rate.
 * @param feed - the retained Session's authoritative event window.
 * @returns a lazy source whose subscribers are owned by the official feed.
 */
export declare function createLiveRateSource(feed: SessionEventSource): {
    subscribe: (listener: () => void) => () => void;
    getSnapshot: () => number;
};
