export interface VoiceInfo {
    id: string;
    name: string;
}
export interface ProviderVoiceConfig {
    voices: Array<string | VoiceInfo>;
    defaultVoice: string;
    models: string[];
    /** Provider supports codec selection (e.g. xAI) */
    supportsCodec?: boolean;
    /** Provider supports xAI-style speech tags ([pause], <whisper>, etc.) */
    supportsSpeechTags?: boolean;
    /** Provider supports playback speed control */
    supportsSpeed?: boolean;
}
export interface VoiceConfigResponse {
    providers: Record<string, ProviderVoiceConfig>;
}
export interface TTSGenerateOptions {
    text: string;
    provider: string;
    voice?: string;
    model?: string;
    /** Playback speed multiplier (0.25–4.0). Provider must support it. */
    speed?: number;
    /** Audio codec: "mp3" | "wav" | "pcm" | "mulaw" | "alaw". Provider must support it. */
    codec?: string;
    /** Sample rate in Hz (e.g. 24000). Provider must support it. */
    sampleRate?: number;
    /** Language code or "auto". Provider must support it. */
    language?: string;
}
export interface GeneratedAudio {
    id: string;
    text: string;
    audioUrl: string;
    provider: string;
    voice: string;
    model: string;
    codec?: string;
    timestamp: number;
}
export interface BatchTTSOptions extends Omit<TTSGenerateOptions, 'text'> {
    texts: string[];
    /** Called after each audio clip is ready. */
    onAudio?: (audio: GeneratedAudio) => void;
    /** AbortSignal to cancel mid-batch. */
    signal?: AbortSignal;
}
export interface BatchTTSResult {
    audio: GeneratedAudio[];
    successCount: number;
    errorCount: number;
    errors: string[];
}
export interface TTSGeneratorConfig {
    /**
     * Base URL of your API gateway, without trailing slash.
     * e.g. "https://api.dr.eamer.dev/v1"
     */
    baseUrl: string;
    /** Default headers added to every request. */
    headers?: Record<string, string>;
    /** Endpoint path for TTS generation. Default: "/llm/speech" */
    generatePath?: string;
    /** Endpoint path for fetching voice config. Default: "/llm/speech/voices" */
    voicesPath?: string;
    /** Request timeout in ms. Default: 60_000 */
    timeoutMs?: number;
}
/**
 * Built-in xAI speech tags.
 * Use insertSpeechTag() or the tag strings directly in your text.
 */
export declare const SPEECH_TAGS: {
    readonly pause: "[pause]";
    readonly breath: "[breath]";
    readonly laugh: "[laugh]";
    readonly sigh: "[sigh]";
    readonly cough: "[cough]";
    readonly soft: {
        readonly open: "<soft>";
        readonly close: "</soft>";
    };
    readonly whisper: {
        readonly open: "<whisper>";
        readonly close: "</whisper>";
    };
    readonly emphasis: {
        readonly open: "<emphasis>";
        readonly close: "</emphasis>";
    };
};
/**
 * Wrap a piece of text in an xAI speech tag.
 *
 * @example
 * wrapWithTag('hello world', 'whisper') // '<whisper>hello world</whisper>'
 * wrapWithTag('', 'pause')              // '[pause]'
 */
export declare function wrapWithTag(text: string, tag: keyof typeof SPEECH_TAGS): string;
/**
 * Headless text-to-speech generator.
 *
 * @example
 * const tts = new TTSGenerator({ baseUrl: 'https://api.dr.eamer.dev/v1' });
 * const audio = await tts.generate({ text: 'Hello world', provider: 'openai', voice: 'alloy' });
 * // audio.audioUrl is a URL you can play or download
 */
export declare class TTSGenerator {
    private readonly config;
    constructor(config: TTSGeneratorConfig);
    /**
     * Fetch available voices and provider capabilities from the API gateway.
     * Useful for populating provider/voice selectors.
     */
    getVoiceConfig(): Promise<VoiceConfigResponse>;
    /**
     * Get normalized voice list for a provider config.
     * Converts both string and VoiceInfo formats to VoiceInfo[].
     */
    normalizeVoices(config: ProviderVoiceConfig): VoiceInfo[];
    /** Generate audio for a single text string. */
    generate(options: TTSGenerateOptions): Promise<GeneratedAudio>;
    /**
     * Generate audio for multiple texts in sequence.
     * Each audio clip is returned as soon as it's ready via `onAudio`.
     */
    generateBatch(options: BatchTTSOptions): Promise<BatchTTSResult>;
}
