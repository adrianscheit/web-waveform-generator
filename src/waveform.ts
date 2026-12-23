const MIDPOINT = 128;

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 16;
export const DEFAULT_ZOOM = 4;

/**
 * Number of analyser samples visible for the given zoom level.
 * A larger zoom shows a shorter time window (more detail at high frequencies).
 */
export function getVisibleSamples(fftSize: number, zoom: number): number {
    const clampedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
    return Math.max(2, Math.round(fftSize / clampedZoom));
}

export function formatTimeMs(ms: number): string {
    if (ms === 0) {
        return '0 ms';
    }
    if (ms >= 100) {
        return `${ms.toFixed(0)} ms`;
    }
    if (ms >= 10) {
        return `${ms.toFixed(1)} ms`;
    }
    return `${ms.toFixed(2)} ms`;
}

function findRisingEdge(data: Uint8Array, endIndex: number): number {
    for (let i = 1; i < endIndex; ++i) {
        if (data[i - 1] < MIDPOINT && data[i] >= MIDPOINT) {
            return i;
        }
    }
    return 0;
}

/**
 * Finds the first rising-edge crossing of the waveform midpoint so the
 * oscilloscope trace can start at a consistent phase between redraws.
 * Returns 0 when no rising edge is found (e.g. silence).
 */
export function findTriggerOffset(data: Uint8Array): number {
    return findRisingEdge(data, data.length);
}

/**
 * Returns the start index of a `sampleCount`-sample window inside `data` so
 * the trace never wraps past the end of the analyser buffer. The window starts
 * on the first rising-edge crossing that leaves enough samples after it, and
 * falls back to the most recent window (or 0) when no crossing fits. Wrapping
 * back to index 0 would jump backwards in time and draw a vertical break in
 * the waveform.
 */
export function findTriggeredWindowStart(data: Uint8Array, sampleCount: number): number {
    const windowSize = Math.min(Math.max(1, Math.round(sampleCount)), data.length);
    const lastStart = data.length - windowSize;
    if (lastStart <= 0) {
        return 0;
    }
    const offset = findRisingEdge(data, lastStart + 1);
    return offset > 0 ? offset : lastStart;
}
