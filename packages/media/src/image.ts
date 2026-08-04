// ============================================================
// image.ts — ImageGenerator
// Headless image generation: API calls, batching, seed control
// Extracted from ux-glm-chat ImageGenPanel.tsx
// ============================================================

import { withAutoRetry, type AutoRetryOptions, type AutoRetryResult } from './retry.js';

// ── Provider-specific param shapes ───────────────────────────────────────────

export interface XaiImageParams {
  /** Aspect ratio string, e.g. "16:9", "1:1". Default: "1:1" */
  aspectRatio?: string;
  /** Resolution: "1k" | "2k". Default: "1k" */
  resolution?: string;
}

export interface OpenAiImageParams {
  /** Size string. For gpt-image-1: "1024x1024" | "1024x1536" | "1536x1024" | "auto".
   *  For dall-e-3: "1024x1024" | "1792x1024" | "1024x1792". Default: "1024x1024" */
  size?: string;
  /** Quality. For gpt-image-1: "low" | "medium" | "high".
   *  For dall-e-3: "standard" | "hd". Default: "medium" */
  quality?: string;
  /** Style (dall-e-3 only): "vivid" | "natural". Default: "vivid" */
  style?: 'vivid' | 'natural';
}

export interface GeminiImageParams {
  /** Aspect ratio: "1:1" | "3:4" | "4:3" | "9:16" | "16:9". Default: "1:1" */
  aspectRatio?: string;
  /** Text describing what to exclude from the image */
  negativePrompt?: string;
}

/** Union of all provider-specific params */
export type ProviderImageParams = XaiImageParams | OpenAiImageParams | GeminiImageParams;

// ── Core types ────────────────────────────────────────────────────────────────

export interface ImageGenerateOptions {
  prompt: string;
  provider: string;
  model?: string;
  /** Seed for reproducibility (provider support varies). */
  seed?: number;
  /** Provider-specific parameters. */
  params?: ProviderImageParams;
}

export interface GeneratedImage {
  url: string;
  prompt: string;
  provider: string;
  model: string;
  /** Provider-revised prompt, if returned. */
  revisedPrompt?: string;
  /** Whether auto-retry rewrote the original prompt. */
  wasRewritten?: boolean;
  /** The rewritten prompt, if wasRewritten is true. */
  rewrittenPrompt?: string;
  /** Number of generation attempts. */
  totalAttempts: number;
  timestamp: number;
}

export interface BatchGenerateOptions extends ImageGenerateOptions {
  /** Number of images to generate. Default: 1 */
  quantity?: number;
  /** Number of images per API call (max 4). Default: 4 */
  batchSize?: number;
  /** Abort signal to cancel in-flight batches. */
  signal?: AbortSignal;
  /** Called after each batch completes with progress info. */
  onProgress?: (done: number, total: number) => void;
  /** Called each time an image is ready (before the batch completes). */
  onImage?: (image: GeneratedImage) => void;
  /** Auto-retry options for moderation failures. */
  retryOptions?: AutoRetryOptions;
}

export interface BatchGenerateResult {
  images: GeneratedImage[];
  successCount: number;
  errorCount: number;
  errors: string[];
}

// ── ImageGeneratorConfig ──────────────────────────────────────────────────────

export interface ImageGeneratorConfig {
  /**
   * Base URL of your API gateway, without trailing slash.
   * e.g. "https://api.example.com/v1"
   */
  baseUrl: string;
  /** Default headers added to every request (e.g. Authorization). */
  headers?: Record<string, string>;
  /** Endpoint path for image generation. Default: "/llm/images/generate" */
  generatePath?: string;
  /** Request timeout in ms. Default: 120_000 (2 min) */
  timeoutMs?: number;
}

// ── ImageGenerator ────────────────────────────────────────────────────────────

/**
 * Headless image generator. Works with any API that follows the standard
 * request/response shape described in the IO Suite docs.
 *
 * @example
 * const gen = new ImageGenerator({ baseUrl: 'https://api.dr.eamer.dev/v1' });
 * const images = await gen.generate({ prompt: 'a red fox', provider: 'openai' });
 */
export class ImageGenerator {
  private readonly config: Required<ImageGeneratorConfig>;

