import { EventEmitter } from 'events';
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
export declare class JobManager extends EventEmitter {
    private jobs;
    private pollTimers;
    private activePolls;
    private options;
    constructor(options?: JobManagerOptions);
    /**
     * Add a job to the manager. Emits `'job:added'`.
     */
    addJob(job: Job): Job;
    /**
     * Merge partial updates into a job. Emits `'job:updated'`.
     * If the new status is 'done' or 'error', also emits `'job:complete'`.
     */
    updateJob(id: string, updates: Partial<Job>): Job | undefined;
    /**
     * Remove a job by ID. Stops any active polling for that job.
     * Emits `'job:removed'`.
     */
    removeJob(id: string): void;
    /**
     * Get a single job by ID.
     */
    getJob(id: string): Job | undefined;
    /**
     * Get all jobs, optionally filtered by type.
     */
    getJobs(type?: JobType): Job[];
    /**
     * Get the count of jobs in non-terminal states (pending or processing).
     */
    getActiveCount(type?: JobType): number;
    /**
     * Remove all jobs, optionally filtered by type. Stops polling for removed jobs.
     * Emits `'jobs:cleared'`.
     */
    clearJobs(type?: JobType): void;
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
    onJobComplete(callback: (job: Job) => void): () => void;
    /**
     * Register a callback for any job update (added, updated, or completed).
     * Returns an unsubscribe function.
     */
    onJobUpdate(callback: (job: Job) => void): () => void;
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
    startPolling(jobId: string, config: PollConfig): void;
    /**
     * Stop polling by the poll key (requestId for video jobs, or jobId).
     */
    stopPolling(pollKey: string): void;
    /**
     * Stop polling for a job by its job ID (searches active polls).
     */
    private _stopPollById;
    /**
     * Stop all active polling.
     */
    stopAllPolling(): void;
    /**
     * Destroy the manager: stop all polling, remove all listeners, clear all jobs.
     */
    destroy(): void;
    private _scheduleNext;
    private _doPoll;
    private _persist;
    private _loadPersisted;
}
/**
 * Create a JobManager with sensible defaults.
 *
 * @example
 * ```ts
 * import { createJobManager } from '@geepers/jobs';
 * const manager = createJobManager({ storageKey: 'my-app-jobs' });
 * ```
 */
export declare function createJobManager(options?: JobManagerOptions): JobManager;
/**
 * Generate a random job ID. Uses `crypto.randomUUID()` when available,
 * falls back to a timestamp-based ID.
 */
export declare function generateJobId(): string;
