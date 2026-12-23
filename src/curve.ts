export const DEFAULT_CURVE_SIZE = 101;

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/**
 * Computes a WaveShaper transfer curve.
 *
 * `slopePercentage` and `shiftPercentage` are in the [0, 100] range.
 * A slope of 50 and shift of 50 produce a linear (identity) curve.
 * The supplied `curve` array is mutated in place when provided.
 */
export function computeCurve(
    slopePercentage: number,
    shiftPercentage: number,
    curve: Float32Array<ArrayBuffer> = new Float32Array(DEFAULT_CURVE_SIZE),
): Float32Array<ArrayBuffer> {
    const size = curve.length;
    const slope = (clamp(slopePercentage, 0, 100) - 50) / 50; // [-1, 1]
    const shift = (clamp(shiftPercentage, 0, 100) - 50) / 50; // [-1, 1]
    const exponent = slope >= 0 ? 1 - slope : 1 / (1 + slope);
    const lastIndex = Math.max(size - 1, 1);

    for (let i = 0; i < size; ++i) {
        const x = (i / lastIndex) * 2 - 1 + shift; // [-1, 1] + shift
        const y = Math.pow(Math.abs(x), exponent);
        curve[i] = clamp(y * (x < 0 ? -1 : 1), -1, 1);
    }

    return curve;
}
