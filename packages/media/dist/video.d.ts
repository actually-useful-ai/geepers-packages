export interface XaiVideoParams {
    /** Duration in seconds: 4 | 6 | 8 | 10. Default: 6 */
    duration?: number;
    /** Resolution: "auto" | "720p" | "1080p". Default: "auto" */
    resolution?: string;
    /** Aspect ratio: "16:9" | "9:16" | "1:1" | "4:3" | "3:4". Default: "16:9" */
    aspectRatio?: string;
}
export interface OpenAiVideoParams {
    /** Duration in seconds: 5 | 10 | 15 | 20. Default: 10 */
    seconds?: number;
    /** Size: "1280x720" | "720x1280" | "1920x1080" | "1080x1920". Default: "1920x1080" */
    size?: string;
}
export type ProviderVideoParams = XaiVideoParams | OpenAiVideoParams;
export type VideoJobStatus = 'processing' | 'done' | 'error';
export interface VideoJob {
    id: string;
    prompt: string;
    provider: string;
    model: string;
    requestId: string;
    status: VideoJobStatus;
    videoUrl?: string;
    error?: string;
    startedAt: number;
    completedAt?: number;
}
export interface VideoGenerateOptions {
    prompt: string;
    provider: string;
    model?: string;
    params?: ProviderVideoParams;
}
export interface BatchVideoOptions extends VideoGenerateOptions {
    /** Number of videos to generate in parallel. Default: 1 */
    quantity?: number;
    /** Called when a job's status changes. */
    onJobUpdate?: (job: VideoJob) => void;
}
export interface VideoGeneratorConfig {
    /**
     * Base URL of your API gateway, without trailing slash.
     * e.g. "https://api.example.com/v1"
     */
    baseUrl: string;
    /** Default headers added to every request. */
    headers?: Record<string, string>;
    /** Endpoint path for starting video generation. Default: "/llm/video/generate" */
    generatePath?: string;
    /** Endpoint path for polling job status. Default: "/llm/video/status" */
    statusPath?: string;
    /** Endpoint path for extending a video. Default: "/llm/video/extend" */
    extendPath?: string;
    /** How often to poll for status, in ms. Default: 5_000 */
    pollIntervalMs?: number;
    /** Maximum total polling time before giving up, in ms. Default: 600_000 (10 min) */
    pollTimeoutMs?: number;
}
/**
 * Headless video generator with polling-based completion.
 *
 * Generation is async: `start()` fires the request and returns a job with a
 * `requestId`. `poll()` checks the status until the video is ready or an error
 * is returned. `generate()` wraps both steps and resolves when the video URL
 * is available.
 *
 * @example
 * const gen = new VideoGenerator({ baseUrl: 'https://api.dr.eamer.dev/v1' });
 *
 * // Option A — fire and poll (for UI updates)
 * const job = await gen.start({ prompt: 'ocean waves', provider: 'xai' });
 * const done = await gen.poll(job.requestId, job.provider);
 *
 * // Option B — wait for completion
 * const video = await gen.generate({ prompt: 'ocean waves', provider: 'xai' });
 */
export declare class VideoGenerator {
    private readonly config;
    constructor(config: VideoGeneratorConfig);
    /**
     * Start a video generation job. Returns a VideoJob in "processing" status.
     * The job's `requestId` can be passed to `poll()` to wait for completion.
     */
    start(options: VideoGenerateOptions): Promise<VideoJob>;
    /**
     * Poll a video job until it completes or times out.
     * Returns the completed VideoJob with `videoUrl` set.
     *
     * @param requestId - The requestId returned by `start()`
     * @param provider - The provider used for generation
     * @param onUpdate - Optional callback called on every status check
     */
    poll(requestId: string, provider: string, onUpdate?: (status: VideoJobStatus, videoUrl?: string) => void): Promise<{
        videoUrl: string;
        completedAt: number;
    }>;
    /**
     * Convenience method: start generation and wait for the video to be ready.
     * Resolves with the completed VideoJob.
     */
    generate(options: VideoGenerateOptions, onUpdate?: (job: VideoJob) => void): Promise<VideoJob>;
    /**
     * Generate multiple videos in parallel.
     * Returns an array of completed VideoJobs.
     */
    generateBatch(options: BatchVideoOptions): Promise<VideoJob[]>;
    /**
     * Extend an existing video (xAI only).
     * Returns a new VideoJob in "processing" status.
     */
    extend(videoUrl: string, provider?: string): Promise<VideoJob>;
    private _checkStatus;
}
