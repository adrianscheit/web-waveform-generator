import { effectiveGain, formatGainPercent, parseClamped, parseOptionalClamped } from "./util";
import { WaveShaperCurve } from "./wave-shaper-curve";

const OSCILLATOR_TYPES: readonly OscillatorType[] = ["sine", "square", "sawtooth", "triangle"];
const DEFAULT_FREQUENCY = 432;
const MIN_FREQUENCY = 1;
const MAX_FREQUENCY = 50000;
const DEFAULT_GAIN = 0.5;
const GAIN_RAMP_SECONDS = 0.01;

export interface GainControl {
    readonly element: HTMLLabelElement;
    readonly input: HTMLInputElement;
}

export interface GeneratorOptions {
    hold?: boolean;
    onChange?: () => void;
    onDispose?: () => void;
}

export class Generator {
    readonly waveShaperCurve: WaveShaperCurve = new WaveShaperCurve();
    readonly tr: HTMLTableRowElement;
    private readonly onChange: (() => void) | undefined;
    private readonly onDispose: (() => void) | undefined;
    private oscillator: OscillatorNode | null = null;
    private waveShaper: WaveShaperNode | null = null;
    private gainNode: GainNode | null = null;
    private audioContext: AudioContext | null = null;
    private type: OscillatorType = "sine";
    private frequency: number = DEFAULT_FREQUENCY;
    private gainValue: number = DEFAULT_GAIN;
    private hold: boolean;
    private externalHold = false;

    constructor(options: GeneratorOptions = {}) {
        this.onChange = options.onChange;
        this.onDispose = options.onDispose;
        this.hold = options.hold ?? false;

        this.tr = document.createElement("tr");
        this.tr.appendChild(document.createElement("td")).appendChild(this.createTypeSelect());
        this.tr.appendChild(document.createElement("td")).appendChild(this.createFrequencyInput());
        this.tr.appendChild(document.createElement("td")).appendChild(this.createWaveShaperInput());
        const gainControl = Generator.createGainInput(
            this.gainValue,
            (value) => {
                this.gainValue = value;
                this.applyOutputGain();
            },
            () => this.notifyChange(),
            "Generator gain",
        );
        this.tr.appendChild(document.createElement("td")).appendChild(gainControl.element);
        this.tr.appendChild(document.createElement("td")).appendChild(this.createHoldInput());
        this.tr.appendChild(document.createElement("td")).appendChild(this.createRemoveButton());
    }

    /**
     * Creates the Web Audio nodes for this generator and connects its output
     * to the returned gain node. The UI exists before any `AudioContext` is
     * created, so all settings are kept in fields and applied here.
     */
    attach(audioContext: AudioContext): GainNode {
        if (this.gainNode && this.audioContext === audioContext) {
            return this.gainNode;
        }
        this.detach();
        const oscillator = audioContext.createOscillator();
        oscillator.type = this.type;
        oscillator.frequency.value = this.frequency;
        const waveShaper = audioContext.createWaveShaper();
        waveShaper.curve = this.waveShaperCurve.curve;
        const gain = audioContext.createGain();
        gain.gain.value = effectiveGain(this.gainValue, !this.isAudible());
        oscillator.connect(waveShaper);
        waveShaper.connect(gain);
        oscillator.start();
        this.audioContext = audioContext;
        this.oscillator = oscillator;
        this.waveShaper = waveShaper;
        this.gainNode = gain;
        return gain;
    }

    detach(): void {
        if (this.oscillator) {
            try {
                this.oscillator.stop();
            } catch {
                // Oscillator may already be stopped.
            }
            this.oscillator.disconnect();
        }
        this.waveShaper?.disconnect();
        this.gainNode?.disconnect();
        this.oscillator = null;
        this.waveShaper = null;
        this.gainNode = null;
        this.audioContext = null;
    }

    dispose(): void {
        this.detach();
        this.tr.remove();
        this.onDispose?.();
        this.notifyChange();
    }

    /** Whether the generator is currently outputting sound (not held). */
    isAudible(): boolean {
        return !this.hold && !this.externalHold;
    }

    /** Applies the master HOLD state without changing the generator's own HOLD. */
    setExternalHold(held: boolean): void {
        if (this.externalHold === held) {
            return;
        }
        this.externalHold = held;
        this.applyOutputGain();
    }

    private notifyChange(): void {
        this.onChange?.();
    }

    private applyOutputGain(): void {
        if (!this.gainNode || !this.audioContext) {
            return;
        }
        const param = this.gainNode.gain;
        const now = this.audioContext.currentTime;
        const target = effectiveGain(this.gainValue, !this.isAudible());
        param.cancelScheduledValues(now);
        param.setValueAtTime(param.value, now);
        param.linearRampToValueAtTime(target, now + GAIN_RAMP_SECONDS);
    }

    private createHoldInput(): HTMLLabelElement {
        const label = document.createElement("label");
        label.className = "hold-control";
        const input = label.appendChild(document.createElement("input"));
        input.type = "checkbox";
        input.checked = this.hold;
        input.setAttribute("aria-label", "Hold generator (mute output)");
        input.title = "Hold this generator: keep its settings but mute its output";
        input.addEventListener("change", () => {
            this.hold = input.checked;
            this.applyOutputGain();
            this.notifyChange();
        });
        label.appendChild(document.createTextNode("HOLD"));
        return label;
    }

