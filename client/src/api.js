const BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

async function requestJson(path, options = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMessage =
      data?.details?.join('; ') || data?.error || `Request failed (${response.status})`;
    const err = new Error(errMessage);
    err.status = response.status;
    err.payload = data;
    throw err;
  }
  return data;
}

export function fetchHealth() {
  return requestJson('/health');
}

export function fetchRecords() {
  return requestJson('/records');
}

export function fetchCases({ decision, pairGroupId } = {}) {
  const params = new URLSearchParams();
  if (decision) params.set('decision', decision);
  if (pairGroupId) params.set('pair_group_id', pairGroupId);
  const qs = params.toString();
  return requestJson(`/cases${qs ? `?${qs}` : ''}`);
}

export function fetchCaseDetail(caseId) {
  return requestJson(`/cases/${encodeURIComponent(caseId)}`);
}

export function evaluateCase(payload) {
  return requestJson('/evaluate?include_audit=true', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
