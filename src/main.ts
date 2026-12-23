import { audioIssueMessage, classifyAudioError, type AudioIssue } from "./audio-errors";
import { Channels } from "./channels";

type AudioContextConstructor = typeof AudioContext;

const NOTICE_ROLES = { info: 'status', warning: 'status', error: 'alert' } as const;
type NoticeKind = keyof typeof NOTICE_ROLES;

function requireElement<T extends HTMLElement>(id: string): T {
    const element = document.getElementById(id);
    if (!element) {
        throw new Error(`Missing element #${id}`);
    }
    return element as T;
}

function getAudioContextConstructor(): AudioContextConstructor | undefined {
    const w = window as typeof window & { webkitAudioContext?: AudioContextConstructor };
    return w.AudioContext ?? w.webkitAudioContext;
}

function getContextState(context: AudioContext): AudioContextState {
    return context.state;
}

const noticesElement = requireElement<HTMLElement>('notices');
const statusElement = requireElement<HTMLElement>('info');
const channelsElement = requireElement<HTMLElement>('channels');
const startButton = requireElement<HTMLButtonElement>('start');
const pauseButton = requireElement<HTMLButtonElement>('pause');

let audioContext: AudioContext | null = null;
let channels: Channels | null = null;
let pausedByUser = false;
let animationFrameId: number | null = null;

function findNotice(code: string): HTMLElement | null {
    for (const child of Array.from(noticesElement.children)) {
        if (child instanceof HTMLElement && child.dataset.code === code) {
            return child;
        }
    }
    return null;
}

function showNotice(kind: NoticeKind, message: string, code?: string): void {
    const existing = code ? findNotice(code) : null;
    if (existing) {
        existing.className = `notice notice--${kind}`;
        existing.setAttribute('role', NOTICE_ROLES[kind]);
        existing.textContent = message;
        existing.dataset.kind = kind;
        return;
    }
    const notice = document.createElement('p');
    notice.className = `notice notice--${kind}`;
    notice.setAttribute('role', NOTICE_ROLES[kind]);
    notice.textContent = message;
    notice.dataset.kind = kind;
    if (code) {
        notice.dataset.code = code;
    }
    noticesElement.appendChild(notice);
}

function clearNotice(code: string): void {
    findNotice(code)?.remove();
}

function clearNoticesByKind(kind: NoticeKind): void {
    for (const child of Array.from(noticesElement.children)) {
        if (child instanceof HTMLElement && child.dataset.kind === kind) {
            child.remove();
        }
    }
}

function showIssue(issue: AudioIssue): void {
    showNotice('error', audioIssueMessage(issue), `audio-${issue.kind}`);
}

function updateStatus(): void {
    if (!audioContext) {
        statusElement.textContent = 'Audio is off. Press "Start audio" to begin.';
        return;
    }
    const state = pausedByUser ? 'paused' : audioContext.state;
    statusElement.textContent = `State: ${state} · Sample rate: ${audioContext.sampleRate} Hz · Output channels: ${audioContext.destination.channelCount}`;
}

async function checkAudioOutputDevices(): Promise<void> {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices || typeof mediaDevices.enumerateDevices !== 'function') {
        return;
    }
    try {
        const devices = await mediaDevices.enumerateDevices();
        if (devices.length === 0) {
            return;
        }
        const hasOutput = devices.some((device) => device.kind === 'audiooutput');
        if (hasOutput) {
            clearNotice('audio-no-device');
        } else {
            showNotice('warning', audioIssueMessage({ kind: 'no-device' }), 'audio-no-device');
        }
    } catch {
        // Device enumeration is best-effort and may be denied.
    }
}

function drawFrame(): void {
    if (channels) {
        for (const channel of channels.channels) {
            channel.drawAnalyser();
        }
    }
    animationFrameId = requestAnimationFrame(drawFrame);
}

function stopDrawing(): void {
    if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
    }
}

function handleStateChange(): void {
    if (!audioContext) {
        return;
    }
    updateStatus();
    if (audioContext.state === 'suspended') {
        if (!pausedByUser) {
            showNotice('warning', 'Audio playback was suspended by the browser. Press "Resume" to continue.', 'audio-suspended');
        }
        pauseButton.textContent = 'Resume';
        pauseButton.setAttribute('aria-pressed', 'true');
    } else if (audioContext.state === 'running') {
        clearNotice('audio-suspended');
        clearNotice('audio-blocked');
        pauseButton.textContent = 'Pause';
        pauseButton.setAttribute('aria-pressed', 'false');
    }
}

async function startAudio(): Promise<void> {
    if (audioContext) {
        return;
    }
    const AudioContextClass = getAudioContextConstructor();
    if (!AudioContextClass) {
        showIssue({ kind: 'unsupported' });
        startButton.disabled = true;
        return;
    }
    startButton.disabled = true;
    clearNoticesByKind('error');
    try {
        const context = new AudioContextClass({ latencyHint: 'interactive' });
        audioContext = context;
        context.addEventListener('statechange', handleStateChange);
        if (context.state !== 'running') {
            await context.resume();
        }
        if (context.state !== 'running') {
            context.removeEventListener('statechange', handleStateChange);
            void context.close().catch(() => undefined);
            audioContext = null;
            showIssue({ kind: 'blocked' });
            startButton.disabled = false;
            updateStatus();
            return;
        }
        channels = new Channels(context);
        channelsElement.replaceChildren(channels.element);
        pausedByUser = false;
        startButton.hidden = true;
        pauseButton.disabled = false;
        pauseButton.textContent = 'Pause';
        pauseButton.setAttribute('aria-pressed', 'false');
        updateStatus();
        void checkAudioOutputDevices();
        drawFrame();
    } catch (error) {
        audioContext?.removeEventListener('statechange', handleStateChange);
        void audioContext?.close().catch(() => undefined);
        audioContext = null;
        showIssue(classifyAudioError(error));
        startButton.disabled = false;
        updateStatus();
    }
}

async function togglePause(): Promise<void> {
    if (!audioContext) {
        return;
    }
    if (audioContext.state === 'running') {
        pausedByUser = true;
        await audioContext.suspend();
        pauseButton.textContent = 'Resume';
        pauseButton.setAttribute('aria-pressed', 'true');
        updateStatus();
        return;
    }
    pausedByUser = false;
    try {
        await audioContext.resume();
    } catch (error) {
        showIssue(classifyAudioError(error));
    }
    if (getContextState(audioContext) === 'running') {
        clearNotice('audio-suspended');
        pauseButton.textContent = 'Pause';
        pauseButton.setAttribute('aria-pressed', 'false');
    } else {
        pauseButton.textContent = 'Resume';
        pauseButton.setAttribute('aria-pressed', 'true');
    }
    updateStatus();
}

startButton.addEventListener('click', () => {
    void startAudio();
});
pauseButton.addEventListener('click', () => {
    void togglePause();
});

if (!getAudioContextConstructor()) {
    showIssue({ kind: 'unsupported' });
    startButton.disabled = true;
}

navigator.mediaDevices?.addEventListener?.('devicechange', () => {
    void checkAudioOutputDevices();
});
void checkAudioOutputDevices();

window.addEventListener('pagehide', (event) => {
    stopDrawing();
    if (!event.persisted && audioContext) {
        void audioContext.close();
    }
});

window.addEventListener('pageshow', (event) => {
    if (event.persisted && channels && animationFrameId === null) {
        drawFrame();
    }
});

updateStatus();
