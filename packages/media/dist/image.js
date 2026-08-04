// ============================================================
// image.ts — ImageGenerator
// Headless image generation: API calls, batching, seed control
// Extracted from ux-glm-chat ImageGenPanel.tsx
// ============================================================
import { withAutoRetry } from './retry.js';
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
    constructor(config) {
        this.config = {
            generatePath: '/llm/images/generate',
            headers: {},
            timeoutMs: 120000,
            ...config,
        };
    }
    /**
     * Generate a single image. Returns an array because some providers return
     * multiple images for n=1 requests.
     */
    async generate(options) {
        const result = await this._generateWithRetry(options);
        return result;
    }
    /**
     * Generate multiple images with batching, progress callbacks, and abort support.
     * Images are returned as they are ready via `onImage`.
     */
    async generateBatch(options) {
        const { quantity = 1, batchSize: maxBatch = 4, signal, onProgress, onImage, retryOptions, ...baseOptions } = options;
        const images = [];
        const errors = [];
        let done = 0;
        let remaining = quantity;
        let consecutiveFailures = 0;
        while (remaining > 0 && !signal?.aborted) {
            const n = Math.min(remaining, maxBatch);
            try {
                const batch = await this._generateWithRetry({ ...baseOptions, params: { ...baseOptions.params, n } }, retryOptions);
                consecutiveFailures = 0;
                for (const img of batch) {
                    images.push(img);
                    onImage?.(img);
                }
                done += batch.length || n;
            }
            catch (err) {
                consecutiveFailures++;
                const msg = err instanceof Error ? err.message : 'Generation failed';
                const truncated = msg.length > 200 ? msg.slice(0, 200) + '...' : msg;
                errors.push(truncated);
                done += n;
                // Stop if two consecutive batches fail — prompt is consistently rejected
                if (consecutiveFailures >= 2 && remaining > n)
                    break;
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
    async _generateWithRetry(options, retryOptions) {
        if (!retryOptions?.rewritePrompt) {
            // No auto-retry — just generate
            return this._callApi(options);
        }
        const { result, rewrittenPrompt, attempts } = await withAutoRetry((prompt) => this._callApi({ ...options, prompt }), options.prompt, retryOptions);
        return result.map((img) => ({
            ...img,
            wasRewritten: !!rewrittenPrompt,
            rewrittenPrompt,
            totalAttempts: attempts,
        }));
    }
    async _callApi(options) {
        const { prompt, provider, model, seed, params } = options;
        const body = {
            prompt,
            provider,
            ...(model ? { model } : {}),
        };
        // Spread provider-specific params
        if (params) {
            const { n, ...rest } = params;
            Object.assign(body, rest);
            if (n !== undefined)
                body.n = n;
        }
        if (seed !== undefined)
            body.seed = seed;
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
                const data = await res.json().catch(() => ({ error: res.statusText }));
                throw new Error(data.error || `Generation failed (${res.status})`);
            }
            const data = await res.json();
            const urls = data.images || (data.url ? [data.url] : []);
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
        }
        finally {
            clearTimeout(timeout);
        }
    }
}
