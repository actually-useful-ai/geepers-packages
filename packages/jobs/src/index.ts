// ============================================================
// @geepers/jobs — Framework-agnostic async job tracking
// Extracted from geepers-chat JobContext
// ============================================================

import { EventEmitter } from 'events';

// ── Types ────────────────────────────────────────────────────────────────────

export type JobStatus = 'pending' | 'processing' | 'done' | 'error';

/** Built-in job types; you can extend with your own string literals */
export type JobType = 'image' | 'video' | 'tts' | 'research' | (string & {});

export interface BaseJob {
  id: string;
  type: JobType;
  status: JobStatus;
  prompt: string;
  provider?: string;
  model?: string;
  startedAt: number;
  completedAt?: number;
  error?: string;
  /** Opaque storage reference — attach anything you like */
  meta?: Record<string, unknown>;
}

export interface ImageJob extends BaseJob {
  type: 'image';
  url?: string;
  revised_prompt?: string;
}

export interface VideoJob extends BaseJob {
  type: 'video';
  /** External request ID used for polling */
  requestId: string;
  videoUrl?: string;
}

export interface TTSJob extends BaseJob {
  type: 'tts';
  audioUrl?: string;
  voice?: string;
}

export interface ResearchJob extends BaseJob {
  type: 'research';
  reportUrl?: string;
  agentCount?: number;
}

/** Union of all built-in job shapes. Add your own via intersection/union if needed. */
export type Job = ImageJob | VideoJob | TTSJob | ResearchJob | BaseJob;

// ── Poll config ───────────────────────────────────────────────────────────────

export interface PollConfig {
  /** How often to poll (ms) when the tab/process is active. Default: 5000 */
  activeInterval?: number;
  /** How often to poll (ms) when the tab is hidden. Default: 15000 */
  hiddenInterval?: number;
  /** How often to poll (ms) on network error. Default: 10000 */
  errorInterval?: number;
  /**
   * Async function that fetches the current status of a job.
   * Return `{ status, result? }` where status maps to JobStatus values
   * (or 'failed'/'expired' which map to 'error').
   */
  pollFn: (job: Job) => Promise<PollResult>;
}

export interface PollResult {
  /** 'pending' | 'processing' | 'done' | 'failed' | 'error' | 'expired' */
  status: string;
  /** Partial job fields to merge in on completion */
  result?: Partial<Job>;
  error?: string;
}

// ── Manager options ───────────────────────────────────────────────────────────

export interface JobManagerOptions {
  /**
   * localStorage key for persisting active jobs across page reloads.
   * If omitted (or running in Node), persistence is disabled.
   */
  storageKey?: string;
  /**
   * Only jobs matching this filter are persisted to localStorage.
   * Default: persist all jobs that are pending or processing.
   */
  persistFilter?: (job: Job) => boolean;
  /**
   * Default poll configuration applied to `startPolling()` unless overridden per-call.
   */
  defaultPollConfig?: Omit<PollConfig, 'pollFn'>;
  /**
   * Called when a poll reaches a terminal state (done/error) and there is
   * no pollFn provided. Optional convenience notification hook.
   */
  onNotify?: (message: string, level: 'success' | 'error' | 'info') => void;
}

// ── JobManager ───────────────────────────────────────────────────────────────

/**
 * Framework-agnostic async job manager with EventEmitter pattern.
 *
 * Works in any JS environment (browser, Node, Deno). Optionally persists
 * active jobs to localStorage so polling can resume after a page reload.
 *
 * @example
 * ```ts
 * const manager = new JobManager({ storageKey: 'my-app-jobs' });
 *
 * manager.onJobComplete(job => {
 *   console.log('Job done!', job);
 * });
 *
 * const job = manager.addJob({
 *   id: crypto.randomUUID(),
 *   type: 'image',
 *   status: 'pending',
 *   prompt: 'A sunset over mountains',
 *   startedAt: Date.now(),
 * });
 *
 * manager.startPolling(job.id, {
 *   pollFn: async (j) => {
 *     const res = await fetch(`/api/status/${j.id}`);
 *     const data = await res.json();
 *     return { status: data.status, result: { url: data.url } };
 *   },
 * });
 * ```
 */
export class JobManager extends EventEmitter {
  private jobs: Map<string, Job> = new Map();
  private pollTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private activePolls: Map<string, { config: PollConfig }> = new Map();
  private options: JobManagerOptions;

  constructor(options: JobManagerOptions = {}) {
    super();
    this.options = options;
    this._loadPersisted();
  }

  // ── Core CRUD ──────────────────────────────────────────────────────────────

  /**
   * Add a job to the manager. Emits `'job:added'`.
   */
  addJob(job: Job): Job {
    this.jobs.set(job.id, job);
    this._persist();
    this.emit('job:added', job);
    return job;
  }

