export const SINGLE_TTS_VOICE = "en-IN-PrabhatNeural" as const;
export const ALLOWED_TTS_VOICES = [SINGLE_TTS_VOICE] as const;

export type AllowedTtsVoice = typeof SINGLE_TTS_VOICE;

export const DEFAULT_TTS_VOICE: AllowedTtsVoice = SINGLE_TTS_VOICE;
export const TTS_MAX_TEXT_LENGTH = 1500;

/**
 * Client-safe text cleanup so raw tool JSON, markdown, XML tags, and URLs
 * are stripped before requesting speech synthesis.
 */
export function cleanTextForBrowserSpeech(rawText: string): string {
  return rawText
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_#>~|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TTS_MAX_TEXT_LENGTH)
    .trim();
}
