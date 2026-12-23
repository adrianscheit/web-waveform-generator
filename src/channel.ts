import { Generator } from "./generator";
import { findTriggerOffset } from "./waveform";

export class Channel {
    static readonly fftSize: number = 512;
    static readonly width: number = 512;
    static readonly height: number = 256;

    readonly analyser: AnalyserNode;
    private readonly analyserData: Uint8Array<ArrayBuffer>;
    readonly gain: GainNode;
    readonly element: HTMLElement = document.createElement('section');
    readonly canvasContext: CanvasRenderingContext2D;
    private drawRequestId: number | null = null;

    constructor(audioContext: AudioContext, index: number) {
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
        const gainControl = Generator.createGainInput(this.gain, () => this.scheduleDraw());
        const gainInput = gainControl.querySelector('input');
        const gainHint = document.createElement('span');
        gainHint.className = 'hint';
        gainHint.textContent = 'Add a generator first';
        gainControl.appendChild(gainHint);
        heading.appendChild(gainControl);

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

        const canvas = this.element.appendChild(document.createElement('canvas'));
        canvas.className = 'waveform';
        canvas.width = Channel.width;
        canvas.height = Channel.height;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `Oscilloscope waveform for channel ${index}`);
        const context = canvas.getContext('2d');
        if (!context) {
            throw new Error('Could not create a 2D canvas context for the oscilloscope.');
        }
        this.canvasContext = context;
        this.canvasContext.fillStyle = '#0f172a';
        this.canvasContext.strokeStyle = '#38bdf8';
        this.canvasContext.lineWidth = 2;
    }

    /**
     * Coalesces multiple changes into a single redraw on the next animation
     * frame so the audio graph has a moment to reflect the latest parameters.
     */
    private scheduleDraw(): void {
        if (this.drawRequestId !== null) {
            return;
        }
        this.drawRequestId = requestAnimationFrame(() => {
            this.drawRequestId = null;
            this.drawAnalyser();
        });
    }

    drawAnalyser(): void {
        const data = this.analyserData;
        this.analyser.getByteTimeDomainData(data);

        const { width, height } = Channel;
        this.canvasContext.fillRect(0, 0, width, height);
        this.canvasContext.beginPath();
        const step = width / data.length;
        const triggerOffset = findTriggerOffset(data);
        for (let i = 0; i < data.length; ++i) {
            const sample = data[(triggerOffset + i) % data.length];
            const x = i * step;
            const y = (sample / 255) * height;
            if (i === 0) {
                this.canvasContext.moveTo(x, y);
            } else {
                this.canvasContext.lineTo(x, y);
            }
        }
        this.canvasContext.stroke();
    }
}
