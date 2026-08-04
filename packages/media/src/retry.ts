// ============================================================
// retry.ts — Auto-retry with exponential backoff
// Extracted from ux-glm-chat server/auto-retry.ts
// ============================================================

/**
 * Keywords that indicate a content moderation / policy rejection.
 * When a generation fails with one of these in the error message,
 * withAutoRetry will attempt a rewrite-and-retry cycle.
 */
const MODERATION_KEYWORDS = [
  'content policy',
  'safety',
  'inappropriate',
  'blocked',
  'harmful',
  'moderation',
  'violat',
  'not allowed',
  'prohibited',
  'unsafe',
  'rejected',
  'content_policy',
];

/** Check whether an error message looks like a moderation rejection. */
export function detectModerationError(error: string): boolean {
  const lower = error.toLowerCase();
  return MODERATION_KEYWORDS.some((kw) => lower.includes(kw));
}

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
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const {
    maxRetries = 3,
    baseDelayMs = 500,
    maxDelayMs = 10_000,
    shouldRetry,
    onRetry,
  } = options;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;

      if (attempt >= maxRetries) break;

      if (shouldRetry && !shouldRetry(err)) throw err;

      const delay = Math.min(baseDelayMs * Math.pow(2, attempt), maxDelayMs);
      onRetry?.(attempt + 1, err);
      await sleep(delay);
    }
  }

  throw lastError;
}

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
export async function withAutoRetry<T>(
  generateFn: (prompt: string) => Promise<T>,
  originalPrompt: string,
  options: AutoRetryOptions = {},
): Promise<AutoRetryResult<T>> {
  const { maxRetries = 3, rewritePrompt, onRewriteSuccess, onRetry } = options;

  // First attempt with original prompt
  try {
    const result = await generateFn(originalPrompt);
    return { result, attempts: 1 };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);

    // If no rewriter or not a moderation error, propagate immediately
    if (!rewritePrompt || maxRetries <= 0 || !detectModerationError(errorMsg)) {
      throw err;
    }

    let lastError = errorMsg;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const rewritten = await rewritePrompt(originalPrompt, attempt);
        onRetry?.(attempt, rewritten);

        const result = await generateFn(rewritten);

        await onRewriteSuccess?.(originalPrompt, rewritten);
        return { result, rewrittenPrompt: rewritten, attempts: attempt + 1 };
      } catch (retryErr) {
        lastError = retryErr instanceof Error ? retryErr.message : String(retryErr);
        // Non-moderation error — stop retrying
        if (!detectModerationError(lastError)) throw retryErr;
      }
    }

    throw new Error(`All ${maxRetries + 1} attempts failed. Last error: ${lastError}`);
  }
}

// ── Internal helpers ─────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