    private createRemoveButton(): HTMLButtonElement {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button--small";
        button.textContent = "Remove";
        button.addEventListener("click", () => this.dispose());
        return button;
    }

    private createTypeSelect(): HTMLSelectElement {
        const select = document.createElement("select");
        select.setAttribute("aria-label", "Waveform type");
        for (const type of OSCILLATOR_TYPES) {
            const option = document.createElement("option");
            option.value = type;
            option.textContent = type;
            select.appendChild(option);
        }
        select.value = this.type;
        select.addEventListener("change", () => {
            this.type = select.value as OscillatorType;
            if (this.oscillator) {
                this.oscillator.type = this.type;
            }
            this.notifyChange();
        });
        return select;
    }

    private createFrequencyInput(): HTMLLabelElement {
        const input = document.createElement("input");
        input.type = "number";
        input.min = String(MIN_FREQUENCY);
        input.max = String(MAX_FREQUENCY);
        input.step = "1";
        input.value = String(this.frequency);
        input.setAttribute("aria-label", "Frequency in Hz");
        const update = (frequency: number) => {
            this.frequency = frequency;
            if (this.oscillator) {
                this.oscillator.frequency.value = frequency;
            }
            this.notifyChange();
        };
        input.addEventListener("input", () => {
            const frequency = parseOptionalClamped(input.value, MIN_FREQUENCY, MAX_FREQUENCY);
            if (frequency !== null) {
                update(frequency);
            }
        });
        input.addEventListener("change", () => {
            const frequency = parseClamped(input.value, MIN_FREQUENCY, MAX_FREQUENCY, DEFAULT_FREQUENCY);
            input.value = String(frequency);
            update(frequency);
        });

        const label = document.createElement("label");
        label.appendChild(input);
        label.appendChild(document.createTextNode("Hz"));
        return label;
    }

    private createWaveShaperInput(): HTMLFormElement {
        const form = document.createElement("form");
        form.className = "wave-shaper";
        form.addEventListener("submit", (event) => event.preventDefault());

        const reset = document.createElement("button");
        reset.type = "reset";
        reset.className = "button button--small";
        reset.textContent = "Reset";
        reset.title = "Reset slope and shift to 50%";

        function updateResetRelevance(): void {
            reset.disabled = slopeInput.value === "50" && shiftInput.value === "50";
        }

        const slopeInput = this.addPercentageInput(form, "Slope", (value) => {
            this.waveShaperCurve.setSlope(value);
            this.syncWaveShaperCurve();
            this.notifyChange();
            updateResetRelevance();
        });
        const shiftInput = this.addPercentageInput(form, "Shift (PWM)", (value) => {
            this.waveShaperCurve.setShift(value);
            this.syncWaveShaperCurve();
            this.notifyChange();
            updateResetRelevance();
        });

        form.appendChild(reset);
        form.addEventListener("reset", () => {
            slopeInput.value = "50";
            shiftInput.value = "50";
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
        if (this.waveShaper) {
            this.waveShaper.curve = this.waveShaperCurve.curve;
        }
    }

    private addPercentageInput(
        container: HTMLElement,
        labelText: string,
        update: (value: number) => void,
    ): HTMLInputElement {
        const label = document.createElement("label");
        label.appendChild(document.createTextNode(`${labelText}: `));
        const input = label.appendChild(document.createElement("input"));
        input.type = "number";
        input.min = "0";
        input.max = "100";
        input.step = "1";
        input.value = "50";
        input.defaultValue = "50";
        input.setAttribute("aria-label", `${labelText} percentage`);
        input.addEventListener("input", () => {
            const value = parseOptionalClamped(input.value, 0, 100);
            if (value !== null) {
                update(value);
            }
        });
        input.addEventListener("change", () => {
            const value = parseClamped(input.value, 0, 100, 50);
            input.value = String(value);
            update(value);
        });
        label.appendChild(document.createTextNode("%"));
        container.appendChild(label);
        return input;
    }

    static createGainInput(
        initialValue: number,
        onValue: (value: number) => void,
        onChange?: () => void,
        labelText = "Gain",
    ): GainControl {
        const text = document.createTextNode("");
        const input = document.createElement("input");
        input.type = "range";
        input.min = "0";
        input.max = "3";
        input.step = "0.05";
        const initial = parseClamped(String(initialValue), 0, 3, DEFAULT_GAIN);
        input.value = String(initial);
        input.setAttribute("aria-label", labelText);
        const apply = (notify: boolean) => {
            const value = parseClamped(input.value, 0, 3, DEFAULT_GAIN);
            input.value = String(value);
            onValue(value);
            text.nodeValue = formatGainPercent(value);
            if (notify) {
                onChange?.();
            }
        };
        input.addEventListener("input", () => apply(true));
        input.addEventListener("change", () => apply(true));
        text.nodeValue = formatGainPercent(initial);
        onValue(initial);

        const label = document.createElement("label");
        label.className = "gain-control";
        label.appendChild(input);
        label.appendChild(text);
        return { element: label, input };
    }
}

