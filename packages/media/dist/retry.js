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
export function detectModerationError(error) {
    const lower = error.toLowerCase();
    return MODERATION_KEYWORDS.some((kw) => lower.includes(kw));
}
/**
 * Generic retry wrapper with exponential backoff.
 *
 * @example
 * const result = await withRetry(() => generateImage(prompt), { maxRetries: 3 });
 */
export async function withRetry(fn, options = {}) {
    const { maxRetries = 3, baseDelayMs = 500, maxDelayMs = 10000, shouldRetry, onRetry, } = options;
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            return await fn();
        }
        catch (err) {
            lastError = err;
            if (attempt >= maxRetries)
                break;
            if (shouldRetry && !shouldRetry(err))
                throw err;
            const delay = Math.min(baseDelayMs * Math.pow(2, attempt), maxDelayMs);
            onRetry?.(attempt + 1, err);
            await sleep(delay);
        }
    }
    throw lastError;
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
export async function withAutoRetry(generateFn, originalPrompt, options = {}) {
    const { maxRetries = 3, rewritePrompt, onRewriteSuccess, onRetry } = options;
    // First attempt with original prompt
    try {
        const result = await generateFn(originalPrompt);
        return { result, attempts: 1 };
    }
    catch (err) {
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
            }
            catch (retryErr) {
                lastError = retryErr instanceof Error ? retryErr.message : String(retryErr);
                // Non-moderation error — stop retrying
                if (!detectModerationError(lastError))
                    throw retryErr;
            }
        }
        throw new Error(`All ${maxRetries + 1} attempts failed. Last error: ${lastError}`);
    }
}
// ── Internal helpers ─────────────────────────────────────────────────────────
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
