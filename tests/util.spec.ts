import { describe, expect, test } from "bun:test";
import { clamp, effectiveGain, formatGainPercent, parseClamped, parseOptionalClamped } from "../src/util";

describe("clamp", () => {
    test("clamps values to the given range", () => {
        expect(clamp(5, 0, 10)).toBe(5);
        expect(clamp(-1, 0, 10)).toBe(0);
        expect(clamp(42, 0, 10)).toBe(10);
    });

    test("returns the minimum for NaN", () => {
        expect(clamp(Number.NaN, 1, 10)).toBe(1);
    });
});

describe("parseClamped", () => {
    test("parses and clamps numeric strings", () => {
        expect(parseClamped("432", 1, 50000, 440)).toBe(432);
        expect(parseClamped("0", 1, 50000, 440)).toBe(1);
        expect(parseClamped("999999", 1, 50000, 440)).toBe(50000);
    });

    test("returns the fallback for invalid input", () => {
        expect(parseClamped("", 1, 50000, 440)).toBe(440);
        expect(parseClamped("abc", 1, 50000, 440)).toBe(440);
    });
});

describe("parseOptionalClamped", () => {
    test("parses and clamps numeric strings", () => {
        expect(parseOptionalClamped("432", 1, 50000)).toBe(432);
        expect(parseOptionalClamped("0", 1, 50000)).toBe(1);
        expect(parseOptionalClamped("999999", 1, 50000)).toBe(50000);
    });

    test("returns null for empty or invalid input", () => {
        expect(parseOptionalClamped("", 0, 100)).toBeNull();
        expect(parseOptionalClamped("   ", 0, 100)).toBeNull();
        expect(parseOptionalClamped("abc", 0, 100)).toBeNull();
        expect(parseOptionalClamped("Infinity", 0, 100)).toBeNull();
    });
});

describe("formatGainPercent", () => {
    test("formats a gain multiplier as a percentage", () => {
        expect(formatGainPercent(0.5)).toBe("50%");
        expect(formatGainPercent(1.25)).toBe("125%");
        expect(formatGainPercent(0)).toBe("0%");
    });
});

describe("effectiveGain", () => {
    test("mutes held generators and keeps the gain otherwise", () => {
        expect(effectiveGain(0.75, false)).toBe(0.75);
        expect(effectiveGain(0.75, true)).toBe(0);
        expect(effectiveGain(0, false)).toBe(0);
    });
});
