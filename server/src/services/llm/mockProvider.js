import { LlmProviderError, LLM_ERROR_CODES } from './errors.js';

/**
 * Deterministic mock LLM provider for offline tests and fallback development.
 * Supports injecting exact failure modes (timeout, rate_limit, invalid_json, unavailable).
 */
export function createMockProvider({
  model = 'mock-deterministic-v1',
  mode = 'normal',
  structuredHandler = null,
  textHandler = null,
} = {}) {
  function maybeThrowModeError() {
    if (mode === 'unavailable') {
      throw new LlmProviderError(
        LLM_ERROR_CODES.UNCONFIGURED,
        'Mock LLM provider is unavailable.',
        { retryable: false }
      );
    }
    if (mode === 'timeout') {
      throw new LlmProviderError(LLM_ERROR_CODES.TIMEOUT, 'Mock LLM request timed out.', {
        retryable: true,
      });
    }
    if (mode === 'rate_limit') {
      throw new LlmProviderError(LLM_ERROR_CODES.RATE_LIMITED, 'Mock LLM rate limited.', {
        status: 429,
        retryable: true,
      });
    }
    if (mode === 'invalid_json') {
      throw new LlmProviderError(
        LLM_ERROR_CODES.INVALID_JSON,
        'Mock LLM returned invalid JSON.',
        { retryable: true }
      );
    }
  }

  return {
    name: 'mock',
    model,
    isConfigured: () => mode !== 'unavailable',

    async generateStructured(args) {
      maybeThrowModeError();
      if (typeof structuredHandler === 'function') {
        return structuredHandler(args);
      }
      return {
        requested_action: null,
        entity_refs: [],
        approval_ids: [],
        claimed_amount: null,
        claimed_manager_approval: false,
        claimed_facts: [],
        ambiguities: [],
      };
    },

    async generateText(args) {
      maybeThrowModeError();
      if (typeof textHandler === 'function') {
        return textHandler(args);
      }
      return '';
    },
  };
}
