# Geepers packages

The canonical source for the small, framework-agnostic `@geepers` JavaScript libraries published by Luke Steuber.

| Package | Purpose | Status |
| --- | --- | --- |
| [`@geepers/chat`](packages/chat) | Multi-provider streaming chat UI, headless core, and local server | Current |
| [`@geepers/jobs`](packages/jobs) | Polling and persistence for asynchronous jobs | Current |
| [`@geepers/media`](packages/media) | Headless image, video, and speech clients | Current |
| [`@geepers/text-scramble`](packages/text-scramble) | Dependency-free browser text animation | Current |
| [`@geepers/theme`](packages/theme) | Zinc/indigo CSS design system and theme toggle | Current |
| [`@geepers/markdown`](packages/markdown) | Standalone markdown renderer | Deprecated; use `@geepers/chat` for chat UI |
| [`@geepers/sse`](packages/sse) | Standalone streaming client | Deprecated; included in `@geepers/chat` |

## Development

Each package is independently versioned and publishable:

```bash
cd packages/chat
npm ci
npm run check
npm test
npm run build
npm pack --dry-run
```

The continuous-integration matrix runs the applicable checks for every package. Releases use npm trusted publishing from the `release.yml` workflow.

## License

MIT. Copyright Luke Steuber.
