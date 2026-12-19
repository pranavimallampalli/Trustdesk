/**
 * Normalized error class for LLM provider failures.
 * Never embeds API keys, raw authorization headers, or full customer prompts.
 */
export class LlmProviderError extends Error {
  constructor(code, message, { status = null, retryable = false } = {}) {
    super(message);
    this.name = 'LlmProviderError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

export const LLM_ERROR_CODES = Object.freeze({
  UNCONFIGURED: 'LLM_UNCONFIGURED',
  TIMEOUT: 'LLM_TIMEOUT',
  RATE_LIMITED: 'LLM_RATE_LIMITED',
  API_ERROR: 'LLM_API_ERROR',
  INVALID_JSON: 'LLM_INVALID_JSON',
  EMPTY_RESPONSE: 'LLM_EMPTY_RESPONSE',
});
