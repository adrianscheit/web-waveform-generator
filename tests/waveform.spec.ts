import { describe, expect, test } from "bun:test";
import { findTriggerOffset } from "../src/waveform";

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
