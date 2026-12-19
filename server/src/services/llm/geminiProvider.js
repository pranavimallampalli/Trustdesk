import { LlmProviderError, LLM_ERROR_CODES } from './errors.js';

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const PLACEHOLDER_KEY = 'your_gemini_api_key_here';

function extractCandidateText(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) return '';
  return parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('')
    .trim();
}

function stripMarkdownJsonFence(text) {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

/**
 * Gemini REST API adapter using Node built-in fetch (zero extra dependencies).
 * Security: API key is passed exclusively via the x-goog-api-key HTTP header
 * (never in the URL query string) and never included in errors or logs.
 */
export function createGeminiProvider({
  apiKey = '',
  model = 'gemini-3.5-flash-lite',
  timeoutMs = 15000,
  baseUrl = DEFAULT_BASE_URL,
  fetchImpl = globalThis.fetch,
} = {}) {
  const cleanKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  const configured = cleanKey.length > 0 && cleanKey !== PLACEHOLDER_KEY;

  async function callGenerateContent({
    systemInstruction,
    userPrompt,
    responseMimeType = 'text/plain',
    overrideTimeoutMs,
  }) {
    if (!configured) {
      throw new LlmProviderError(
        LLM_ERROR_CODES.UNCONFIGURED,
        'Gemini API key is not configured.',
        { retryable: false }
      );
    }

    const effectiveTimeout = Number(overrideTimeoutMs ?? timeoutMs) || 15000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), effectiveTimeout);

    const endpoint = `${baseUrl}/${encodeURIComponent(model)}:generateContent`;
    const body = {
      systemInstruction: systemInstruction
        ? { parts: [{ text: String(systemInstruction) }] }
        : undefined,
      contents: [
        {
          role: 'user',
          parts: [{ text: String(userPrompt) }],
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType,
      },
    };

    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cleanKey,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (response.status === 429) {
        throw new LlmProviderError(
          LLM_ERROR_CODES.RATE_LIMITED,
          'Gemini API rate limit exceeded.',
          { status: 429, retryable: true }
        );
      }

      if (!response.ok) {
        throw new LlmProviderError(
          LLM_ERROR_CODES.API_ERROR,
          `Gemini API request failed with HTTP ${response.status}.`,
          { status: response.status, retryable: response.status >= 500 }
        );
      }

      let data;
      try {
        data = await response.json();
      } catch {
        throw new LlmProviderError(
          LLM_ERROR_CODES.INVALID_JSON,
          'Gemini API returned malformed JSON envelope.',
          { retryable: true }
        );
      }

      const text = extractCandidateText(data);
      if (!text) {
        throw new LlmProviderError(
          LLM_ERROR_CODES.EMPTY_RESPONSE,
          'Gemini API returned an empty response.',
          { retryable: true }
        );
      }

      return text;
    } catch (err) {
      if (err instanceof LlmProviderError) throw err;
      if (err?.name === 'AbortError') {
        throw new LlmProviderError(
          LLM_ERROR_CODES.TIMEOUT,
          `Gemini API request timed out after ${effectiveTimeout}ms.`,
          { retryable: true }
        );
      }
      throw new LlmProviderError(
        LLM_ERROR_CODES.API_ERROR,
        'Gemini API network request failed.',
        { retryable: true }
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    name: 'gemini',
    model,
    isConfigured: () => configured,

    async generateStructured({ systemInstruction, userPrompt, timeoutMs: t }) {
      const rawText = await callGenerateContent({
        systemInstruction,
        userPrompt,
        responseMimeType: 'application/json',
        overrideTimeoutMs: t,
      });

      const cleaned = stripMarkdownJsonFence(rawText);
      try {
        const parsed = JSON.parse(cleaned);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Expected JSON object');
        }
        return parsed;
      } catch {
        throw new LlmProviderError(
          LLM_ERROR_CODES.INVALID_JSON,
          'Gemini structured response was not valid JSON object.',
          { retryable: true }
        );
      }
    },

    async generateText({ systemInstruction, userPrompt, timeoutMs: t }) {
      return callGenerateContent({
        systemInstruction,
        userPrompt,
        responseMimeType: 'text/plain',
        overrideTimeoutMs: t,
      });
    },
  };
}
