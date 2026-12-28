export type AudioIssueKind = 'unsupported' | 'blocked' | 'no-device' | 'unknown';

export interface AudioIssue {
    kind: AudioIssueKind;
    detail?: string;
}

function getErrorName(error: unknown): string {
    if (typeof error === 'object' && error !== null && 'name' in error) {
        const name = (error as { name?: unknown }).name;
        if (typeof name === 'string') {
            return name;
        }
    }
    return '';
}

function getErrorMessage(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }
    if (typeof error === 'object' && error !== null && 'message' in error) {
        const message = (error as { message?: unknown }).message;
        if (typeof message === 'string') {
            return message;
        }
    }
    if (typeof error === 'string') {
        return error;
    }
    return String(error ?? '');
}

/**
 * Maps a thrown Web Audio error to a coarse issue kind so the UI can show a
 * meaningful notice instead of a raw browser error.
 */
export function classifyAudioError(error: unknown): AudioIssue {
    const name = getErrorName(error);
    const message = getErrorMessage(error);
    const detail = message || undefined;

    if (name === 'NotAllowedError' || name === 'SecurityError' || /not allowed|permission|user gesture/i.test(message)) {
        return { kind: 'blocked', detail };
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || /no (audio )?(output )?device/i.test(message)) {
        return { kind: 'no-device', detail };
    }
    if (name === 'NotSupportedError' || /not supported/i.test(message)) {
        return { kind: 'unsupported', detail };
    }
    return { kind: 'unknown', detail };
}

export function audioIssueMessage(issue: AudioIssue): string {
    switch (issue.kind) {
        case 'unsupported':
            return 'This browser does not support the Web Audio API, so sound cannot be generated.';
        case 'blocked':
            return 'Your browser blocked audio playback. Adjust a control or toggle HOLD again to allow it.';
        case 'no-device':
            return 'No audio output device was found. Connect speakers or headphones and try again.';
        case 'unknown':
            return issue.detail
                ? `Audio could not be started: ${issue.detail}`
                : 'Audio could not be started for an unknown reason.';
    }
}
