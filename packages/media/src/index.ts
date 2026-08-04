// ============================================================
// @geepers/media — Headless LLM media generation
// ============================================================

// Image generation
export {
  ImageGenerator,
  type ImageGeneratorConfig,
  type ImageGenerateOptions,
  type BatchGenerateOptions,
  type BatchGenerateResult,
  type GeneratedImage,
  type XaiImageParams,
  type OpenAiImageParams,
  type GeminiImageParams,
  type ProviderImageParams,
} from './image.js';

// Video generation
export {
  VideoGenerator,
  type VideoGeneratorConfig,
  type VideoGenerateOptions,
  type BatchVideoOptions,
  type VideoJob,
  type VideoJobStatus,
  type XaiVideoParams,
  type OpenAiVideoParams,
  type ProviderVideoParams,
} from './video.js';

// Text-to-speech
export {
  TTSGenerator,
  SPEECH_TAGS,
  wrapWithTag,
  type TTSGeneratorConfig,
  type TTSGenerateOptions,
  type BatchTTSOptions,
  type BatchTTSResult,
  type GeneratedAudio,
  type VoiceInfo,
  type ProviderVoiceConfig,
  type VoiceConfigResponse,
} from './tts.js';

// Retry utilities
export {
  withRetry,
  withAutoRetry,
  detectModerationError,
  type RetryOptions,
  type AutoRetryOptions,
  type AutoRetryResult,
} from './retry.js';
