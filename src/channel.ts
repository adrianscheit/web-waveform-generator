import { Generator } from "./generator";
import { formatGainPercent, parseClamped } from "./util";
import {
    DEFAULT_ZOOM,
    findTriggeredWindowStart,
    formatFrequency,
    formatTimeMs,
    getVisibleSamples,
    measureWaveform,
    MAX_ZOOM,
    MIN_ZOOM,
} from "./waveform";

const TIME_DIVISIONS = 8;
const DEFAULT_SAMPLE_RATE = 48000;
const DEFAULT_CHANNEL_GAIN = 0.5;

export interface ChannelOptions {
    requestAudio?: () => void;
    masterHold?: boolean;
}

export class Channel {
    static readonly fftSize: number = 2048;
    static readonly width: number = 960;
    static readonly height: number = 256;
    static readonly axisHeight: number = 32;
    static readonly canvasHeight: number = Channel.height + Channel.axisHeight;

    readonly element: HTMLElement = document.createElement("section");
    readonly canvasContext: CanvasRenderingContext2D;
    private readonly analyserData: Uint8Array<ArrayBuffer> = new Uint8Array(Channel.fftSize);
    private readonly measurementReadout: HTMLElement;
    private readonly zoomReadout: HTMLElement;
    private readonly tbody: HTMLTableSectionElement;
    private readonly gainInput: HTMLInputElement;
    private readonly gainHint: HTMLElement;
    private readonly gainControl: HTMLLabelElement;
    private readonly generators: Generator[] = [];
    private readonly requestAudio: (() => void) | undefined;
    private analyser: AnalyserNode | null = null;
    private gainNode: GainNode | null = null;
    private audioContext: AudioContext | null = null;
    private sampleRate: number = DEFAULT_SAMPLE_RATE;
    private channelGain: number = DEFAULT_CHANNEL_GAIN;
    private masterHold: boolean;
    private zoom: number = DEFAULT_ZOOM;
    private drawRequestId: number | null = null;
    private settleDrawTimerId: number | null = null;

    constructor(index: number, options: ChannelOptions = {}) {
        this.requestAudio = options.requestAudio;
        this.masterHold = options.masterHold ?? false;
        this.element.className = "channel";

        const header = this.element.appendChild(document.createElement("div"));
        header.className = "channel__header";
        const heading = header.appendChild(document.createElement("h2"));
        heading.textContent = `Channel ${index}`;
        const gainControl = Generator.createGainInput(
            this.channelGain,
            (value) => {
                this.channelGain = value;
                this.applyChannelGain();
            },
            () => {
                this.scheduleDraw();
                this.requestAudioIfAudible();
            },
            "Channel gain",
        );
        this.gainControl = gainControl.element;
        this.gainInput = gainControl.input;
        const gainHint = document.createElement("span");
        gainHint.className = "hint";
        gainHint.textContent = "Add a generator first";
        gainControl.element.appendChild(gainHint);
        this.gainHint = gainHint;
        header.appendChild(gainControl.element);

        const table = this.element.appendChild(document.createElement("table"));
        table.className = "channel__table";
        const thead = table.appendChild(document.createElement("thead"));
        const tr = thead.appendChild(document.createElement("tr"));
        for (const title of ["Type", "Frequency", "Wave Shaper", "Gain", "Hold", "Actions"]) {
            const th = tr.appendChild(document.createElement("th"));
            th.scope = "col";
            th.textContent = title;
        }
        this.tbody = table.appendChild(document.createElement("tbody"));

        const button = this.element.appendChild(document.createElement("button"));
        button.type = "button";
        button.className = "button";
        button.textContent = "Add generator";
        button.addEventListener("click", () => {
            this.addGenerator();
        });

        const scopeControls = this.element.appendChild(document.createElement("div"));
        scopeControls.className = "scope-controls";
        const zoomLabel = document.createElement("label");
        zoomLabel.className = "zoom-control";
        zoomLabel.appendChild(document.createTextNode("Zoom "));
        const zoomInput = document.createElement("input");
        zoomInput.type = "range";
        zoomInput.min = String(MIN_ZOOM);
        zoomInput.max = String(MAX_ZOOM);
        zoomInput.step = "1";
        zoomInput.value = String(DEFAULT_ZOOM);
        zoomInput.setAttribute("aria-label", "Time axis zoom");
        zoomLabel.appendChild(zoomInput);
        this.zoomReadout = document.createElement("span");
        this.zoomReadout.className = "hint";
        this.measurementReadout = document.createElement("span");
        this.measurementReadout.className = "hint scope-measurements";
        scopeControls.appendChild(zoomLabel);
        scopeControls.appendChild(this.zoomReadout);
        scopeControls.appendChild(this.measurementReadout);

        zoomInput.addEventListener("input", () => {
            this.zoom = parseClamped(zoomInput.value, MIN_ZOOM, MAX_ZOOM, DEFAULT_ZOOM);
            this.refreshZoomReadout();
            this.scheduleDraw();
        });
        this.refreshZoomReadout();

        const canvas = this.element.appendChild(document.createElement("canvas"));
        canvas.className = "waveform";
        canvas.width = Channel.width;
        canvas.height = Channel.canvasHeight;
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", `Oscilloscope waveform for channel ${index}`);
        const context = canvas.getContext("2d");
        if (!context) {
            throw new Error("Could not create a 2D canvas context for the oscilloscope.");
        }
        this.canvasContext = context;

        if (index === 0) {
            this.addGenerator({ hold: true });
        }
        this.updateGainRelevance();
        this.drawAnalyser();
    }

