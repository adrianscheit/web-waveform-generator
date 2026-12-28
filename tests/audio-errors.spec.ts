import { describe, expect, test } from "bun:test";
import { audioIssueMessage, classifyAudioError } from "../src/audio-errors";

describe("classifyAudioError", () => {
    test("maps NotAllowedError to blocked", () => {
        expect(classifyAudioError({ name: "NotAllowedError", message: "denied" })).toEqual({
            kind: "blocked",
            detail: "denied",
        });
    });

    test("maps NotFoundError to no-device", () => {
        expect(classifyAudioError({ name: "NotFoundError", message: "missing" })).toEqual({
            kind: "no-device",
            detail: "missing",
        });
    });

    test("maps NotSupportedError to unsupported", () => {
        expect(classifyAudioError({ name: "NotSupportedError" }).kind).toBe("unsupported");
    });

    test("detects a blocked error from the message text", () => {
        expect(classifyAudioError(new Error("AudioContext was not allowed to start")).kind).toBe("blocked");
    });

    test("falls back to unknown with the original message", () => {
        const issue = classifyAudioError(new Error("boom"));
        expect(issue).toEqual({ kind: "unknown", detail: "boom" });
    });

    test("handles empty and non-error values", () => {
        expect(classifyAudioError(undefined)).toEqual({ kind: "unknown", detail: undefined });
        expect(classifyAudioError("plain failure")).toEqual({ kind: "unknown", detail: "plain failure" });
    });
});

describe("audioIssueMessage", () => {
    test("returns human-readable messages for every issue kind", () => {
        expect(audioIssueMessage({ kind: "unsupported" })).toContain("Web Audio API");
        expect(audioIssueMessage({ kind: "blocked" })).toContain("blocked audio");
        expect(audioIssueMessage({ kind: "no-device" })).toContain("No audio output device");
        expect(audioIssueMessage({ kind: "unknown" })).toContain("unknown reason");
        expect(audioIssueMessage({ kind: "unknown", detail: "boom" })).toContain("boom");
    });
});
