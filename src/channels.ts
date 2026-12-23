import { Channel } from "./channel";

export class Channels {
    readonly channelMerger: ChannelMergerNode;
    readonly limiter: DynamicsCompressorNode;
    readonly element: HTMLElement = document.createElement('div');
    readonly channels: Channel[];

    constructor(audioContext: AudioContext) {
        const channelCount = audioContext.destination.channelCount;
        this.channelMerger = audioContext.createChannelMerger(channelCount);
        this.channels = Array.from({ length: channelCount }, (_, index) => new Channel(audioContext, index));
        for (let i = 0; i < channelCount; ++i) {
            const channel = this.channels[i];
            channel.gain.connect(this.channelMerger, 0, i);
            this.element.appendChild(channel.element);
        }

        // Acts as a safety limiter so multiple generators cannot clip or get painfully loud.
        this.limiter = audioContext.createDynamicsCompressor();
        this.limiter.threshold.value = -3;
        this.limiter.knee.value = 0;
        this.limiter.ratio.value = 20;
        this.limiter.attack.value = 0.003;
        this.limiter.release.value = 0.25;
        this.channelMerger.connect(this.limiter);
        this.limiter.connect(audioContext.destination);
    }
}