    /** Builds the audio graph for this channel and its current generators. */
    attach(audioContext: AudioContext, destination: AudioNode, inputIndex: number): void {
        if (this.audioContext) {
            return;
        }
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = Channel.fftSize;
        const gain = audioContext.createGain();
        gain.gain.value = this.channelGain;
        analyser.connect(gain);
        gain.connect(destination, 0, inputIndex);
        this.audioContext = audioContext;
        this.analyser = analyser;
        this.gainNode = gain;
        this.sampleRate = audioContext.sampleRate;
        for (const generator of this.generators) {
            generator.attach(audioContext).connect(analyser);
        }
        this.refreshZoomReadout();
        this.scheduleDraw();
    }

    detach(): void {
        for (const generator of this.generators) {
            generator.detach();
        }
        this.analyser?.disconnect();
        this.gainNode?.disconnect();
        this.analyser = null;
        this.gainNode = null;
        this.audioContext = null;
        this.scheduleDraw();
    }

    dispose(): void {
        this.detach();
        for (const generator of [...this.generators]) {
            generator.dispose();
        }
        if (this.drawRequestId !== null) {
            cancelAnimationFrame(this.drawRequestId);
            this.drawRequestId = null;
        }
        if (this.settleDrawTimerId !== null) {
            window.clearTimeout(this.settleDrawTimerId);
            this.settleDrawTimerId = null;
        }
    }

    setMasterHold(held: boolean): void {
        if (this.masterHold === held) {
            return;
        }
        this.masterHold = held;
        for (const generator of this.generators) {
            generator.setExternalHold(held);
        }
        this.scheduleDraw();
    }

    hasAudibleGenerators(): boolean {
        return this.generators.some((generator) => generator.isAudible());
    }

    addGenerator(options: { hold?: boolean } = {}): Generator {
        let generator: Generator;
        generator = new Generator({
            hold: options.hold ?? false,
            onChange: () => {
                this.scheduleDraw();
                this.updateGainRelevance();
                this.requestAudioIfAudible();
            },
            onDispose: () => {
                const position = this.generators.indexOf(generator);
                if (position !== -1) {
                    this.generators.splice(position, 1);
                }
            },
        });
        this.generators.push(generator);
        generator.setExternalHold(this.masterHold);
        this.tbody.appendChild(generator.tr);
        if (this.audioContext && this.analyser) {
            generator.attach(this.audioContext).connect(this.analyser);
        }
        this.updateGainRelevance();
        this.scheduleDraw();
        if (generator.isAudible()) {
            this.requestAudio?.();
        }
        return generator;
    }

    private requestAudioIfAudible(): void {
        if (this.hasAudibleGenerators()) {
            this.requestAudio?.();
        }
    }

    private applyChannelGain(): void {
        if (this.gainNode) {
            this.gainNode.gain.value = this.channelGain;
        }
    }