  /**
   * Merge partial updates into a job. Emits `'job:updated'`.
   * If the new status is 'done' or 'error', also emits `'job:complete'`.
   */
  updateJob(id: string, updates: Partial<Job>): Job | undefined {
    const existing = this.jobs.get(id);
    if (!existing) return undefined;
    const updated = { ...existing, ...updates } as Job;
    this.jobs.set(id, updated);
    this._persist();
    this.emit('job:updated', updated);
    const wasTerminal = existing.status === 'done' || existing.status === 'error';
    const isNowTerminal = updated.status === 'done' || updated.status === 'error';
    if (!wasTerminal && isNowTerminal) {
      this.emit('job:complete', updated);
    }
    return updated;
  }

  /**
   * Remove a job by ID. Stops any active polling for that job.
   * Emits `'job:removed'`.
   */
  removeJob(id: string): void {
    const job = this.jobs.get(id);
    if (!job) return;
    // Stop polling if this was a video/polled job
    if ('requestId' in job) {
      this.stopPolling((job as VideoJob).requestId);
    }
    // Also stop by job id directly
    this._stopPollById(id);
    this.jobs.delete(id);
    this._persist();
    this.emit('job:removed', id);
  }

  /**
   * Get a single job by ID.
   */
  getJob(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  /**
   * Get all jobs, optionally filtered by type.
   */
  getJobs(type?: JobType): Job[] {
    const all = Array.from(this.jobs.values());
    return type ? all.filter(j => j.type === type) : all;
  }

  /**
   * Get the count of jobs in non-terminal states (pending or processing).
   */
  getActiveCount(type?: JobType): number {
    const active = Array.from(this.jobs.values()).filter(
      j => j.status === 'pending' || j.status === 'processing'
    );
    return type ? active.filter(j => j.type === type).length : active.length;
  }

  /**
   * Remove all jobs, optionally filtered by type. Stops polling for removed jobs.
   * Emits `'jobs:cleared'`.
   */
  clearJobs(type?: JobType): void {
    if (type) {
      const toRemove = Array.from(this.jobs.values()).filter(j => j.type === type);
      for (const job of toRemove) {
        if ('requestId' in job) this.stopPolling((job as VideoJob).requestId);
        this._stopPollById(job.id);
        this.jobs.delete(job.id);
      }
    } else {
      this.stopAllPolling();
      this.jobs.clear();
    }
    this._persist();
    this.emit('jobs:cleared', type);
  }

  // ── Event helpers ──────────────────────────────────────────────────────────

  /**
   * Register a callback for job completion (done or error).
   * Returns an unsubscribe function.
   *
   * @example
   * ```ts
   * const unsub = manager.onJobComplete(job => {
   *   if (job.status === 'done') handleSuccess(job);
   * });
   * // later:
   * unsub();
   * ```
   */
  onJobComplete(callback: (job: Job) => void): () => void {
    this.on('job:complete', callback);
    return () => this.off('job:complete', callback);
  }

  /**
   * Register a callback for any job update (added, updated, or completed).
   * Returns an unsubscribe function.
   */
  onJobUpdate(callback: (job: Job) => void): () => void {
    const handler = (job: Job) => callback(job);
    this.on('job:updated', handler);
    this.on('job:added', handler);
    return () => {
      this.off('job:updated', handler);
      this.off('job:added', handler);
    };
  }

  // ── Polling ────────────────────────────────────────────────────────────────

  /**
   * Start polling for a job's completion status.
   *
   * The `pollFn` is called on each interval. It should return a `PollResult`
   * with a `status` field. Terminal statuses (`'done'`, `'failed'`, `'error'`,
   * `'expired'`) stop the poll and mark the job accordingly.
   *
   * @param jobId - The job to poll for
   * @param config - Poll configuration including the required `pollFn`
   */
  startPolling(jobId: string, config: PollConfig): void {
    const job = this.jobs.get(jobId);
    if (!job) return;

    // Index by requestId for video jobs, otherwise by jobId
    const pollKey = 'requestId' in job ? (job as VideoJob).requestId : jobId;
    this.activePolls.set(pollKey, { config });
    this._scheduleNext(pollKey, jobId, config, config.activeInterval ?? 5000);
  }

  /**
   * Stop polling by the poll key (requestId for video jobs, or jobId).
   */
  stopPolling(pollKey: string): void {
    const timer = this.pollTimers.get(pollKey);
    if (timer) {
      clearTimeout(timer);
      this.pollTimers.delete(pollKey);
    }
    this.activePolls.delete(pollKey);
  }

  /**
   * Stop polling for a job by its job ID (searches active polls).
   */
  private _stopPollById(jobId: string): void {
    for (const [key] of this.activePolls) {
      // key might be requestId or jobId — stop by matching job
      const job = this.jobs.get(jobId);
      const pollKey = job && 'requestId' in job ? (job as VideoJob).requestId : jobId;
      if (key === pollKey || key === jobId) {
        this.stopPolling(key);
        return;
      }
    }
  }

  /**
   * Stop all active polling.
   */
  stopAllPolling(): void {
    this.pollTimers.forEach(t => clearTimeout(t));
    this.pollTimers.clear();
    this.activePolls.clear();
  }

  /**
   * Destroy the manager: stop all polling, remove all listeners, clear all jobs.
   */
  destroy(): void {
    this.stopAllPolling();
    this.removeAllListeners();
    this.jobs.clear();
  }

  // ── Internal polling loop ─────────────────────────────────────────────────

  private _scheduleNext(pollKey: string, jobId: string, config: PollConfig, intervalMs: number): void {
    const timer = setTimeout(() => this._doPoll(pollKey, jobId, config), intervalMs);
    this.pollTimers.set(pollKey, timer);
  }

  private async _doPoll(pollKey: string, jobId: string, config: PollConfig): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      this.stopPolling(pollKey);
      return;
    }

