import { describe, expect, test } from "bun:test";
import { findTriggerOffset, formatTimeMs, getVisibleSamples, MAX_ZOOM, MIN_ZOOM } from "../src/waveform";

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