    private updateGainRelevance(): void {
        const hasGenerators = this.generators.length > 0;
        this.gainInput.disabled = !hasGenerators;
        this.gainHint.hidden = hasGenerators;
        this.gainControl.title = hasGenerators
            ? ""
            : "Channel gain has no effect until a generator is added";
    }

    private refreshZoomReadout(): void {
        const samples = getVisibleSamples(Channel.fftSize, this.zoom);
        this.zoomReadout.textContent = `×${this.zoom} · ${formatTimeMs((samples / this.sampleRate) * 1000)}`;
    }


    /**
     * Coalesces multiple changes into a single redraw on the next animation
     * frame so the audio graph has a moment to reflect the latest parameters.
     * A single follow-up redraw after the analyser window duration picks up
     * audio the audio thread had not rendered yet when the immediate redraw
     * ran (e.g. right after a generator is connected).
     */
    private scheduleDraw(): void {
        if (this.drawRequestId === null) {
            this.drawRequestId = requestAnimationFrame(() => {
                this.drawRequestId = null;
                this.drawAnalyser();
            });
        }
        if (this.settleDrawTimerId !== null) {
            window.clearTimeout(this.settleDrawTimerId);
        }
        const settleDelayMs = Math.ceil((Channel.fftSize / this.sampleRate) * 1000) + 50;
        this.settleDrawTimerId = window.setTimeout(() => {
            this.settleDrawTimerId = null;
            this.drawAnalyser();
        }, settleDelayMs);
    }

    drawAnalyser(): void {
        const data = this.analyserData;
        if (this.analyser) {
            this.analyser.getByteTimeDomainData(data);
        } else {
            data.fill(128);
        }

        const { width, height, axisHeight, canvasHeight } = Channel;
        const context = this.canvasContext;
        const sampleCount = getVisibleSamples(Channel.fftSize, this.zoom);
        const windowMs = (sampleCount / this.sampleRate) * 1000;

        context.fillStyle = "#0f172a";
        context.fillRect(0, 0, width, canvasHeight);

        // Time and amplitude grid.
        context.strokeStyle = "rgba(148, 163, 184, 0.25)";
        context.lineWidth = 1;
        context.beginPath();
        for (let i = 0; i <= TIME_DIVISIONS; ++i) {
            const x = Math.round((i / TIME_DIVISIONS) * width) + 0.5;
            context.moveTo(x, 0);
            context.lineTo(x, height);
        }
        for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
            const y = Math.round(fraction * height) + 0.5;
            context.moveTo(0, y);
            context.lineTo(width, y);
        }
        context.stroke();

        // Triggered waveform.
        context.strokeStyle = "#38bdf8";
        context.lineWidth = 2;
        context.beginPath();
        const windowStart = findTriggeredWindowStart(data, sampleCount);
        const measurements = measureWaveform(data, windowStart, sampleCount, this.sampleRate);
        this.measurementReadout.textContent =
            `${formatFrequency(measurements.frequencyHz)} · p-p ${formatGainPercent(measurements.peakToPeak)}`;
        const step = width / sampleCount;
        for (let i = 0; i < sampleCount; ++i) {
            const sample = data[windowStart + i];
            const x = i * step;
            const y = (sample / 255) * height;
            if (i === 0) {
                context.moveTo(x, y);
            } else {
                context.lineTo(x, y);
            }
        }
        context.stroke();

        // Full-width time axis at the bottom.
        context.strokeStyle = "#64748b";
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(0, height + 0.5);
        context.lineTo(width, height + 0.5);
        context.stroke();

        context.fillStyle = "#94a3b8";
        context.font = '11px system-ui, -apple-system, "Segoe UI", sans-serif';
        context.textBaseline = "middle";
        const labelY = height + axisHeight / 2 + 1;
        for (let i = 0; i <= TIME_DIVISIONS; ++i) {
            const x = (i / TIME_DIVISIONS) * width;
            const ms = (i / TIME_DIVISIONS) * windowMs;
            if (i === 0) {
                context.textAlign = "left";
            } else if (i === TIME_DIVISIONS) {
                context.textAlign = "right";
            } else {
                context.textAlign = "center";
            }
            context.fillText(formatTimeMs(ms), x, labelY);
        }
    }
}

