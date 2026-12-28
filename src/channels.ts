import { Channel } from "./channel";

const DEFAULT_CHANNEL_COUNT = 2;

export interface ChannelsOptions {
    channelCount?: number;
    requestAudio?: () => void;
}

export class Channels {
    readonly element: HTMLElement = document.createElement("div");
    readonly channels: Channel[] = [];
    private readonly requestAudio: (() => void) | undefined;
    private masterHold = false;
    private channelMerger: ChannelMergerNode | null = null;
    private limiter: DynamicsCompressorNode | null = null;

    constructor(options: ChannelsOptions = {}) {
        this.requestAudio = options.requestAudio;
        const channelCount = Math.max(1, Math.round(options.channelCount ?? DEFAULT_CHANNEL_COUNT));
        for (let index = 0; index < channelCount; ++index) {
            this.appendChannel(index);
        }
    }

    /** Holds (mutes) every generator without changing its own HOLD setting. */
    setMasterHold(held: boolean): void {
        this.masterHold = held;
        for (const channel of this.channels) {
            channel.setMasterHold(held);
        }
        if (!held && this.channels.some((channel) => channel.hasAudibleGenerators())) {
            this.requestAudio?.();
        }
    }

    attach(audioContext: AudioContext): void {
        if (this.channelMerger) {
            return;
        }
        const channelCount = Math.max(1, audioContext.destination.channelCount);
        this.ensureChannelCount(channelCount);

        const merger = audioContext.createChannelMerger(channelCount);
        // Acts as a safety limiter so multiple generators cannot clip or get painfully loud.
        const limiter = audioContext.createDynamicsCompressor();
        limiter.threshold.value = -3;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.25;
        merger.connect(limiter);
        limiter.connect(audioContext.destination);
        this.channelMerger = merger;
        this.limiter = limiter;

        this.channels.forEach((channel, index) => channel.attach(audioContext, merger, index));
    }

    detach(): void {
        for (const channel of this.channels) {
            channel.detach();
        }
        this.channelMerger?.disconnect();
        this.limiter?.disconnect();
        this.channelMerger = null;
        this.limiter = null;
    }

    private appendChannel(index: number): Channel {
        const channel = new Channel(index, {
            requestAudio: this.requestAudio,
            masterHold: this.masterHold,
        });
        this.channels.push(channel);
        this.element.appendChild(channel.element);
        return channel;
    }

    private ensureChannelCount(count: number): void {
        while (this.channels.length < count) {
            this.appendChannel(this.channels.length);
        }
        while (this.channels.length > count) {
            const channel = this.channels.pop();
            if (!channel) {
                break;
            }
            channel.dispose();
            channel.element.remove();
        }
    }
}
