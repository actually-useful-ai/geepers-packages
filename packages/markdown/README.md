# @geepers/markdown

> **Deprecated:** `@geepers/chat` now owns markdown rendering for the Geepers chat interface. This package remains available for existing standalone integrations.

Markdown renderer built for LLM chat output. Wraps [marked](https://marked.js.org/) with sensible defaults for streaming chat: syntax-highlighted code blocks, sanitized links, tables, and optional KaTeX for math.

Works in the browser and returns a plain HTML string. No framework required.

---

## Install

```bash
npm install @geepers/markdown marked
```

### With syntax highlighting

```bash
npm install @geepers/markdown marked highlight.js
```

### With math rendering

```bash
npm install @geepers/markdown marked katex
```

---

## Quick start

```ts
import { renderLLMMarkdown } from '@geepers/markdown';

// Basic usage
document.querySelector('#response').innerHTML = renderLLMMarkdown(markdownText);

// With all options
document.querySelector('#response').innerHTML = renderLLMMarkdown(markdownText, {
  highlight: true,      // syntax highlight code blocks (needs highlight.js)
  tables: true,         // render GFM tables
  sanitizeLinks: true,  // open links externally; unsafe schemes are always blocked
  math: false,          // render LaTeX via KaTeX (needs katex)
  gfm: true,            // GitHub Flavored Markdown
  breaks: true,         // newlines → <br>
});
```

In a streaming chat UI you can call it on every chunk. It's synchronous and fast:

```ts
reader.on('chunk', (chunk) => {
  buffer += chunk;
  messageEl.innerHTML = renderLLMMarkdown(buffer);
});
```

---

## Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `highlight` | `boolean` | `true` | Syntax-highlight code blocks via highlight.js. Degrades gracefully if hljs isn't installed. |
| `tables` | `boolean` | `true` | Render GFM tables. |
| `sanitizeLinks` | `boolean` | `true` | Add `target="_blank"` and `rel="noopener noreferrer"` to links. Unsafe URL schemes are blocked even when this is `false`. |
| `math` | `boolean` | `false` | Render `$...$` and `$$...$$` LaTeX via KaTeX. Requires katex peer dep. |
| `gfm` | `boolean` | `true` | GitHub Flavored Markdown (tables, strikethrough, task lists). |
| `breaks` | `boolean` | `true` | Convert single newlines to `<br>`. Matches the soft-wrap behavior most chat UIs expect. |

---

## Peer dependencies

Both are optional. The renderer works without them: code blocks fall back to escaped plain text, math blocks are left as-is.

| Package | Version | What it enables |
|---------|---------|-----------------|
| `highlight.js` | `>=11.0.0` | Syntax highlighting in code blocks |
| `katex` | `>=0.16.0` | LaTeX math rendering (`$...$` and `$$...$$`) |

---

## SSR / Node.js

If you're running outside the browser, inject your instances explicitly instead of relying on `globalThis`:

```ts
import hljs from 'highlight.js';
import katex from 'katex';
import { setHighlighter, setKatex, renderLLMMarkdown } from '@geepers/markdown';

setHighlighter(hljs);
setKatex(katex);

const html = renderLLMMarkdown(text, { math: true });
```

---

## Current limits

Raw HTML in markdown is escaped and displayed as text. Links allow HTTP, HTTPS, email, telephone, and relative URLs; images allow HTTP, HTTPS, and relative URLs. Other schemes, control characters, and entity-encoded schemes are rejected. Code language names, link attributes, image attributes, and failed math output are escaped before insertion into HTML.

Injected highlighter and math renderer instances must be trusted libraries because their HTML output is preserved. The renderer does not sanitize arbitrary HTML returned by custom implementations of those instances.

## License

MIT. See [LICENSE](LICENSE).
