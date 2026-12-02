# @geepers/chat

Chat UI and local server for multi-provider LLM APIs. Drop a `ChatUI` instance into any container for streaming chat, conversation history, markdown rendering, and provider switching. No framework required.

Supports 10 providers: xAI, Anthropic, OpenAI, Cohere, Mistral, Perplexity, HuggingFace, Google Gemini, Groq, and Ollama.

Built from the [Slate/Camina](https://dr.eamer.dev/io/slate/) implementation in [IO Suite](https://dr.eamer.dev/io/).

## Install

```bash
npm install @geepers/chat
```

## Local chat server

Requires Node.js 18 or later. To run a published package with a provider key:

```bash
OPENAI_API_KEY=your-provider-key npx @geepers/chat --no-open
```

Open `http://127.0.0.1:3456`. Without `--no-open`, the launcher opens a browser automatically. It detects provider keys from the environment and checks for Ollama at `http://localhost:11434`. With a detected provider it uses direct mode; otherwise it uses gateway mode.

To build and run this checkout from the repository root:

```bash
cd packages/chat
npm ci
npm run check
npm test
npm run build
npm start -- --no-open
```

The compiled files are generated during the build and before publishing.

| Environment variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | OpenAI |
| `ANTHROPIC_API_KEY` | Anthropic |
| `XAI_API_KEY` or `GROK_API_KEY` | xAI |
| `MISTRAL_API_KEY` | Mistral |
| `COHERE_API_KEY` | Cohere |
| `GEMINI_API_KEY` | Gemini |
| `PERPLEXITY_API_KEY` | Perplexity |
| `GROQ_API_KEY` | Groq |
| `HF_API_KEY` or `HUGGINGFACE_API_KEY` | HuggingFace |
| `OLLAMA_HOST` | Ollama base URL; defaults to `http://localhost:11434` |
| `GATEWAY_API_KEY` | Key forwarded to the gateway in gateway mode |

Keys stay in the server environment. Export them in the shell before launching; the CLI does not load `.env` files.

To force gateway mode, including when local provider keys are present:

```bash
GATEWAY_API_KEY=your-gateway-key npx @geepers/chat --gateway https://api.dr.eamer.dev/v1 --no-open
```

`--gateway` without a URL uses `https://api.dr.eamer.dev/v1`. Gateway mode leaves the provider list available; support for a selected provider depends on that gateway.

Other CLI flags are `--port <n>` (default `3456`), `--host <addr>` (default `127.0.0.1`), and `--help`. If the preferred port is busy, the launcher tries the next 19 ports before requesting an OS-assigned port.

## Usage

```ts
import ChatUI from '@geepers/chat';

const chat = new ChatUI('#app', {
  gateway: 'https://api.dr.eamer.dev/v1',
  apiKey: 'sk_...',
  provider: 'anthropic',
  welcomeHints: [
    { label: 'How do LLMs work?', prompt: 'Explain how LLMs work in plain language.' },
  ],
});
```

That's it. The element at `#app` becomes a full chat interface with sidebar history, streaming responses, and a mobile-responsive layout.

## Headless mode

Use `ChatCore` without any DOM if you want to build your own UI on top:

```ts
import { ChatCore } from '@geepers/chat';

const core = new ChatCore({
  gateway: 'https://api.dr.eamer.dev/v1',
  apiKey: 'sk_...',
  provider: 'xai',
});

core.on('stream-chunk', (e) => {
  process.stdout.write(e.chunk);
});

await core.send('Hello!');
```

## Script tag (no build step)

```html
<div id="app" style="height: 600px;"></div>
<script src="https://unpkg.com/@geepers/chat/dist/index.iife.global.js"></script>
<script>
  new GChat.ChatUI('#app', { apiKey: 'sk_...' });
</script>
```

## Config

```ts
interface ChatConfig {
  gateway?:       string;       // API base URL (default: https://api.dr.eamer.dev/v1)
  apiKey?:        string;       // Falls back to localStorage 'api_key' if not set
  provider?:      Provider;     // Starting provider (default: 'xai')
  model?:         string;       // Override the default model for the provider
  systemPrompt?:  string;       // Prepended to every conversation
  theme?:         'light' | 'dark' | 'auto';  // Default: 'auto'
  welcomeHints?:  WelcomeHint[];  // Hint chips on the welcome screen
  storageKey?:    string;       // localStorage key prefix (namespace multiple instances)

  // Callbacks
  onMessage?:     (msg: Message) => void;
  onError?:       (err: Error) => void;
  onStreamStart?: (messageId: string) => void;
  onStreamEnd?:   (msg: Message) => void;
}
```

## ChatUI methods

| Method | Description |
|--------|-------------|
| `send(text)` | Send a message programmatically |
| `stop()` | Abort the current stream |
| `focus()` | Focus the message input |
| `setProvider(p)` | Switch provider (updates UI) |
| `setSystemPrompt(s)` | Update system prompt (updates UI) |
| `newConversation()` | Clear history and start fresh |
| `destroy()` | Remove the UI from the DOM |
| `chatCore` | Access the underlying `ChatCore` directly |

## Providers

| Key | Model | Label |
|-----|-------|-------|
| `xai` | grok-4 | xAI Grok 4 |
| `anthropic` | claude-sonnet-4-6 | Claude Sonnet 4.6 |
| `openai` | gpt-5.4 | OpenAI GPT-5.4 |
| `cohere` | command-r-plus-08-2024 | Cohere Command R+ |
| `mistral` | mistral-large-latest | Mistral Large |
| `perplexity` | sonar-pro | Perplexity Sonar Pro |
| `huggingface` | Qwen/Qwen3.5-9B | HuggingFace Qwen 3.5 |
| `gemini` | gemini-2.5-flash | Google Gemini 2.5 |
| `groq` | llama-3.3-70b-versatile | Groq |
| `ollama` | llama3.2:3b | Ollama (Local) |

## CSS customization

The UI uses CSS custom properties scoped under `.gchat-root`. Override any token:

```css
.gchat-root {
  --gchat-accent: #e11d48;       /* primary color */
  --gchat-sidebar-w: 300px;      /* sidebar width */
  --gchat-font: 'Inter', sans-serif;
}
```

## Current limits

The browser widget uses a host-provided global `marked` parser when available and sanitizes its HTML to a formatting allowlist. Without that parser, it displays escaped plain text with line breaks. Raw scripts, embedded content, styles, and unsafe URL schemes are removed.

The local server has no client authentication and is intended for local use with the default loopback address. Provider requests require network access and any credentials required by the provider or gateway. Model names in the table are the package defaults; availability depends on the upstream service. Conversation history is stored in browser `localStorage`.

## License

MIT. See [LICENSE](LICENSE).