  constructor(config: ImageGeneratorConfig) {
    this.config = {
      generatePath: '/llm/images/generate',
      headers: {},
      timeoutMs: 120_000,
      ...config,
    };
  }

  /**
   * Generate a single image. Returns an array because some providers return
   * multiple images for n=1 requests.
   */
  async generate(options: ImageGenerateOptions): Promise<GeneratedImage[]> {
    const result = await this._generateWithRetry(options);
    return result;
  }

  /**
   * Generate multiple images with batching, progress callbacks, and abort support.
   * Images are returned as they are ready via `onImage`.
   */
  async generateBatch(options: BatchGenerateOptions): Promise<BatchGenerateResult> {
    const {
      quantity = 1,
      batchSize: maxBatch = 4,
      signal,
      onProgress,
      onImage,
      retryOptions,
      ...baseOptions
    } = options;

    const images: GeneratedImage[] = [];
    const errors: string[] = [];
    let done = 0;
    let remaining = quantity;
    let consecutiveFailures = 0;

    while (remaining > 0 && !signal?.aborted) {
      const n = Math.min(remaining, maxBatch);

      try {
        const batch = await this._generateWithRetry(
          { ...baseOptions, params: { ...(baseOptions.params as object), n } as ProviderImageParams },
          retryOptions,
        );

        consecutiveFailures = 0;
        for (const img of batch) {
          images.push(img);
          onImage?.(img);
        }
        done += batch.length || n;
      } catch (err) {
        consecutiveFailures++;
        const msg = err instanceof Error ? err.message : 'Generation failed';
        const truncated = msg.length > 200 ? msg.slice(0, 200) + '...' : msg;
        errors.push(truncated);
        done += n;

        // Stop if two consecutive batches fail — prompt is consistently rejected
        if (consecutiveFailures >= 2 && remaining > n) break;
      }

      remaining -= n;
      onProgress?.(Math.min(done, quantity), quantity);

      // Small courtesy delay between batches
      if (remaining > 0 && !signal?.aborted) {
        await new Promise((r) => setTimeout(r, 500));
      }
    }

    return {
      images,
      successCount: images.length,
      errorCount: errors.length,
      errors,
    };
  }

  // ── Private ──────────────────────────────────────────────────────────────

  private async _generateWithRetry(
    options: ImageGenerateOptions & { params?: ProviderImageParams & { n?: number } },
    retryOptions?: AutoRetryOptions,
  ): Promise<GeneratedImage[]> {
    if (!retryOptions?.rewritePrompt) {
      // No auto-retry — just generate
      return this._callApi(options);
    }

    const { result, rewrittenPrompt, attempts }: AutoRetryResult<GeneratedImage[]> =
      await withAutoRetry(
        (prompt) => this._callApi({ ...options, prompt }),
        options.prompt,
        retryOptions,
      );

    return result.map((img) => ({
      ...img,
      wasRewritten: !!rewrittenPrompt,
      rewrittenPrompt,
      totalAttempts: attempts,
    }));
  }

  private async _callApi(
    options: ImageGenerateOptions & { params?: ProviderImageParams & { n?: number } },
  ): Promise<GeneratedImage[]> {
    const { prompt, provider, model, seed, params } = options;

    const body: Record<string, unknown> = {
      prompt,
      provider,
      ...(model ? { model } : {}),
    };

    // Spread provider-specific params
    if (params) {
      const { n, ...rest } = params as Record<string, unknown>;
      Object.assign(body, rest);
      if (n !== undefined) body.n = n;
    }

    if (seed !== undefined) body.seed = seed;

    const url = `${this.config.baseUrl}${this.config.generatePath}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.config.headers,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({ error: res.statusText })) as { error?: string };
        throw new Error(data.error || `Generation failed (${res.status})`);
      }

      const data = await res.json() as {
        images?: string[];
        url?: string;
        revised_prompt?: string;
      };

      const urls: string[] = data.images || (data.url ? [data.url] : []);
      const now = Date.now();

      return urls.map((imgUrl) => ({
        url: imgUrl,
        prompt,
        provider,
        model: model || '',
        revisedPrompt: data.revised_prompt,
        wasRewritten: false,
        totalAttempts: 1,
        timestamp: now,
      }));
    } finally {
      clearTimeout(timeout);
    }
  }
}
