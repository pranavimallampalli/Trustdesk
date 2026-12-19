import { ENV } from '../../config/env.js';
import { createGeminiProvider } from './geminiProvider.js';
import { createMockProvider } from './mockProvider.js';

/**
 * Provider-independent LLM factory.
 * Swapping providers requires changing LLM_PROVIDER / LLM_MODEL (or registering
 * a new adapter here) without touching claimExtractor, explainer, or decisionEngine.
 */
export function createLlmProvider({
  provider = ENV.LLM_PROVIDER,
  model = ENV.LLM_MODEL,
  apiKey = ENV.GEMINI_API_KEY,
  timeoutMs = ENV.LLM_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
  mockOptions = undefined,
} = {}) {
  const normalized = String(provider || 'gemini').trim().toLowerCase();

  if (normalized === 'gemini') {
    return createGeminiProvider({ apiKey, model, timeoutMs, fetchImpl });
  }

  if (normalized === 'mock') {
    return createMockProvider({ model, ...(mockOptions || {}) });
  }

  throw new Error(`Unsupported LLM_PROVIDER "${provider}". Supported: gemini, mock.`);
}
