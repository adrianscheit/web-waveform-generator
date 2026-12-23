import { formatGainPercent, parseClamped, parseOptionalClamped } from "./util";
import { WaveShaperCurve } from "./wave-shaper-curve";

const OSCILLATOR_TYPES: readonly OscillatorType[] = ['sine', 'square', 'sawtooth', 'triangle'];
const DEFAULT_FREQUENCY = 432;
const MIN_FREQUENCY = 1;
const MAX_FREQUENCY = 50000;

export class Generator {
    readonly oscillator: OscillatorNode;
    readonly waveShaper: WaveShaperNode;
    readonly waveShaperCurve: WaveShaperCurve = new WaveShaperCurve();
    readonly gain: GainNode;
    readonly tr: HTMLTableRowElement;
    private readonly onChange: (() => void) | undefined;

    constructor(audioContext: AudioContext, onChange?: () => void) {
        this.onChange = onChange;
        this.oscillator = audioContext.createOscillator();
        this.waveShaper = audioContext.createWaveShaper();
        this.waveShaper.curve = this.waveShaperCurve.curve;
        this.gain = audioContext.createGain();

        this.tr = document.createElement('tr');
        this.tr.appendChild(document.createElement('td')).appendChild(this.createTypeSelect());
        this.tr.appendChild(document.createElement('td')).appendChild(this.createFrequencyInput());
        this.tr.appendChild(document.createElement('td')).appendChild(this.createWaveShaperInput());
        this.tr.appendChild(document.createElement('td')).appendChild(
            Generator.createGainInput(this.gain, () => this.notifyChange(), 'Generator gain'),
        );
        this.tr.appendChild(document.createElement('td')).appendChild(this.createRemoveButton());

        this.oscillator.connect(this.waveShaper);
        this.waveShaper.connect(this.gain);
        this.oscillator.start();
    }

    dispose(): void {
        try {
            this.oscillator.stop();
        } catch {
            // Oscillator may already be stopped.
        }
        this.oscillator.disconnect();
        this.waveShaper.disconnect();
        this.gain.disconnect();
        this.tr.remove();
        this.notifyChange();
    }

    private notifyChange(): void {
        this.onChange?.();
    }

    private createRemoveButton(): HTMLButtonElement {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button button--small';
        button.textContent = 'Remove';
        button.addEventListener('click', () => this.dispose());
        return button;
    }

    private createTypeSelect(): HTMLSelectElement {
        const select = document.createElement('select');
        select.setAttribute('aria-label', 'Waveform type');
        for (const type of OSCILLATOR_TYPES) {
            const option = document.createElement('option');
            option.value = type;
            option.textContent = type;
            select.appendChild(option);
        }
        const update = () => {
            this.oscillator.type = select.value as OscillatorType;
        };
        select.addEventListener('change', () => {
            update();
            this.notifyChange();
        });
        update();
        return select;
    }

    private createFrequencyInput(): HTMLLabelElement {
        const input = document.createElement('input');
        input.type = 'number';
        input.min = String(MIN_FREQUENCY);
        input.max = String(MAX_FREQUENCY);
        input.step = '1';
        input.value = String(DEFAULT_FREQUENCY);
        input.setAttribute('aria-label', 'Frequency in Hz');
        const update = (frequency: number) => {
            this.oscillator.frequency.value = frequency;
            this.notifyChange();
        };
        input.addEventListener('input', () => {
            const frequency = parseOptionalClamped(input.value, MIN_FREQUENCY, MAX_FREQUENCY);
            if (frequency !== null) {
                update(frequency);
            }
        });
        input.addEventListener('change', () => {
            const frequency = parseClamped(input.value, MIN_FREQUENCY, MAX_FREQUENCY, DEFAULT_FREQUENCY);
            input.value = String(frequency);
            update(frequency);
        });
        update(DEFAULT_FREQUENCY);

        const label = document.createElement('label');
        label.appendChild(input);
        label.appendChild(document.createTextNode('Hz'));
        return label;
    }

    private createWaveShaperInput(): HTMLFormElement {
        const form = document.createElement('form');
        form.className = 'wave-shaper';
        form.addEventListener('submit', (event) => event.preventDefault());

        const reset = document.createElement('button');
        reset.type = 'reset';
        reset.className = 'button button--small';
        reset.textContent = 'Reset';
        reset.title = 'Reset slope and shift to 50%';

        function updateResetRelevance(): void {
            reset.disabled = slopeInput.value === '50' && shiftInput.value === '50';
        }

        const slopeInput = this.addPercentageInput(form, 'Slope', (value) => {
            this.waveShaperCurve.setSlope(value);
            this.syncWaveShaperCurve();
            this.notifyChange();
            updateResetRelevance();
        });
        const shiftInput = this.addPercentageInput(form, 'Shift (PWM)', (value) => {
            this.waveShaperCurve.setShift(value);
            this.syncWaveShaperCurve();
            this.notifyChange();
            updateResetRelevance();
        });

        form.appendChild(reset);
        form.addEventListener('reset', () => {
            slopeInput.value = '50';
            shiftInput.value = '50';
            this.waveShaperCurve.setSlope(50);
            this.waveShaperCurve.setShift(50);
            this.syncWaveShaperCurve();
            this.notifyChange();
            updateResetRelevance();
        });
        updateResetRelevance();

        form.appendChild(this.waveShaperCurve.canvas);
        return form;
    }

    /**
     * `WaveShaperNode.curve` copies the array when assigned, so mutating the
     * curve buffer in place is not enough — reassign it to update the audio.
     */
    private syncWaveShaperCurve(): void {
        this.waveShaper.curve = this.waveShaperCurve.curve;
    }

    private addPercentageInput(
        container: HTMLElement,
        labelText: string,
        update: (value: number) => void,
    ): HTMLInputElement {
        const label = document.createElement('label');
        label.appendChild(document.createTextNode(`${labelText}: `));
        const input = label.appendChild(document.createElement('input'));
        input.type = 'number';
        input.min = '0';
        input.max = '100';
        input.step = '1';
        input.value = '50';
        input.defaultValue = '50';
        input.setAttribute('aria-label', `${labelText} percentage`);
        input.addEventListener('input', () => {
            const value = parseOptionalClamped(input.value, 0, 100);
            if (value !== null) {
                update(value);
            }
        });
        input.addEventListener('change', () => {
            const value = parseClamped(input.value, 0, 100, 50);
            input.value = String(value);
            update(value);
        });
        label.appendChild(document.createTextNode('%'));
        container.appendChild(label);
        return input;
    }

    static createGainInput(gain: GainNode, onChange?: () => void, labelText = 'Gain'): HTMLLabelElement {
        const text = document.createTextNode('');
        const input = document.createElement('input');
        input.type = 'range';
        input.min = '0';
        input.max = '3';
        input.step = '0.05';
        input.value = '0.5';
        input.setAttribute('aria-label', labelText);
        const update = () => {
            const value = parseClamped(input.value, 0, 3, 0.5);
            gain.gain.value = value;
            text.nodeValue = formatGainPercent(value);
        };
        const handleInput = () => {
            update();
            onChange?.();
        };
        input.addEventListener('input', handleInput);
        input.addEventListener('change', handleInput);
        update();

        const label = document.createElement('label');
        label.className = 'gain-control';
        label.appendChild(input);
        label.appendChild(text);
        return label;
    }
}
