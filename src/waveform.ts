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

/**
 * Finds the first rising-edge crossing of the waveform midpoint so the
 * oscilloscope trace can start at a consistent phase between redraws.
 * Returns 0 when no rising edge is found (e.g. silence).
 */
export function findTriggerOffset(data: Uint8Array): number {
    for (let i = 1; i < data.length; ++i) {
        if (data[i - 1] < MIDPOINT && data[i] >= MIDPOINT) {
            return i;
        }
    }
    return 0;
}
