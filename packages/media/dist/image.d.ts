import { type AutoRetryOptions } from './retry.js';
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
/**
 * Headless image generator. Works with any API that follows the standard
 * request/response shape described in the IO Suite docs.
 *
 * @example
 * const gen = new ImageGenerator({ baseUrl: 'https://api.dr.eamer.dev/v1' });
 * const images = await gen.generate({ prompt: 'a red fox', provider: 'openai' });
 */
export declare class ImageGenerator {
    private readonly config;
    constructor(config: ImageGeneratorConfig);
    /**
     * Generate a single image. Returns an array because some providers return
     * multiple images for n=1 requests.
     */
    generate(options: ImageGenerateOptions): Promise<GeneratedImage[]>;
    /**
     * Generate multiple images with batching, progress callbacks, and abort support.
     * Images are returned as they are ready via `onImage`.
     */
    generateBatch(options: BatchGenerateOptions): Promise<BatchGenerateResult>;
    private _generateWithRetry;
    private _callApi;
}
