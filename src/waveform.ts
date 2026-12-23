const MIDPOINT = 128;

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
