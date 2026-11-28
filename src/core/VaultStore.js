import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

/**
 * VaultStore - Persistent file-backed store for Nera MCP Server.
 * Mirrors Chrome Extension StorageManager (profiles, per-thread history, provider config, dispatch queue)
 * using safe path checks and masked secret retrieval.
 */
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function maskSecret(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (raw.length <= 8) return '***';
  return `${raw.slice(0, 4)}...${raw.slice(-4)}`;
}

export class VaultStore {
  constructor(vaultDir) {
    this.vaultDir = path.resolve(vaultDir || process.env.NERA_VAULT_DIR || path.join(os.homedir(), '.nera'));
  }

  resolveVaultPath(fileName) {
    const cleanName = String(fileName || '').trim();
    if (!cleanName || cleanName.includes('\0') || path.isAbsolute(cleanName)) {
      throw new Error('Invalid vault file name.');
    }
    const resolved = path.resolve(this.vaultDir, cleanName);
    const rel = path.relative(this.vaultDir, resolved);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error(`Path traversal rejected for "${cleanName}".`);
    }
    return resolved;
  }

  ensureDir() {
    fs.mkdirSync(this.vaultDir, { recursive: true });
  }

  readJson(fileName, fallback) {
    const filePath = this.resolveVaultPath(fileName);
    if (!fs.existsSync(filePath)) return fallback;
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      return fallback;
    }
  }

  writeJson(fileName, data) {
    this.ensureDir();
    const filePath = this.resolveVaultPath(fileName);
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  }

  listProfiles() {
    return this.readJson('profiles.json', []);
  }

  getProfile(nameOrId) {
    const q = String(nameOrId || '').trim().toLowerCase();
    return this.listProfiles().find(
      (p) => String(p.id || '').toLowerCase() === q || String(p.name || '').toLowerCase() === q
    ) || null;
  }

  upsertProfile(profileInput) {
    const profiles = this.listProfiles();
    const cleanName = String(profileInput?.name || '').trim();
    if (!cleanName) {
      throw new Error('Profile "name" is required.');
    }
    const id = String(profileInput.id || cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_')).trim();
    const next = {
      id,
      name: cleanName,
      mission: String(profileInput.mission || ''),
      target: String(profileInput.target || 'General technical & community readers'),
      slang: String(profileInput.slang || 'low'),
      formality: String(profileInput.formality || 'balanced'),
      length: String(profileInput.length || '1-3 concise sentences'),
      forbiddenTerms: Array.isArray(profileInput.forbiddenTerms)
        ? profileInput.forbiddenTerms.filter((t) => typeof t === 'string' && t.trim())
        : [],
      updatedAt: new Date().toISOString()
    };
    const idx = profiles.findIndex((p) => p.id === id);
    if (idx >= 0) profiles[idx] = next;
    else profiles.push(next);
    this.writeJson('profiles.json', profiles);
    return next;
  }

  deleteProfile(nameOrId) {
    const profiles = this.listProfiles();
    const q = String(nameOrId || '').trim().toLowerCase();
    const remaining = profiles.filter(
      (p) => String(p.id || '').toLowerCase() !== q && String(p.name || '').toLowerCase() !== q
    );
    const deleted = remaining.length < profiles.length;
    if (deleted) this.writeJson('profiles.json', remaining);
    return deleted;
  }

  normalizeThreadId(threadId) {
    const cleanId = String(threadId || 'default').trim().slice(0, 128) || 'default';
    return FORBIDDEN_KEYS.has(cleanId) ? `safe_${cleanId}` : cleanId;
  }

  getThreadHistory(threadId) {
    const all = this.readJson('history.json', {});
    if (!all || typeof all !== 'object' || Array.isArray(all)) return [];
    const cleanId = this.normalizeThreadId(threadId);
    return Object.hasOwn(all, cleanId) && Array.isArray(all[cleanId]) ? all[cleanId] : [];
  }

  appendThreadHistory(threadId, entry) {
    const raw = this.readJson('history.json', {});
    const all = Object.create(null);
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [key, val] of Object.entries(raw)) {
        if (!FORBIDDEN_KEYS.has(key) && Array.isArray(val)) {
          all[key] = val;
        }
      }
    }
    const cleanId = this.normalizeThreadId(threadId);
    const list = Array.isArray(all[cleanId]) ? all[cleanId] : [];
    list.push({ ...entry, timestamp: Date.now() });
    all[cleanId] = list.slice(-10);
    this.writeJson('history.json', all);
    return all[cleanId];
  }

  enqueueDispatch(job) {
    const queue = this.readJson('queue.json', []);
    const item = {
      id: `nera_job_${Date.now()}_${queue.length + 1}`,
      createdAt: new Date().toISOString(),
      status: 'pending',
      ...job
    };
    queue.push(item);
    this.writeJson('queue.json', queue.slice(-50));
    return item;
  }

  getQueue() {
    return this.readJson('queue.json', []);
  }

  resolveRuntimeConfig(overrides = {}) {
    const saved = this.readJson('config.json', {});
    const provider = overrides.provider || saved.provider || process.env.NERA_PROVIDER || 'gemini';
    let apiKey = overrides.apiKey || saved.apiKey || process.env.NERA_API_KEY || '';
    if (!apiKey) {
      if (provider === 'gemini') apiKey = process.env.GEMINI_API_KEY || '';
      else if (provider === 'openai') apiKey = process.env.OPENAI_API_KEY || '';
      else if (provider === 'groq') apiKey = process.env.GROQ_API_KEY || '';
    }
    return {
      provider,
      model: overrides.model || saved.model || process.env.NERA_MODEL || undefined,
      apiKey,
      persona: overrides.persona || saved.persona || 'Hawl',
      tone: overrides.tone || saved.tone || 'supportive',
      style: overrides.style || saved.style || 'casual'
    };
  }

  getMaskedConfig(overrides = {}) {
    const cfg = this.resolveRuntimeConfig(overrides);
    return {
      provider: cfg.provider,
      model: cfg.model || null,
      hasApiKey: Boolean(cfg.apiKey),
      apiKeyMasked: maskSecret(cfg.apiKey),
      persona: cfg.persona,
      tone: cfg.tone,
      style: cfg.style
    };
  }
}
