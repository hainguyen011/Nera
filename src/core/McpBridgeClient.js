/**
 * McpBridgeClient - Pure fetch client connecting the Nera Chrome Extension
 * to the local Nera MCP Browser Bridge (no external LLM API keys required).
 */
export const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:3939';

function normalizeBaseUrl(bridgeUrl) {
  const raw = String(bridgeUrl || DEFAULT_BRIDGE_URL).trim();
  return raw.replace(/\/+$/, '') || DEFAULT_BRIDGE_URL;
}

function buildHeaders(bridgeToken, includeJson = false) {
  const headers = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (bridgeToken) headers['X-Nera-Token'] = String(bridgeToken).trim();
  return headers;
}

async function requestJson(url, options = {}) {
  const res = await fetch(url, options);
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error(data?.error || `MCP Bridge HTTP ${res.status}`);
  }
  return data;
}

export const McpBridgeClient = {
  normalizeBaseUrl,

  async getStatus(bridgeUrl = DEFAULT_BRIDGE_URL, bridgeToken = '') {
    const base = normalizeBaseUrl(bridgeUrl);
    return await requestJson(`${base}/api/bridge/status`, {
      method: 'GET',
      headers: buildHeaders(bridgeToken, false)
    });
  },

  async sendHeartbeat(bridgeUrl = DEFAULT_BRIDGE_URL, bridgeToken = '', payload = {}) {
    const base = normalizeBaseUrl(bridgeUrl);
    return await requestJson(`${base}/api/bridge/heartbeat`, {
      method: 'POST',
      headers: buildHeaders(bridgeToken, true),
      body: JSON.stringify(payload)
    });
  },

  async createTask(bridgeUrl = DEFAULT_BRIDGE_URL, bridgeToken = '', taskPayload = {}) {
    const base = normalizeBaseUrl(bridgeUrl);
    const data = await requestJson(`${base}/api/tasks`, {
      method: 'POST',
      headers: buildHeaders(bridgeToken, true),
      body: JSON.stringify(taskPayload)
    });
    return data.task;
  },

  async waitForTask(bridgeUrl = DEFAULT_BRIDGE_URL, bridgeToken = '', taskId, totalTimeoutMs = 90000) {
    const base = normalizeBaseUrl(bridgeUrl);
    const deadline = Date.now() + Math.max(5000, Number(totalTimeoutMs) || 90000);

    while (Date.now() < deadline) {
      const remaining = deadline - Date.now();
      const sliceMs = Math.min(25000, Math.max(1000, remaining));
      const data = await requestJson(`${base}/api/tasks/${encodeURIComponent(taskId)}?waitMs=${sliceMs}`, {
        method: 'GET',
        headers: buildHeaders(bridgeToken, false)
      });

      const task = data?.task;
      if (!task) {
        throw new Error(`MCP task "${taskId}" not found.`);
      }
      if (task.status === 'completed') {
        return task;
      }
      if (task.status === 'failed') {
        throw new Error(task.error || 'MCP AI rejected or failed the task.');
      }
    }

    throw new Error('Timed out waiting for MCP AI response. Hãy kiểm tra AI client đã kết nối nera-mcp chưa.');
  },

  async pollNextCommand(bridgeUrl = DEFAULT_BRIDGE_URL, bridgeToken = '', waitMs = 15000) {
    const base = normalizeBaseUrl(bridgeUrl);
    const clamped = Math.max(0, Math.min(Number(waitMs) || 0, 25000));
    const data = await requestJson(`${base}/api/commands/next?waitMs=${clamped}`, {
      method: 'GET',
      headers: buildHeaders(bridgeToken, false)
    });
    return data?.command || null;
  },

  async ackCommand(bridgeUrl = DEFAULT_BRIDGE_URL, bridgeToken = '', commandId, payload = {}) {
    const base = normalizeBaseUrl(bridgeUrl);
    const data = await requestJson(`${base}/api/commands/${encodeURIComponent(commandId)}/ack`, {
      method: 'POST',
      headers: buildHeaders(bridgeToken, true),
      body: JSON.stringify(payload)
    });
    return data?.command || null;
  }
};
