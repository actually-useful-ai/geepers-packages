// ============================================================
// video.ts — VideoGenerator
// Headless video generation with polling-based completion
// Extracted from ux-glm-chat VideoGenPanel.tsx
// ============================================================

// ── Types ─────────────────────────────────────────────────────────────────────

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

// ── VideoGenerator ────────────────────────────────────────────────────────────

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
export class VideoGenerator {
  private readonly config: Required<VideoGeneratorConfig>;

  constructor(config: VideoGeneratorConfig) {
    this.config = {
      generatePath: '/llm/video/generate',
      statusPath: '/llm/video/status',
      extendPath: '/llm/video/extend',
      headers: {},
      pollIntervalMs: 5_000,
      pollTimeoutMs: 600_000,
      ...config,
    };
  }

  /**
   * Start a video generation job. Returns a VideoJob in "processing" status.
   * The job's `requestId` can be passed to `poll()` to wait for completion.
   */
  async start(options: VideoGenerateOptions): Promise<VideoJob> {
    const { prompt, provider, model, params } = options;

    const body: Record<string, unknown> = {
      prompt,
      provider,
      ...(model ? { model } : {}),
      ...(params as object | undefined),
    };

    const url = `${this.config.baseUrl}${this.config.generatePath}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...this.config.headers },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: res.statusText })) as { error?: string };
      throw new Error(data.error || `Video generation failed (${res.status})`);
    }

    const data = await res.json() as { requestId?: string };
    if (!data.requestId) throw new Error('No requestId returned from video generation API');

    return {
      id: `video-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      prompt,
      provider,
      model: model || '',
      requestId: data.requestId,
      status: 'processing',
      startedAt: Date.now(),
    };
  }

  /**
   * Poll a video job until it completes or times out.
   * Returns the completed VideoJob with `videoUrl` set.
   *
   * @param requestId - The requestId returned by `start()`
   * @param provider - The provider used for generation
   * @param onUpdate - Optional callback called on every status check
   */
  async poll(
    requestId: string,
    provider: string,
    onUpdate?: (status: VideoJobStatus, videoUrl?: string) => void,
  ): Promise<{ videoUrl: string; completedAt: number }> {
    const deadline = Date.now() + this.config.pollTimeoutMs;

    while (Date.now() < deadline) {
      const status = await this._checkStatus(requestId, provider);

      if (status.status === 'done' && status.videoUrl) {
        onUpdate?.('done', status.videoUrl);
        return { videoUrl: status.videoUrl, completedAt: Date.now() };
      }

      if (status.status === 'error') {
        onUpdate?.('error');
        throw new Error(status.error || 'Video generation failed');
      }

      onUpdate?.('processing');
      await new Promise((r) => setTimeout(r, this.config.pollIntervalMs));
    }

    throw new Error(
      `Video generation timed out after ${this.config.pollTimeoutMs / 1000}s (requestId: ${requestId})`,
    );
  }

  /**
   * Convenience method: start generation and wait for the video to be ready.
   * Resolves with the completed VideoJob.
   */
  async generate(
    options: VideoGenerateOptions,
    onUpdate?: (job: VideoJob) => void,
  ): Promise<VideoJob> {
    const job = await this.start(options);
    onUpdate?.(job);

    const { videoUrl, completedAt } = await this.poll(
      job.requestId,
      job.provider,
      (status, url) => {
        onUpdate?.({ ...job, status, videoUrl: url, completedAt: status === 'done' ? Date.now() : undefined });
      },
    );

    const completedJob: VideoJob = { ...job, status: 'done', videoUrl, completedAt };
    onUpdate?.(completedJob);
    return completedJob;
  }

  /**
   * Generate multiple videos in parallel.
   * Returns an array of completed VideoJobs.
   */
  async generateBatch(options: BatchVideoOptions): Promise<VideoJob[]> {
    const { quantity = 1, onJobUpdate, ...base } = options;

    const promises = Array.from({ length: quantity }, (_, i) =>
      this.generate(
        {
          ...base,
          prompt: quantity > 1 ? `${base.prompt} (${i + 1}/${quantity})` : base.prompt,
        },
        onJobUpdate,
      ).catch((err): VideoJob => ({
        id: `video-err-${Date.now()}-${i}`,
        prompt: base.prompt,
        provider: base.provider,
        model: base.model || '',
        requestId: '',
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
        startedAt: Date.now(),
        completedAt: Date.now(),
      })),
    );

    return Promise.all(promises);
  }

  /**
   * Extend an existing video (xAI only).
   * Returns a new VideoJob in "processing" status.
   */
  async extend(videoUrl: string, provider = 'xai'): Promise<VideoJob> {
    const url = `${this.config.baseUrl}${this.config.extendPath}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...this.config.headers },
      body: JSON.stringify({ video_url: videoUrl, provider }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: res.statusText })) as { error?: string };
      throw new Error(data.error || 'Video extend failed');
    }

    const data = await res.json() as { requestId?: string };
    if (!data.requestId) throw new Error('No requestId returned from extend API');

    return {
      id: `video-ext-${Date.now()}`,
      prompt: '(extended)',
      provider,
      model: '',
      requestId: data.requestId,
      status: 'processing',
      startedAt: Date.now(),
    };
  }

  // ── Private ──────────────────────────────────────────────────────────────

  private async _checkStatus(
    requestId: string,
    provider: string,
  ): Promise<{ status: VideoJobStatus; videoUrl?: string; error?: string }> {
    const url = `${this.config.baseUrl}${this.config.statusPath}/${requestId}?provider=${encodeURIComponent(provider)}`;
    const res = await fetch(url, { headers: this.config.headers });

    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: res.statusText })) as { error?: string };
      throw new Error(data.error || `Status check failed (${res.status})`);
    }

    return res.json() as Promise<{ status: VideoJobStatus; videoUrl?: string; error?: string }>;
  }
}
