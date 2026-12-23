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

export class Channel {
    static readonly fftSize: number = 2048;
    static readonly width: number = 960;
    static readonly height: number = 256;
    static readonly axisHeight: number = 32;
    static readonly canvasHeight: number = Channel.height + Channel.axisHeight;

    readonly analyser: AnalyserNode;
    private readonly analyserData: Uint8Array<ArrayBuffer>;
    readonly gain: GainNode;
    readonly element: HTMLElement = document.createElement('section');
    readonly canvasContext: CanvasRenderingContext2D;
    private readonly sampleRate: number;
    private readonly measurementReadout: HTMLElement;
    private zoom: number = DEFAULT_ZOOM;
    private drawRequestId: number | null = null;
    private settleDrawTimerId: number | null = null;

    constructor(audioContext: AudioContext, index: number) {
        this.sampleRate = audioContext.sampleRate;
        this.analyser = audioContext.createAnalyser();
        this.analyser.fftSize = Channel.fftSize;
        this.analyserData = new Uint8Array(this.analyser.fftSize);
        this.gain = audioContext.createGain();
        this.analyser.connect(this.gain);

        this.element.className = 'channel';

        const header = this.element.appendChild(document.createElement('div'));
        header.className = 'channel__header';
        const heading = header.appendChild(document.createElement('h2'));
        heading.textContent = `Channel ${index}`;
        const gainControl = Generator.createGainInput(this.gain, () => this.scheduleDraw(), 'Channel gain');
        const gainInput = gainControl.querySelector('input');
        const gainHint = document.createElement('span');
        gainHint.className = 'hint';
        gainHint.textContent = 'Add a generator first';
        gainControl.appendChild(gainHint);
        header.appendChild(gainControl);

        const table = this.element.appendChild(document.createElement('table'));
        table.className = 'channel__table';
        const thead = table.appendChild(document.createElement('thead'));
        const tr = thead.appendChild(document.createElement('tr'));
        for (const title of ['Type', 'Frequency', 'Wave Shaper', 'Gain', 'Actions']) {
            const th = tr.appendChild(document.createElement('th'));
            th.scope = 'col';
            th.textContent = title;
        }
        const tbody = table.appendChild(document.createElement('tbody'));

        const updateGainRelevance = () => {
            const hasGenerators = tbody.children.length > 0;
            if (gainInput) {
                gainInput.disabled = !hasGenerators;
            }
            gainHint.hidden = hasGenerators;
            gainControl.title = hasGenerators
                ? ''
                : 'Channel gain has no effect until a generator is added';
        };
        updateGainRelevance();

        const button = this.element.appendChild(document.createElement('button'));
        button.type = 'button';
        button.className = 'button';
        button.textContent = 'Add generator';
        button.addEventListener('click', () => {
            const generator = new Generator(audioContext, () => {
                this.scheduleDraw();
                updateGainRelevance();
            });
            tbody.appendChild(generator.tr);
            generator.gain.connect(this.analyser);
            updateGainRelevance();
            this.scheduleDraw();
        });

        const scopeControls = this.element.appendChild(document.createElement('div'));
        scopeControls.className = 'scope-controls';
        const zoomLabel = document.createElement('label');
        zoomLabel.className = 'zoom-control';
        zoomLabel.appendChild(document.createTextNode('Zoom '));
        const zoomInput = document.createElement('input');
        zoomInput.type = 'range';
        zoomInput.min = String(MIN_ZOOM);
        zoomInput.max = String(MAX_ZOOM);
        zoomInput.step = '1';
        zoomInput.value = String(DEFAULT_ZOOM);
        zoomInput.setAttribute('aria-label', 'Time axis zoom');
        zoomLabel.appendChild(zoomInput);
        const zoomReadout = document.createElement('span');
        zoomReadout.className = 'hint';
        this.measurementReadout = document.createElement('span');
        this.measurementReadout.className = 'hint scope-measurements';
        scopeControls.appendChild(zoomLabel);
        scopeControls.appendChild(zoomReadout);
        scopeControls.appendChild(this.measurementReadout);

        const updateZoomReadout = () => {
            const samples = getVisibleSamples(Channel.fftSize, this.zoom);
            zoomReadout.textContent = `×${this.zoom} · ${formatTimeMs((samples / this.sampleRate) * 1000)}`;
        };
        zoomInput.addEventListener('input', () => {
            this.zoom = parseClamped(zoomInput.value, MIN_ZOOM, MAX_ZOOM, DEFAULT_ZOOM);
            updateZoomReadout();
            this.scheduleDraw();
        });
        updateZoomReadout();

        const canvas = this.element.appendChild(document.createElement('canvas'));
        canvas.className = 'waveform';
        canvas.width = Channel.width;
        canvas.height = Channel.canvasHeight;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `Oscilloscope waveform for channel ${index}`);
        const context = canvas.getContext('2d');
        if (!context) {
            throw new Error('Could not create a 2D canvas context for the oscilloscope.');
        }
        this.canvasContext = context;
        this.drawAnalyser();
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
        this.analyser.getByteTimeDomainData(data);

        const { width, height, axisHeight, canvasHeight } = Channel;
        const context = this.canvasContext;
        const sampleCount = getVisibleSamples(this.analyser.fftSize, this.zoom);
        const windowMs = (sampleCount / this.sampleRate) * 1000;

        context.fillStyle = '#0f172a';
        context.fillRect(0, 0, width, canvasHeight);

        // Time and amplitude grid.
        context.strokeStyle = 'rgba(148, 163, 184, 0.25)';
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
        context.strokeStyle = '#38bdf8';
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
        context.strokeStyle = '#64748b';
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(0, height + 0.5);
        context.lineTo(width, height + 0.5);
        context.stroke();

        context.fillStyle = '#94a3b8';
        context.font = '11px system-ui, -apple-system, "Segoe UI", sans-serif';
        context.textBaseline = 'middle';
        const labelY = height + axisHeight / 2 + 1;
        for (let i = 0; i <= TIME_DIVISIONS; ++i) {
            const x = (i / TIME_DIVISIONS) * width;
            const ms = (i / TIME_DIVISIONS) * windowMs;
            if (i === 0) {
                context.textAlign = 'left';
            } else if (i === TIME_DIVISIONS) {
                context.textAlign = 'right';
            } else {
                context.textAlign = 'center';
            }
            context.fillText(formatTimeMs(ms), x, labelY);
        }
    }
}
