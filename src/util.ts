export function clamp(value: number, min: number, max: number): number {
    if (Number.isNaN(value)) {
        return min;
    }
    return Math.min(max, Math.max(min, value));
}

/**
 * Parses a numeric input value and clamps it to [min, max].
 * Returns `fallback` when the value is not a finite number.
 */
export function parseClamped(value: string, min: number, max: number, fallback: number): number {
    const parsed = Number.parseFloat(value);
    if (!Number.isFinite(parsed)) {
        return fallback;
    }
    return clamp(parsed, min, max);
}

export function formatGainPercent(gain: number): string {
    return `${Math.round(gain * 100)}%`;
}
