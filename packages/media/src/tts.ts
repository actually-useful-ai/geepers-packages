// ============================================================
// tts.ts — TTSGenerator
// Headless text-to-speech: multi-voice, multi-provider, batch
// Extracted from ux-glm-chat TTSPanel.tsx
// ============================================================

// ── Types ─────────────────────────────────────────────────────────────────────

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

// ── Speech tag helpers ────────────────────────────────────────────────────────

/**
 * Built-in xAI speech tags.
 * Use insertSpeechTag() or the tag strings directly in your text.
 */
export const SPEECH_TAGS = {
  pause: '[pause]',
  breath: '[breath]',
  laugh: '[laugh]',
  sigh: '[sigh]',
  cough: '[cough]',
  soft: { open: '<soft>', close: '</soft>' },
  whisper: { open: '<whisper>', close: '</whisper>' },
  emphasis: { open: '<emphasis>', close: '</emphasis>' },
} as const;

/**
 * Wrap a piece of text in an xAI speech tag.
 *
 * @example
 * wrapWithTag('hello world', 'whisper') // '<whisper>hello world</whisper>'
 * wrapWithTag('', 'pause')              // '[pause]'
 */
export function wrapWithTag(text: string, tag: keyof typeof SPEECH_TAGS): string {
  const spec = SPEECH_TAGS[tag];
  if (typeof spec === 'string') return spec;
  return `${spec.open}${text}${spec.close}`;
}

// ── TTSGenerator ──────────────────────────────────────────────────────────────

/**
 * Headless text-to-speech generator.
 *
 * @example
 * const tts = new TTSGenerator({ baseUrl: 'https://api.dr.eamer.dev/v1' });
 * const audio = await tts.generate({ text: 'Hello world', provider: 'openai', voice: 'alloy' });
 * // audio.audioUrl is a URL you can play or download
 */
export class TTSGenerator {
  private readonly config: Required<TTSGeneratorConfig>;

  constructor(config: TTSGeneratorConfig) {
    this.config = {
      generatePath: '/llm/speech',
      voicesPath: '/llm/speech/voices',
      headers: {},
      timeoutMs: 60_000,
      ...config,
    };
  }

  /**
   * Fetch available voices and provider capabilities from the API gateway.
   * Useful for populating provider/voice selectors.
   */
  async getVoiceConfig(): Promise<VoiceConfigResponse> {
    const url = `${this.config.baseUrl}${this.config.voicesPath}`;
    const res = await fetch(url, { headers: this.config.headers });
    if (!res.ok) throw new Error(`Failed to fetch voice config (${res.status})`);
    return res.json() as Promise<VoiceConfigResponse>;
  }

  /**
   * Get normalized voice list for a provider config.
   * Converts both string and VoiceInfo formats to VoiceInfo[].
   */
  normalizeVoices(config: ProviderVoiceConfig): VoiceInfo[] {
    return config.voices.map((v) =>
      typeof v === 'string' ? { id: v, name: v } : v,
    );
  }

  /** Generate audio for a single text string. */
  async generate(options: TTSGenerateOptions): Promise<GeneratedAudio> {
    const {
      text,
      provider,
      voice = '',
      model = '',
      speed,
      codec,
      sampleRate,
      language,
    } = options;

    if (!text.trim()) throw new Error('Text is required');

    const body: Record<string, unknown> = {
      text: text.trim(),
      provider,
      voice,
      model,
    };

    if (speed !== undefined && speed !== 1.0) body.speed = speed;
    if (codec !== undefined) body.codec = codec;
    if (sampleRate !== undefined) body.sample_rate = sampleRate;
    if (language !== undefined) body.language = language;

    const url = `${this.config.baseUrl}${this.config.generatePath}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.config.headers },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({ error: res.statusText })) as { error?: string };
        throw new Error(data.error || `TTS failed (${res.status})`);
      }

      const data = await res.json() as { audioUrl?: string; codec?: string };
      if (!data.audioUrl) throw new Error('No audioUrl returned from TTS API');

      return {
        id: `tts_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text: text.trim(),
        audioUrl: data.audioUrl,
        provider,
        voice,
        model,
        codec: data.codec,
        timestamp: Date.now(),
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Generate audio for multiple texts in sequence.
   * Each audio clip is returned as soon as it's ready via `onAudio`.
   */
  async generateBatch(options: BatchTTSOptions): Promise<BatchTTSResult> {
    const { texts, onAudio, signal, ...baseOptions } = options;
    const audio: GeneratedAudio[] = [];
    const errors: string[] = [];

    for (const text of texts) {
      if (signal?.aborted) break;
      if (!text.trim()) continue;

      try {
        const result = await this.generate({ ...baseOptions, text });
        audio.push(result);
        onAudio?.(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'TTS failed';
        errors.push(msg);
      }
    }

    return {
      audio,
      successCount: audio.length,
      errorCount: errors.length,
      errors,
    };
  }
}