    const activeInterval = config.activeInterval ?? this.options.defaultPollConfig?.activeInterval ?? 5000;
    const hiddenInterval = config.hiddenInterval ?? this.options.defaultPollConfig?.hiddenInterval ?? 15000;
    const errorInterval = config.errorInterval ?? this.options.defaultPollConfig?.errorInterval ?? 10000;

    try {
      const result = await config.pollFn(job);
      const status = result.status;

      if (status === 'processing' || status === 'pending') {
        // Respect visibility if in a browser environment
        const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
        this._scheduleNext(pollKey, jobId, config, isHidden ? hiddenInterval : activeInterval);
        this.updateJob(jobId, { status: status as JobStatus });
      } else if (status === 'done') {
        const updates: Partial<Job> = {
          status: 'done',
          completedAt: Date.now(),
          ...(result.result ?? {}),
        };
        this.updateJob(jobId, updates);
        this.pollTimers.delete(pollKey);
        this.activePolls.delete(pollKey);
        this.options.onNotify?.(
          `Job complete: "${job.prompt.slice(0, 40)}${job.prompt.length > 40 ? '...' : ''}"`,
          'success'
        );
      } else if (status === 'failed' || status === 'error' || status === 'expired') {
        const errorMsg = result.error ?? `Job ${status}`;
        this.updateJob(jobId, { status: 'error', error: errorMsg, completedAt: Date.now() });
        this.pollTimers.delete(pollKey);
        this.activePolls.delete(pollKey);
        this.options.onNotify?.(`Job ${status}: "${job.prompt.slice(0, 40)}..."`, 'error');
      } else {
        // Unknown status — keep polling
        this._scheduleNext(pollKey, jobId, config, activeInterval);
      }
    } catch (err) {
      console.warn('[JobManager] Poll error for', pollKey, err);
      const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      this._scheduleNext(pollKey, jobId, config, isHidden ? hiddenInterval * 2 : errorInterval);
    }
  }

  // ── Persistence ───────────────────────────────────────────────────────────

  private _persist(): void {
    const key = this.options.storageKey;
    if (!key || typeof localStorage === 'undefined') return;
    try {
      const filter = this.options.persistFilter ??
        ((j: Job) => j.status === 'pending' || j.status === 'processing');
      const toSave = Array.from(this.jobs.values()).filter(filter);
      if (toSave.length > 0) {
        localStorage.setItem(key, JSON.stringify(toSave));
      } else {
        localStorage.removeItem(key);
      }
    } catch { /* storage full or unavailable */ }
  }

  private _loadPersisted(): void {
    const key = this.options.storageKey;
    if (!key || typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const jobs = JSON.parse(raw) as Job[];
      for (const job of jobs) {
        this.jobs.set(job.id, job);
      }
    } catch { /* corrupt storage */ }
  }
}

// ── Factory helper ────────────────────────────────────────────────────────────

/**
 * Create a JobManager with sensible defaults.
 *
 * @example
 * ```ts
 * import { createJobManager } from '@geepers/jobs';
 * const manager = createJobManager({ storageKey: 'my-app-jobs' });
 * ```
 */
export function createJobManager(options?: JobManagerOptions): JobManager {
  return new JobManager(options);
}

// ── ID helper ─────────────────────────────────────────────────────────────────

/**
 * Generate a random job ID. Uses `crypto.randomUUID()` when available,
 * falls back to a timestamp-based ID.
 */
export function generateJobId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `job_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}
