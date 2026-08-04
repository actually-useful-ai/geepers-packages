/** Check whether an error message looks like a moderation rejection. */
export declare function detectModerationError(error: string): boolean;
/** Options for withRetry */
export interface RetryOptions {
    /** Maximum number of additional attempts after the first failure. Default: 3 */
    maxRetries?: number;
    /** Base delay in ms between retries (doubles each attempt). Default: 500 */
    baseDelayMs?: number;
    /** Cap on delay in ms. Default: 10_000 */
    maxDelayMs?: number;
    /** If provided, only retry when the error matches this predicate. */
    shouldRetry?: (error: unknown) => boolean;
    /** Called before each retry attempt with attempt number (1-based) and the error. */
    onRetry?: (attempt: number, error: unknown) => void;
}
/**
 * Generic retry wrapper with exponential backoff.
 *
 * @example
 * const result = await withRetry(() => generateImage(prompt), { maxRetries: 3 });
 */
export declare function withRetry<T>(fn: () => Promise<T>, options?: RetryOptions): Promise<T>;
/** Options for withAutoRetry (moderation-aware rewrite-and-retry) */
export interface AutoRetryOptions {
    /**
     * Maximum number of rewrite attempts after the first moderation failure.
     * Set to 0 to disable prompt rewriting entirely (same as withRetry with
     * shouldRetry = detectModerationError).
     * Default: 3
     */
    maxRetries?: number;
    /**
     * Function that rewrites a rejected prompt for attempt N.
     * If omitted, moderation errors are not retried.
     */
    rewritePrompt?: (prompt: string, attempt: number) => Promise<string>;
    /** Called when a rewritten prompt is used successfully. */
    onRewriteSuccess?: (original: string, rewritten: string) => void | Promise<void>;
    /** Called before each rewrite attempt. */
    onRetry?: (attempt: number, rewrittenPrompt: string) => void;
}
export interface AutoRetryResult<T> {
    result: T;
    /** The rewritten prompt that was ultimately used (if any). */
    rewrittenPrompt?: string;
    /** Total number of attempts made (including the first). */
    attempts: number;
}
/**
 * Auto-retry wrapper that rewrites prompts on moderation failures.
 *
 * On success with the original prompt it returns immediately.
 * On a moderation-style error it calls `rewritePrompt`, retries,
 * and notifies `onRewriteSuccess` if the rewrite worked.
 *
 * @example
 * const { result, attempts } = await withAutoRetry(
 *   (p) => imageGenerator.generate({ prompt: p }),
 *   originalPrompt,
 *   { maxRetries: 3, rewritePrompt: myRewriter }
 * );
 */
export declare function withAutoRetry<T>(generateFn: (prompt: string) => Promise<T>, originalPrompt: string, options?: AutoRetryOptions): Promise<AutoRetryResult<T>>;
