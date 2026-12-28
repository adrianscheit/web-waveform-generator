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

/**
 * Parses a numeric input value and clamps it to [min, max].
 * Returns `null` when the input is empty or not a finite number, so live
 * input handlers can leave partial values alone while the user is typing.
 */
export function parseOptionalClamped(value: string, min: number, max: number): number | null {
    if (value.trim() === "") {
        return null;
    }
    const parsed = Number.parseFloat(value);
    if (!Number.isFinite(parsed)) {
        return null;
    }
    return clamp(parsed, min, max);
}

export function formatGainPercent(gain: number): string {
    return `${Math.round(gain * 100)}%`;
}

/**
 * Returns the audible gain for a generator. Held generators keep their
 * settings in the UI but are muted.
 */
export function effectiveGain(gain: number, held: boolean): number {
    return held ? 0 : gain;
}
