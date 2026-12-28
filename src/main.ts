import { audioIssueMessage, classifyAudioError, type AudioIssue } from "./audio-errors";
import { Channels } from "./channels";

type AudioContextConstructor = typeof AudioContext;

const NOTICE_ROLES = { info: "status", warning: "status", error: "alert" } as const;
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

const noticesElement = requireElement<HTMLElement>("notices");
const statusElement = requireElement<HTMLElement>("info");
const channelsElement = requireElement<HTMLElement>("channels");
const masterHoldInput = requireElement<HTMLInputElement>("hold");

let audioContext: AudioContext | null = null;
let audioSetup: Promise<void> | null = null;

const channels = new Channels({
    requestAudio: () => ensureAudio(),
});
channelsElement.replaceChildren(channels.element);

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
        existing.setAttribute("role", NOTICE_ROLES[kind]);
        existing.textContent = message;
        existing.dataset.kind = kind;
        return;
    }
    const notice = document.createElement("p");
    notice.className = `notice notice--${kind}`;
    notice.setAttribute("role", NOTICE_ROLES[kind]);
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
    showNotice("error", audioIssueMessage(issue), `audio-${issue.kind}`);
}

function updateStatus(): void {
    if (!audioContext) {
        statusElement.textContent = "Audio idle — uncheck HOLD or adjust a control to start the generator.";
        return;
    }
    const holdSuffix = masterHoldInput.checked ? " · Master HOLD on" : "";
    statusElement.textContent =
        `State: ${audioContext.state} · Sample rate: ${audioContext.sampleRate} Hz` +
        ` · Output channels: ${audioContext.destination.channelCount}${holdSuffix}`;
}

async function checkAudioOutputDevices(): Promise<void> {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices || typeof mediaDevices.enumerateDevices !== "function") {
        return;
    }
    try {
        const devices = await mediaDevices.enumerateDevices();
        if (devices.length === 0) {
            return;
        }
        const hasOutput = devices.some((device) => device.kind === "audiooutput");
        if (hasOutput) {
            clearNotice("audio-no-device");
        } else {
            showNotice("warning", audioIssueMessage({ kind: "no-device" }), "audio-no-device");
        }
    } catch {
        // Device enumeration is best-effort and may be denied.
    }
}

function drawChannels(): void {
    channels.channels.forEach((channel) => channel.drawAnalyser());
}

function handleStateChange(): void {
    if (!audioContext) {
        return;
    }
    updateStatus();
    if (audioContext.state === "running") {
        clearNotice("audio-suspended");
        clearNotice("audio-blocked");
    } else if (audioContext.state === "suspended") {
        showNotice(
            "warning",
            "Audio playback was suspended by the browser. Adjust a control or toggle HOLD to resume.",
            "audio-suspended",
        );
    }
}

function teardownAudio(): void {
    const context = audioContext;
    if (!context) {
        return;
    }
    audioContext = null;
    context.removeEventListener("statechange", handleStateChange);
    channels.detach();
    void context.close().catch(() => undefined);
}

async function startOrResumeAudio(): Promise<void> {
    if (audioContext && audioContext.state === "closed") {
        teardownAudio();
    }

    if (audioContext) {
        try {
            if (audioContext.state !== "running") {
                await audioContext.resume();
            }
        } catch (error) {
            showIssue(classifyAudioError(error));
            updateStatus();
            return;
        }
        if (audioContext.state !== "running") {
            showIssue({ kind: "blocked" });
        } else {
            clearNotice("audio-blocked");
            clearNotice("audio-suspended");
            drawChannels();
        }
        updateStatus();
        return;
    }

    const AudioContextClass = getAudioContextConstructor();
    if (!AudioContextClass) {
        showIssue({ kind: "unsupported" });
        return;
    }
    clearNoticesByKind("error");
    try {
        const context = new AudioContextClass({ latencyHint: "interactive" });
        audioContext = context;
        context.addEventListener("statechange", handleStateChange);
        channels.attach(context);
        if (context.state !== "running") {
            await context.resume();
        }
        if (context.state !== "running") {
            teardownAudio();
            showIssue({ kind: "blocked" });
            updateStatus();
            return;
        }
        clearNotice("audio-blocked");
        clearNotice("audio-suspended");
        updateStatus();
        void checkAudioOutputDevices();
        drawChannels();
    } catch (error) {
        teardownAudio();
        showIssue(classifyAudioError(error));
        updateStatus();
    }
}

/**
 * Audio is only created or resumed from a user gesture (a control change),
 * which keeps the page compliant with browser autoplay policies.
 */
function ensureAudio(): void {
    if (audioContext?.state === "running") {
        return;
    }
    if (audioSetup) {
        return;
    }
    audioSetup = startOrResumeAudio().finally(() => {
        audioSetup = null;
    });
    void audioSetup;
}

masterHoldInput.addEventListener("change", () => {
    channels.setMasterHold(masterHoldInput.checked);
    updateStatus();
});

if (!getAudioContextConstructor()) {
    showIssue({ kind: "unsupported" });
}

navigator.mediaDevices?.addEventListener?.("devicechange", () => {
    void checkAudioOutputDevices();
});
void checkAudioOutputDevices();

window.addEventListener("pagehide", (event) => {
    if (!event.persisted) {
        teardownAudio();
    }
});

window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
        drawChannels();
    }
});

updateStatus();
drawChannels();

