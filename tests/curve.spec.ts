import { describe, expect, test } from "bun:test";
import { computeCurve, DEFAULT_CURVE_SIZE } from "../src/curve";

describe("computeCurve", () => {
    test("produces a linear identity curve at 50 / 50", () => {
        const curve = computeCurve(50, 50);

        expect(curve).toHaveLength(DEFAULT_CURVE_SIZE);
        for (let i = 0; i < curve.length; ++i) {
            const expected = (i / (curve.length - 1)) * 2 - 1;
            expect(curve[i]).toBeCloseTo(expected, 5);
        }
    });

    test("keeps every sample within [-1, 1] for extreme shift values", () => {
        for (const shift of [0, 100]) {
            const curve = computeCurve(50, shift);
            for (const value of curve) {
                expect(value).toBeGreaterThanOrEqual(-1);
                expect(value).toBeLessThanOrEqual(1);
            }
        }
    });

    test("clamps slope and shift percentages to the 0..100 range", () => {
        const below = computeCurve(-25, -10);
        const clampLow = computeCurve(0, 0);
        const above = computeCurve(250, 999);
        const clampHigh = computeCurve(100, 100);

        expect(Array.from(below)).toEqual(Array.from(clampLow));
        expect(Array.from(above)).toEqual(Array.from(clampHigh));
    });

    test("mutates and returns a provided curve buffer", () => {
        const buffer = new Float32Array(11);
        const result = computeCurve(50, 50, buffer);

        expect(result).toBe(buffer);
        expect(buffer[0]).toBeCloseTo(-1, 5);
        expect(buffer[5]).toBeCloseTo(0, 5);
        expect(buffer[10]).toBeCloseTo(1, 5);
    });

    test("produces finite values for NaN percentages", () => {
        const curve = computeCurve(Number.NaN, Number.NaN);

        for (const value of curve) {
            expect(Number.isFinite(value)).toBe(true);
            expect(value).toBeGreaterThanOrEqual(-1);
            expect(value).toBeLessThanOrEqual(1);
        }
    });

    test("increasing slope steepens a sine-like transition", () => {
        const gentle = computeCurve(25, 50);
        const steep = computeCurve(75, 50);
        const mid = 75; // 75% position -> x = 0.5

        expect(gentle[mid]).toBeGreaterThan(0);
        expect(steep[mid]).toBeGreaterThan(gentle[mid]);
    });
});
