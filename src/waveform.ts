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

export interface WaveformMeasurements {
    /** RMS amplitude normalized to full scale in [0, 1]. */
    rms: number;
    /** Peak-to-peak amplitude normalized to full scale in [0, 1]. */
    peakToPeak: number;
    /** Fundamental frequency estimated from rising crossings, or `null`. */
    frequencyHz: number | null;
}

/**
 * Measures the visible waveform window. Amplitude values are normalized to
 * the analyser's full scale, and the frequency is derived from the spacing
 * between the first and last rising midpoint crossings. Returns zero
 * amplitudes and a `null` frequency when the window is empty or silent.
 */
export function measureWaveform(
    data: Uint8Array,
    start: number,
    sampleCount: number,
    sampleRate: number,
): WaveformMeasurements {
    const begin = Math.min(data.length, Math.max(0, Math.round(start)));
    const end = Math.min(data.length, begin + Math.max(0, Math.round(sampleCount)));
    const count = end - begin;
    if (count === 0) {
        return { rms: 0, peakToPeak: 0, frequencyHz: null };
    }

    let sumSquares = 0;
    let min = 255;
    let max = 0;
    let crossings = 0;
    let firstCrossing = -1;
    let lastCrossing = -1;
    for (let i = begin; i < end; ++i) {
        const sample = data[i];
        const centered = (sample - MIDPOINT) / MIDPOINT;
        sumSquares += centered * centered;
        if (sample < min) {
            min = sample;
        }
        if (sample > max) {
            max = sample;
        }
        if (i > begin && data[i - 1] < MIDPOINT && sample >= MIDPOINT) {
            if (firstCrossing === -1) {
                firstCrossing = i;
            }
            lastCrossing = i;
            crossings += 1;
        }
    }

    const rms = Math.sqrt(sumSquares / count);
    const peakToPeak = (max - min) / 255;
    let frequencyHz: number | null = null;
    if (crossings >= 2 && sampleRate > 0 && lastCrossing > firstCrossing) {
        const spanSeconds = (lastCrossing - firstCrossing) / sampleRate;
        frequencyHz = (crossings - 1) / spanSeconds;
    }
    return { rms, peakToPeak, frequencyHz };
}

export function formatFrequency(hz: number | null): string {
    if (hz === null || !Number.isFinite(hz) || hz <= 0) {
        return "—";
    }
    if (hz >= 1000) {
        const kilohertz = hz / 1000;
        const text = kilohertz.toFixed(kilohertz >= 10 ? 1 : 2).replace(/\.?0+$/, "");
        return `${text} kHz`;
    }
    return `${Math.round(hz)} Hz`;
}
