import { computeCurve, DEFAULT_CURVE_SIZE } from "./curve";

export class WaveShaperCurve {
    readonly curve: Float32Array<ArrayBuffer> = new Float32Array(DEFAULT_CURVE_SIZE);
    readonly canvas: HTMLCanvasElement = document.createElement('canvas');
    private readonly canvasContext: CanvasRenderingContext2D;
    private slope: number = 50;
    private shift: number = 50;

    constructor() {
        this.canvas.width = DEFAULT_CURVE_SIZE;
        this.canvas.height = DEFAULT_CURVE_SIZE;
        this.canvas.className = 'wave-shaper-curve';
        this.canvas.setAttribute('aria-hidden', 'true');

        const context = this.canvas.getContext('2d');
        if (!context) {
            throw new Error('Could not create a 2D canvas context for the wave shaper curve.');
        }
        this.canvasContext = context;
        this.canvasContext.fillStyle = '#1e293b';
        this.canvasContext.strokeStyle = '#fbbf24';
        this.canvasContext.lineWidth = 2;
        this.updateCurve();
    }

    setSlope(percentage: number): void {
        this.slope = percentage;
        this.updateCurve();
    }

    setShift(percentage: number): void {
        this.shift = percentage;
        this.updateCurve();
    }

    private updateCurve(): void {
        computeCurve(this.slope, this.shift, this.curve);
        this.drawCurve();
    }

    private drawCurve(): void {
        const size = DEFAULT_CURVE_SIZE;
        this.canvasContext.fillRect(0, 0, size, size);
        this.canvasContext.beginPath();
        this.canvasContext.moveTo(0.5, this.curve[0] * -50 + 50.5);
        for (let i = 1; i < size; ++i) {
            this.canvasContext.lineTo(i + 0.5, this.curve[i] * -50 + 50.5);
        }
        this.canvasContext.stroke();
    }
}
