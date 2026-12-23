import { describe, expect, test } from "bun:test";
import {
    findTriggerOffset,
    findTriggeredWindowStart,
    formatFrequency,
    formatTimeMs,
    getVisibleSamples,
    measureWaveform,
    MAX_ZOOM,
    MIN_ZOOM,
} from "../src/waveform";

describe("findTriggerOffset", () => {
    test("finds the first rising crossing of the midpoint", () => {
        expect(findTriggerOffset(new Uint8Array([128, 127, 128, 200]))).toBe(2);
    });

    test("ignores falling crossings", () => {
        expect(findTriggerOffset(new Uint8Array([200, 128, 64, 128, 200]))).toBe(3);
    });

    test("returns 0 when there is no rising crossing", () => {
        expect(findTriggerOffset(new Uint8Array([128, 128, 128]))).toBe(0);
        expect(findTriggerOffset(new Uint8Array([200, 180, 64]))).toBe(0);
    });

    test("handles empty data", () => {
        expect(findTriggerOffset(new Uint8Array([]))).toBe(0);
    });
});

describe("findTriggeredWindowStart", () => {
    test("starts on the first rising crossing when a full window fits after it", () => {
        const data = new Uint8Array([128, 127, 128, 200, 128, 127, 128, 200]);

        expect(findTriggeredWindowStart(data, 4)).toBe(2);
    });

    test("skips crossings that would make the window overflow the buffer", () => {
        const data = new Uint8Array([128, 128, 128, 127, 128, 200, 128, 128]);
        // The first rising edge is at index 4, but only 4 samples remain, so a
        // 6-sample window cannot start there.
        expect(findTriggeredWindowStart(data, 6)).toBe(2);
    });

    test("shows the untriggered buffer when the window is the whole buffer", () => {
        const data = new Uint8Array([128, 127, 128, 200]);

        expect(findTriggeredWindowStart(data, 4)).toBe(0);
    });

    test("never selects a window that extends past the end of the buffer", () => {
        const data = new Uint8Array([128, 127, 128, 200, 128, 127, 128, 200]);

        for (const sampleCount of [1, 2, 3, 4, 5, 8, 16]) {
            const start = findTriggeredWindowStart(data, sampleCount);
            const windowSize = Math.min(sampleCount, data.length);
            expect(start).toBeGreaterThanOrEqual(0);
            expect(start + windowSize).toBeLessThanOrEqual(data.length);
        }
    });

    test("handles empty data", () => {
        expect(findTriggeredWindowStart(new Uint8Array([]), 4)).toBe(0);
    });
});

describe("getVisibleSamples", () => {
    test("scales the visible window inversely with zoom", () => {
        expect(getVisibleSamples(2048, 1)).toBe(2048);
        expect(getVisibleSamples(2048, 4)).toBe(512);
        expect(getVisibleSamples(2048, 16)).toBe(128);
    });

    test("clamps zoom to the supported range", () => {
        expect(getVisibleSamples(2048, 0)).toBe(2048);
        expect(getVisibleSamples(2048, 1000)).toBe(128);
        expect(getVisibleSamples(2048, MIN_ZOOM)).toBe(2048);
        expect(getVisibleSamples(2048, MAX_ZOOM)).toBe(128);
    });
});

describe("formatTimeMs", () => {
    test("uses adaptive precision", () => {
        expect(formatTimeMs(0)).toBe("0 ms");
        expect(formatTimeMs(0.42)).toBe("0.42 ms");
        expect(formatTimeMs(10.67)).toBe("10.7 ms");
        expect(formatTimeMs(123.4)).toBe("123 ms");
    });
});

describe("measureWaveform", () => {
    test("reports zero amplitudes and no frequency for silence", () => {
        const measurements = measureWaveform(new Uint8Array(64).fill(128), 0, 64, 48000);

        expect(measurements.rms).toBe(0);
        expect(measurements.peakToPeak).toBe(0);
        expect(measurements.frequencyHz).toBeNull();
    });

    test("estimates the frequency and amplitude of a sine wave", () => {
        const sampleRate = 40000;
        const frequency = 1000; // 40 samples per period
        const data = new Uint8Array(400);
        for (let i = 0; i < data.length; ++i) {
            const value = Math.sin((2 * Math.PI * frequency * i) / sampleRate);
            data[i] = Math.round(128 + 127 * value);
        }

        const measurements = measureWaveform(data, 0, data.length, sampleRate);

        expect(measurements.frequencyHz).toBeCloseTo(frequency, 0);
        expect(measurements.peakToPeak).toBeCloseTo(254 / 255, 1);
        expect(measurements.rms).toBeGreaterThan(0.6);
        expect(measurements.rms).toBeLessThan(0.8);
    });

    test("handles empty and out-of-range windows", () => {
        const data = new Uint8Array([128, 200, 128]);

        expect(measureWaveform(data, 0, 0, 48000)).toEqual({ rms: 0, peakToPeak: 0, frequencyHz: null });
        expect(measureWaveform(new Uint8Array([]), 0, 10, 48000)).toEqual({
            rms: 0,
            peakToPeak: 0,
            frequencyHz: null,
        });
        expect(measureWaveform(data, 999, 10, 48000).peakToPeak).toBe(0);
    });

    test("returns null frequency when fewer than two crossings fit", () => {
        const data = new Uint8Array([128, 127, 128, 200, 128]);

        expect(measureWaveform(data, 0, data.length, 48000).frequencyHz).toBeNull();
    });
});

describe("formatFrequency", () => {
    test("formats hertz and kilohertz values", () => {
        expect(formatFrequency(432)).toBe("432 Hz");
        expect(formatFrequency(999.4)).toBe("999 Hz");
        expect(formatFrequency(1000)).toBe("1 kHz");
        expect(formatFrequency(1500)).toBe("1.5 kHz");
        expect(formatFrequency(12000)).toBe("12 kHz");
        expect(formatFrequency(12345)).toBe("12.3 kHz");
    });

    test("returns a dash for missing or invalid frequencies", () => {
        expect(formatFrequency(null)).toBe("—");
        expect(formatFrequency(0)).toBe("—");
        expect(formatFrequency(-5)).toBe("—");
        expect(formatFrequency(Number.NaN)).toBe("—");
    });
});
