/**
 * @geepers/markdown
 * Markdown renderer for LLM chat output.
 * Wraps marked with syntax highlighting, table support, link sanitization,
 * and optional KaTeX for LaTeX math.
 */

import { marked, type MarkedOptions, type Renderer } from 'marked';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RenderOptions {
  /**
   * Enable syntax highlighting via highlight.js.
   * Requires highlight.js to be installed and available at runtime.
   * Default: true (gracefully degrades when hljs not present)
   */
  highlight?: boolean;

  /**
   * Enable table rendering.
   * Default: true
   */
  tables?: boolean;

  /**
   * Open links with target="_blank" and rel="noopener noreferrer".
   * Unsafe URL schemes are always blocked, including when this is false.
   * Default: true
   */
  sanitizeLinks?: boolean;

  /**
   * Enable KaTeX rendering for LaTeX math blocks.
   * Inline math: $...$; block math: $$...$$
   * Requires katex to be installed and available at runtime.
   * Default: false
   */
  math?: boolean;

  /**
   * Enable GitHub Flavored Markdown (tables, strikethrough, task lists).
   * Default: true
   */
  gfm?: boolean;

  /**
   * Convert single newlines to <br> tags.
   * Matches the soft-wrap behavior most chat UIs expect.
   * Default: true
   */
  breaks?: boolean;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Detect highlight.js at runtime without a hard import; it's a peer dep.
 * Accepts an injected instance (for testing or SSR) or looks on globalThis.
 */
function resolveHljs(): HljsLike | undefined {
  if (typeof globalThis !== 'undefined' && (globalThis as Record<string, unknown>).hljs) {
    return (globalThis as Record<string, unknown>).hljs as HljsLike;
  }
  // Node.js / bundler environments: attempt dynamic require fallback
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (globalThis as any).__hljs_instance ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Detect KaTeX at runtime without a hard import.
 */
function resolveKatex(): KatexLike | undefined {
  if (typeof globalThis !== 'undefined' && (globalThis as Record<string, unknown>).katex) {
    return (globalThis as Record<string, unknown>).katex as KatexLike;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (globalThis as any).__katex_instance ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Pre-process text: replace LaTeX delimiters with placeholder tokens
 * so marked doesn't mangle them. The rendered output restores the placeholders.
 */
function extractMath(text: string): { processed: string; blocks: Map<string, string> } {
  const blocks = new Map<string, string>();
  let idx = 0;

  // Block math first ($$...$$)
  const withBlockPlaceholders = text.replace(/\$\$([\s\S]+?)\$\$/g, (_match, inner: string) => {
    const key = `__MATH_BLOCK_${idx++}__`;
    blocks.set(key, inner);
    return key;
  });

  // Inline math ($...$): avoid matching currency like $5 or $USD
  const withInlinePlaceholders = withBlockPlaceholders.replace(
    /\$([^$\n]+?)\$/g,
    (_match, inner: string) => {
      // Skip if it looks like a dollar amount (digit right after $)
      if (/^\d/.test(inner) || /\d$/.test(inner)) return _match;
      const key = `__MATH_INLINE_${idx++}__`;
      blocks.set(key, inner);
      return key;
    },
  );

  return { processed: withInlinePlaceholders, blocks };
}

/**
 * Replace math placeholders in the rendered HTML with KaTeX output.
 */
function restoreMath(html: string, blocks: Map<string, string>, katex: KatexLike): string {
  let result = html;

  blocks.forEach((latex, key) => {
    const isBlock = key.startsWith('__MATH_BLOCK_');
    try {
      const rendered = katex.renderToString(latex, {
        displayMode: isBlock,
        throwOnError: false,
        output: 'html',
      });
      result = result.replace(key, () => rendered);
    } catch {
      // Leave the raw LaTeX if KaTeX fails
      result = result.replace(key, () => escapeHtml(isBlock ? `$$${latex}$$` : `$${latex}$`));
    }
  });

  return result;
}

/**
 * Escape HTML entities in a string (used for code fallback).
 */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escape Marked's text and attributes without encoding existing entities again.
 * Entity references cannot terminate a quoted HTML attribute or create a tag.
 */
function escapeMarkedText(str: string): string {
  return escapeHtml(str).replace(/&amp;((?:#\d+|#x[\da-f]+|[a-z][\da-z]*);)/gi, '&$1');
}

/**
 * Allow web links, email, telephone, and relative URLs.
 * Reject entity-encoded schemes and controls before HTML parsing can decode them.
 */
function sanitizeHref(href: string | null): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return null;
  if (/^(?:https?:\/\/|mailto:|tel:)/i.test(trimmed)) return trimmed;
  const prefix = trimmed.split(/[/?#]/, 1)[0];
  if (/[:&]/.test(prefix)) return null;
  return trimmed;
}

// ---------------------------------------------------------------------------
// Minimal runtime type stubs for optional peer deps
// ---------------------------------------------------------------------------

interface HljsLike {
  highlight(code: string, opts: { language: string }): { value: string };
  highlightAuto(code: string): { value: string };
  getLanguage(lang: string): unknown;
}

interface KatexLike {
  renderToString(
    latex: string,
    opts: { displayMode: boolean; throwOnError: boolean; output: string },
  ): string;
}

// ---------------------------------------------------------------------------
// Renderer factory
// ---------------------------------------------------------------------------

function buildRenderer(opts: Required<RenderOptions>, hljs: HljsLike | undefined): Renderer {
  const renderer = new marked.Renderer();

  // Raw HTML is displayed as text rather than passed through to innerHTML.
  renderer.html = (html: string): string => escapeHtml(html);

  // Code blocks
  if (opts.highlight) {
    renderer.code = (code: string, infostring: string | undefined, _escaped: boolean): string => {
      const language = infostring?.split(/\s+/)[0]?.toLowerCase();
      let highlighted = escapeHtml(code);

      if (hljs) {
        if (language && hljs.getLanguage(language)) {
          try {
            highlighted = hljs.highlight(code, { language }).value;
          } catch {
            try {
              highlighted = hljs.highlightAuto(code).value;
            } catch {
              // fall through to escaped plain text
            }
          }
        } else {
          try {
            highlighted = hljs.highlightAuto(code).value;
          } catch {
            // fall through
          }
        }
      }

      const langClass = language ? ` class="language-${escapeHtml(language)}"` : '';
      return `<pre><code${langClass}>${highlighted}</code></pre>\n`;
    };
  }

  // Inline code
  renderer.codespan = (text: string): string => {
    return `<code class="inline-code">${escapeHtml(text)}</code>`;
  };

  // URL validation stays enabled even when external-link decoration is disabled.
  renderer.link = (href: string, title: string | null | undefined, text: string): string => {
    const safeHref = sanitizeHref(href);
    if (!safeHref) return text;
    const titleAttr = title ? ` title="${escapeMarkedText(title)}"` : '';
    const external = opts.sanitizeLinks ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${escapeMarkedText(safeHref)}"${external}${titleAttr}>${text}</a>`;
  };
  renderer.image = (href: string, title: string | null | undefined, text: string): string => {
    const safeHref = sanitizeHref(href);
    if (!safeHref || /^(?:mailto:|tel:)/i.test(safeHref)) return escapeMarkedText(text);
    const titleAttr = title ? ` title="${escapeMarkedText(title)}"` : '';
    return `<img src="${escapeMarkedText(safeHref)}" alt="${escapeMarkedText(text)}"${titleAttr}>`;
  };

  return renderer;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Render LLM chat output as sanitized HTML.
 *
 * Returns an HTML string you can assign to `innerHTML`. Raw HTML is escaped.
 * highlight.js and KaTeX are optional peer dependencies; the renderer degrades
 * gracefully when they're not present.
 *
 * @example
 * ```ts
 * import { renderLLMMarkdown } from '@geepers/markdown';
 *
 * el.innerHTML = renderLLMMarkdown(streamedText, { math: true });
 * ```
 */
export function renderLLMMarkdown(
  text: string,
  options: RenderOptions = {},
): string {
  if (!text) return '';

  const opts: Required<RenderOptions> = {
    highlight: options.highlight ?? true,
    tables: options.tables ?? true,
    sanitizeLinks: options.sanitizeLinks ?? true,
    math: options.math ?? false,
    gfm: options.gfm ?? true,
    breaks: options.breaks ?? true,
  };

  // Resolve optional peer deps
  const hljs = opts.highlight ? resolveHljs() : undefined;
  const katex = opts.math ? resolveKatex() : undefined;

  // Pre-process math before marked can mangle it
  let processText = text;
  let mathBlocks: Map<string, string> | undefined;

  if (opts.math && katex) {
    const extracted = extractMath(text);
    processText = extracted.processed;
    mathBlocks = extracted.blocks;
  }

  // Build marked config
  const renderer = buildRenderer(opts, hljs);

  const markedOpts: MarkedOptions = {
    renderer,
    gfm: opts.gfm,
    breaks: opts.breaks,
  };

  let html: string;
  try {
    // marked.parse is synchronous when no async extensions are used
    const result = marked.parse(processText, markedOpts);
    html = typeof result === 'string' ? result : String(result);
  } catch {
    // Last-resort fallback: plain-text escape
    html = escapeHtml(text).replace(/\n/g, '<br>');
  }

  // Restore math placeholders
  if (opts.math && katex && mathBlocks && mathBlocks.size > 0) {
    html = restoreMath(html, mathBlocks, katex);
  }

  return html;
}

/**
 * Inject a highlight.js instance explicitly, useful in SSR / Node.js
 * environments where globalThis.hljs isn't set.
 *
 * @example
 * ```ts
 * import hljs from 'highlight.js';
 * import { setHighlighter } from '@geepers/markdown';
 * setHighlighter(hljs);
 * ```
 */
export function setHighlighter(instance: HljsLike): void {
  (globalThis as Record<string, unknown>).__hljs_instance = instance;
}

/**
 * Inject a KaTeX instance explicitly.
 *
 * @example
 * ```ts
 * import katex from 'katex';
 * import { setKatex } from '@geepers/markdown';
 * setKatex(katex);
 * ```
 */
export function setKatex(instance: KatexLike): void {
  (globalThis as Record<string, unknown>).__katex_instance = instance;
}

export type { HljsLike, KatexLike };
