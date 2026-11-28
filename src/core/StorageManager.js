/**
 * StorageManager - Centralized Persistence Layer (Zero-API-Key MCP Edition)
 */
export const DEFAULT_NERA_CONFIG = {
  bridgeUrl: 'http://127.0.0.1:3939',
  bridgeToken: '',
  mcpTimeoutMs: 90000,
  persona: 'Hawl',
  customPrompt: '',
  tone: 'neutral',
  style: 'casual',
  stealthLevel: 'standard',
  agentProfiles: [],
  activeProfileId: null,
  autopilotActive: false,
  autopilotMaxComments: 15,
  autopilotBlockedTerms: [],
  watchModeActive: false,
  watchDwellSec: 4,
  watchTargetKeywords: [],
  watchAutoSubmit: false
};

export const StorageManager = {
  async getConfig() {
    const stored = await chrome.storage.local.get(Object.keys(DEFAULT_NERA_CONFIG));
    return {
      ...DEFAULT_NERA_CONFIG,
      ...stored,
      bridgeUrl: (stored.bridgeUrl || DEFAULT_NERA_CONFIG.bridgeUrl).trim(),
      mcpTimeoutMs: Number(stored.mcpTimeoutMs) || DEFAULT_NERA_CONFIG.mcpTimeoutMs,
      autopilotMaxComments: Number(stored.autopilotMaxComments) || DEFAULT_NERA_CONFIG.autopilotMaxComments,
      autopilotBlockedTerms: Array.isArray(stored.autopilotBlockedTerms) ? stored.autopilotBlockedTerms : [],
      watchModeActive: Boolean(stored.watchModeActive),
      watchDwellSec: stored.watchDwellSec !== undefined ? Number(stored.watchDwellSec) : DEFAULT_NERA_CONFIG.watchDwellSec,
      watchTargetKeywords: Array.isArray(stored.watchTargetKeywords) ? stored.watchTargetKeywords : [],
      watchAutoSubmit: Boolean(stored.watchAutoSubmit)
    };
  },

  async setConfig(config) {
    return await chrome.storage.local.set(config);
  },

  async get(keys) {
    return await chrome.storage.local.get(keys);
  },

  async set(data) {
    return await chrome.storage.local.set(data);
  },

  async getThreadHistory(threadId) {
    const key = `hist_${threadId}`;
    const result = await chrome.storage.local.get(key);
    return result[key] || [];
  },

  async saveToThreadHistory(threadId, entry) {
    const key = `hist_${threadId}`;
    const history = await this.getThreadHistory(threadId);
    history.push({ ...entry, timestamp: Date.now() });
    const limitedHistory = history.slice(-10);
    await chrome.storage.local.set({ [key]: limitedHistory });
  }
};
