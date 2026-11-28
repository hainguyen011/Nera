import * as http from 'node:http';
import * as crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { URL } from 'node:url';
import { VaultStore } from '../core/VaultStore.js';
import { sanitizeUntrustedInput } from '../core/PersonaEngine.js';

const MAX_BODY_BYTES = 256 * 1024;
const DEFAULT_PORT = 3939;
const DEFAULT_HOST = '127.0.0.1';

function parseAllowedExtensionIds(raw) {
  if (Array.isArray(raw)) {
    return raw.map((id) => String(id).trim().toLowerCase()).filter(Boolean);
  }
  const str = String(raw || '').trim();
  if (!str) return [];
  return str.split(',').map((id) => id.trim().toLowerCase()).filter(Boolean);
}

function isAllowedOrigin(origin, allowedExtensionIds = []) {
  if (!origin) return true;
  if (origin.startsWith('chrome-extension://')) {
    const extId = origin.slice('chrome-extension://'.length).split('/')[0].toLowerCase();
    if (!/^[a-p]{32}$|^[a-z0-9_-]{8,64}$/.test(extId)) return false;
    if (allowedExtensionIds.length > 0) {
      return allowedExtensionIds.includes(extId);
    }
    return true;
  }
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) return true;
  return false;
}

function isAllowedHostHeader(hostHeader) {
  if (!hostHeader) return false;
  return /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(String(hostHeader).trim());
}

function safeTokenEquals(expected, actual) {
  const a = Buffer.from(String(expected || ''), 'utf8');
  const b = Buffer.from(String(actual || ''), 'utf8');
  if (a.length !== b.length) {
    const dummy = Buffer.alloc(a.length);
    crypto.timingSafeEqual(a, dummy);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function sanitizeHttpUrl(rawUrl, maxLen = 1000) {
  const raw = String(rawUrl || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString().slice(0, maxLen);
  } catch {
    return '';
  }
}

function sanitizeTargetId(rawTargetId) {
  return String(rawTargetId || '').replace(/[^a-zA-Z0-9_:-]/g, '').slice(0, 80);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Payload exceeds 256KB limit'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON request body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload, origin = '', allowedExtensionIds = []) {
  const allowOrigin = origin && isAllowedOrigin(origin, allowedExtensionIds) ? origin : 'null';
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Vary': 'Origin',
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Nera-Token'
  });
  res.end(JSON.stringify(payload));
}

/**
 * McpBrowserBridge - Zero-API-Key local loopback HTTP bridge between
 * Nera Chrome Extension and Nera MCP Server (AI Host).
 */
export class McpBrowserBridge {
  constructor(options = {}) {
    this.host = options.host || process.env.NERA_BRIDGE_HOST || DEFAULT_HOST;
    this.port = Number(options.port ?? process.env.NERA_BRIDGE_PORT ?? DEFAULT_PORT);
    this.token = options.token ?? process.env.NERA_BRIDGE_TOKEN ?? '';
    this.allowedExtensionIds = parseAllowedExtensionIds(
      options.allowedExtensionIds ?? process.env.NERA_ALLOWED_EXTENSION_IDS ?? ''
    );
    this.vault = options.vault || new VaultStore(options.vaultDir);
    this.events = new EventEmitter();
    this.events.setMaxListeners(100);
    this.server = null;
    this.boundPort = null;
  }

  getBridgeUrl() {
    const activePort = this.boundPort ?? this.port;
    return `http://${this.host}:${activePort}`;
  }

  getState() {
    return this.vault.readJson('bridge_state.json', {
      lastHeartbeat: null,
      extensionVersion: null,
      activeTab: null,
      activePersona: 'Hawl',
      activeProfileId: null,
      autopilotActive: false,
      watchModeActive: false,
      watchTargetKeywords: []
    });
  }

  recordHeartbeat(payload = {}) {
    const current = this.getState();
    const incomingTab = payload.activeTab && typeof payload.activeTab === 'object'
      ? {
          url: sanitizeHttpUrl(payload.activeTab.url),
          title: sanitizeUntrustedInput(payload.activeTab.title || '', 200),
          platform: sanitizeUntrustedInput(payload.activeTab.platform || 'general', 32)
        }
      : current.activeTab;

    const next = {
      ...current,
      lastHeartbeat: new Date().toISOString(),
      extensionVersion: payload.extensionVersion ? sanitizeUntrustedInput(payload.extensionVersion, 32) : current.extensionVersion,
      activeTab: incomingTab,
      activePersona: payload.persona ? sanitizeUntrustedInput(payload.persona, 64) : current.activePersona,
      activeProfileId: payload.activeProfileId ?? current.activeProfileId,
      autopilotActive: typeof payload.autopilotActive === 'boolean' ? payload.autopilotActive : Boolean(current.autopilotActive),
      watchModeActive: typeof payload.watchModeActive === 'boolean' ? payload.watchModeActive : Boolean(current.watchModeActive),
      watchTargetKeywords: Array.isArray(payload.watchTargetKeywords)
        ? payload.watchTargetKeywords.slice(0, 30).map((k) => sanitizeUntrustedInput(k, 60)).filter(Boolean)
        : (current.watchTargetKeywords || [])
    };
    this.vault.writeJson('bridge_state.json', next);

    if (Array.isArray(payload.profiles)) {
      for (const p of payload.profiles) {
        if (p && p.name) {
          this.vault.upsertProfile(p);
        }
      }
    }

    this.events.emit('heartbeat', next);
    return next;
  }

  getStatus() {
    const state = this.getState();
    const lastTs = state.lastHeartbeat ? Date.parse(state.lastHeartbeat) : 0;
    const extensionConnected = Boolean(lastTs && (Date.now() - lastTs) < 45000);
    const tasks = this.listTasks();
    const commands = this.listCommands();

    return {
      ok: true,
      bridgeMode: 'mcp_zero_api_key',
      bridgeUrl: this.getBridgeUrl(),
      extensionConnected,
      lastHeartbeat: state.lastHeartbeat,
      extensionVersion: state.extensionVersion,
      activeTab: state.activeTab,
      activePersona: state.activePersona,
      activeProfileId: state.activeProfileId,
      autopilotActive: Boolean(state.autopilotActive),
      watchModeActive: Boolean(state.watchModeActive),
      watchTargetKeywords: state.watchTargetKeywords || [],
      pendingTaskCount: tasks.filter((t) => t.status === 'pending').length,
      pendingCommandCount: commands.filter((c) => c.status === 'pending').length,
      profileCount: this.vault.listProfiles().length
    };
  }

  listTasks(statusFilter = '') {
    const tasks = this.vault.readJson('tasks.json', []);
    if (!statusFilter || statusFilter === 'all') return tasks;
    return tasks.filter((t) => t.status === statusFilter);
  }

  getTask(taskId) {
    return this.listTasks().find((t) => t.id === taskId) || null;
  }

  createTask(input = {}) {
    const tasks = this.listTasks();
    const id = `nera_task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const safePostExcerpt = sanitizeUntrustedInput(input.rawPostExcerpt || '', 2500);
    const rawUserPrompt = String(input.userPrompt || '');
    const fencedUserPrompt = rawUserPrompt.includes('<untrusted_social_post>')
      ? rawUserPrompt
      : `<untrusted_social_post>\n${safePostExcerpt}\n</untrusted_social_post>`;
    const safeImageUrls = Array.isArray(input.imageUrls)
      ? input.imageUrls.map((u) => sanitizeHttpUrl(u)).filter(Boolean).slice(0, 5)
      : [];

    const task = {
      id,
      type: String(input.type || 'SYNTHESIZE_REPLY'),
      triggerSignal: sanitizeUntrustedInput(input.triggerSignal || 'manual', 48),
      status: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      platform: sanitizeUntrustedInput(input.platform || 'general', 32),
      mode: String(input.mode || 'POST'),
      author: sanitizeUntrustedInput(input.author || 'Unknown', 80),
      threadId: this.vault.normalizeThreadId(input.threadId),
      persona: sanitizeUntrustedInput(input.persona || 'Hawl', 64),
      profileApplied: input.profileApplied ? sanitizeUntrustedInput(input.profileApplied, 80) : null,
      intent: input.intent ? sanitizeUntrustedInput(input.intent, 120) : 'auto',
      userHint: input.userHint ? sanitizeUntrustedInput(input.userHint, 300) : '',
      rawPostExcerpt: safePostExcerpt,
      systemPrompt: String(input.systemPrompt || ''),
      userPrompt: fencedUserPrompt,
      tabUrl: sanitizeHttpUrl(input.tabUrl),
      targetId: sanitizeTargetId(input.targetId),
      imageUrls: safeImageUrls,
      result: null,
      error: null
    };

    tasks.push(task);
    this.vault.writeJson('tasks.json', tasks.slice(-50));
    this.events.emit('task:created', task);
    return task;
  }

  submitTaskResult(taskId, payload = {}) {
    const tasks = this.listTasks();
    const idx = tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) return null;

    const existing = tasks[idx];
    const hasError = Boolean(payload.error);
    const updated = {
      ...existing,
      status: hasError ? 'failed' : 'completed',
      updatedAt: new Date().toISOString(),
      error: hasError ? String(payload.error) : null,
      result: hasError
        ? null
        : {
            comment: payload.comment !== undefined ? String(payload.comment) : '',
            intents: Array.isArray(payload.intents) ? payload.intents.slice(0, 3).map(String) : undefined,
            recommended: payload.recommended ? String(payload.recommended) : undefined,
            sentiment: payload.sentiment || null,
            autoDeploy: Boolean(payload.autoDeploy),
            autoSubmit: typeof payload.autoSubmit === 'boolean' ? payload.autoSubmit : undefined,
            stealthLevel: payload.stealthLevel || undefined,
            respondedBy: payload.respondedBy || 'mcp_connected_ai'
          }
    };

    tasks[idx] = updated;
    this.vault.writeJson('tasks.json', tasks);

    if (!hasError && updated.type === 'SYNTHESIZE_REPLY' && updated.result?.comment) {
      this.vault.appendThreadHistory(updated.threadId || 'default', {
        postContent: sanitizeUntrustedInput(updated.rawPostExcerpt, 120),
        comment: updated.result.comment
      });
    }

    this.events.emit(`task:resolved:${taskId}`, updated);
    this.events.emit('task:updated', updated);
    return updated;
  }

  waitForTaskResolution(taskId, waitMs = 25000) {
    const current = this.getTask(taskId);
    if (!current || current.status !== 'pending') {
      return Promise.resolve(current);
    }

    const clamped = Math.max(0, Math.min(Number(waitMs) || 0, 30000));
    if (clamped === 0) return Promise.resolve(current);

    return new Promise((resolve) => {
      const eventName = `task:resolved:${taskId}`;
      const timer = setTimeout(() => {
        this.events.off(eventName, onResolved);
        resolve(this.getTask(taskId));
      }, clamped);

      const onResolved = (task) => {
        clearTimeout(timer);
        resolve(task);
      };

      this.events.once(eventName, onResolved);
    });
  }

  waitForPendingTasks(waitMs = 0) {
    const existing = this.listTasks('pending');
    if (existing.length > 0) return Promise.resolve(existing);

    const clamped = Math.max(0, Math.min(Number(waitMs) || 0, 25000));
    if (clamped === 0) return Promise.resolve([]);

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.events.off('task:created', onCreated);
        resolve(this.listTasks('pending'));
      }, clamped);

      const onCreated = () => {
        clearTimeout(timer);
        resolve(this.listTasks('pending'));
      };

      this.events.once('task:created', onCreated);
    });
  }

  listCommands(statusFilter = '') {
    const commands = this.vault.readJson('commands.json', []);
    if (!statusFilter || statusFilter === 'all') return commands;
    return commands.filter((c) => c.status === statusFilter);
  }

  getCommand(commandId) {
    return this.listCommands().find((c) => c.id === commandId) || null;
  }

  dispatchCommand(input = {}) {
    const commands = this.listCommands();
    const rawPayload = input.payload && typeof input.payload === 'object' ? { ...input.payload } : {};
    if (rawPayload.targetId !== undefined) {
      rawPayload.targetId = sanitizeTargetId(rawPayload.targetId);
    }
    const cmd = {
      id: `nera_cmd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      action: String(input.action || 'PING'),
      payload: rawPayload,
      status: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ackResult: null,
      error: null
    };
    commands.push(cmd);
    this.vault.writeJson('commands.json', commands.slice(-50));
    this.events.emit('command:created', cmd);
    return cmd;
  }

  waitForNextCommand(waitMs = 20000) {
    const pending = this.listCommands('pending');
    if (pending.length > 0) return Promise.resolve(pending[0]);

    const clamped = Math.max(0, Math.min(Number(waitMs) || 0, 25000));
    if (clamped === 0) return Promise.resolve(null);

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.events.off('command:created', onCreated);
        const nowPending = this.listCommands('pending');
        resolve(nowPending[0] || null);
      }, clamped);

      const onCreated = (cmd) => {
        clearTimeout(timer);
        resolve(cmd);
      };

      this.events.once('command:created', onCreated);
    });
  }

  ackCommand(commandId, ackPayload = {}) {
    const commands = this.listCommands();
    const idx = commands.findIndex((c) => c.id === commandId);
    if (idx === -1) return null;

    const updated = {
      ...commands[idx],
      status: ackPayload.error ? 'failed' : 'completed',
      updatedAt: new Date().toISOString(),
      ackResult: ackPayload.result ?? null,
      error: ackPayload.error ? String(ackPayload.error) : null
    };
    commands[idx] = updated;
    this.vault.writeJson('commands.json', commands);
    this.events.emit(`command:acked:${commandId}`, updated);
    return updated;
  }

  waitForCommandAck(commandId, waitMs = 15000) {
    const current = this.getCommand(commandId);
    if (!current || current.status !== 'pending') {
      return Promise.resolve(current);
    }

    const clamped = Math.max(0, Math.min(Number(waitMs) || 0, 25000));
    if (clamped === 0) return Promise.resolve(current);

    return new Promise((resolve) => {
      const eventName = `command:acked:${commandId}`;
      const timer = setTimeout(() => {
        this.events.off(eventName, onAcked);
        resolve(this.getCommand(commandId));
      }, clamped);

      const onAcked = (cmd) => {
        clearTimeout(timer);
        resolve(cmd);
      };

      this.events.once(eventName, onAcked);
    });
  }

  async handleHttpRequest(req, res) {
    const origin = req.headers.origin || '';
    const respond = (status, payload) => sendJson(res, status, payload, origin, this.allowedExtensionIds);

    if (!isAllowedHostHeader(req.headers.host)) {
      respond(403, { ok: false, error: 'Forbidden host header' });
      return;
    }
    if (!isAllowedOrigin(origin, this.allowedExtensionIds)) {
      respond(403, { ok: false, error: 'Forbidden origin' });
      return;
    }

    if (req.method === 'OPTIONS') {
      respond(204, {});
      return;
    }

    if (this.token && !safeTokenEquals(this.token, req.headers['x-nera-token'])) {
      respond(401, { ok: false, error: 'Invalid or missing X-Nera-Token' });
      return;
    }

    const parsedUrl = new URL(req.url || '/', `http://${this.host}:${this.boundPort ?? this.port}`);
    const pathname = parsedUrl.pathname;

    try {
      if (req.method === 'GET' && pathname === '/api/bridge/status') {
        respond(200, this.getStatus());
        return;
      }

      if (req.method === 'POST' && pathname === '/api/bridge/heartbeat') {
        const body = await readJsonBody(req);
        const state = this.recordHeartbeat(body);
        respond(200, {
          ok: true,
          state,
          profiles: this.vault.listProfiles(),
          pendingCommandCount: this.listCommands('pending').length
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/tasks') {
        const statusFilter = parsedUrl.searchParams.get('status') || '';
        const waitMs = Number(parsedUrl.searchParams.get('waitMs') || 0);
        const tasks = statusFilter === 'pending' && waitMs > 0
          ? await this.waitForPendingTasks(waitMs)
          : this.listTasks(statusFilter);
        respond(200, { ok: true, tasks });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/tasks') {
        const body = await readJsonBody(req);
        const task = this.createTask(body);
        respond(201, { ok: true, task });
        return;
      }

      const taskResultMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/result$/);
      if (req.method === 'POST' && taskResultMatch) {
        const body = await readJsonBody(req);
        const updated = this.submitTaskResult(decodeURIComponent(taskResultMatch[1]), body);
        if (!updated) {
          respond(404, { ok: false, error: 'Task not found' });
          return;
        }
        respond(200, { ok: true, task: updated });
        return;
      }

      const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
      if (req.method === 'GET' && taskMatch) {
        const taskId = decodeURIComponent(taskMatch[1]);
        const waitMs = Number(parsedUrl.searchParams.get('waitMs') || 0);
        const task = waitMs > 0 ? await this.waitForTaskResolution(taskId, waitMs) : this.getTask(taskId);
        if (!task) {
          respond(404, { ok: false, error: 'Task not found' });
          return;
        }
        respond(200, { ok: true, task });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/commands/next') {
        const waitMs = Number(parsedUrl.searchParams.get('waitMs') || 0);
        const command = await this.waitForNextCommand(waitMs);
        respond(200, { ok: true, command });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/commands') {
        const statusFilter = parsedUrl.searchParams.get('status') || '';
        respond(200, { ok: true, commands: this.listCommands(statusFilter) });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/commands') {
        const body = await readJsonBody(req);
        const waitMs = Number(parsedUrl.searchParams.get('waitMs') || body.waitMs || 0);
        const cmd = this.dispatchCommand(body);
        const finalCmd = waitMs > 0 ? await this.waitForCommandAck(cmd.id, waitMs) : cmd;
        respond(201, { ok: true, command: finalCmd });
        return;
      }

      const cmdAckMatch = pathname.match(/^\/api\/commands\/([^/]+)\/ack$/);
      if (req.method === 'POST' && cmdAckMatch) {
        const body = await readJsonBody(req);
        const updated = this.ackCommand(decodeURIComponent(cmdAckMatch[1]), body);
        if (!updated) {
          respond(404, { ok: false, error: 'Command not found' });
          return;
        }
        respond(200, { ok: true, command: updated });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/profiles') {
        respond(200, { ok: true, profiles: this.vault.listProfiles() });
        return;
      }

      respond(404, { ok: false, error: `Unknown endpoint: ${pathname}` });
    } catch (err) {
      respond(400, { ok: false, error: err?.message || 'Bridge error' });
    }
  }

  start() {
    if (this.server) return Promise.resolve({ started: true, port: this.boundPort });

    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        this.handleHttpRequest(req, res);
      });

      const onError = (err) => {
        if (err && err.code === 'EADDRINUSE') {
          resolve({ started: false, reason: 'EADDRINUSE', bridgeUrl: this.getBridgeUrl() });
          return;
        }
        reject(err);
      };

      server.once('error', onError);
      server.listen(this.port, this.host, () => {
        server.off('error', onError);
        const addr = server.address();
        this.server = server;
        this.boundPort = typeof addr === 'object' && addr ? addr.port : this.port;
        resolve({ started: true, port: this.boundPort, bridgeUrl: this.getBridgeUrl() });
      });
    });
  }

  stop() {
    if (!this.server) return Promise.resolve();
    return new Promise((resolve) => {
      const s = this.server;
      this.server = null;
      this.boundPort = null;
      s.close(() => resolve());
    });
  }
}

/**
 * Returns a unified accessor that works in-process, against a running HTTP loopback bridge,
 * or directly via a non-listening VaultStore-backed bridge instance (unit tests / offline).
 */
export function createBridgeAccessor(options = {}, vault = null) {
  if (options.remoteBridgeUrl) {
    const base = String(options.remoteBridgeUrl).replace(/\/+$/, '');
    const token = options.bridgeToken || process.env.NERA_BRIDGE_TOKEN || '';
    const request = async (path, init = {}) => {
      const headers = { ...(init.headers || {}) };
      if (token) headers['X-Nera-Token'] = token;
      const res = await fetch(`${base}${path}`, { ...init, headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Remote bridge error HTTP ${res.status}`);
      return data;
    };

    return {
      async getStatus() {
        return await request('/api/bridge/status');
      },
      async getTasks(status = 'pending', waitMs = 0) {
        const data = await request(`/api/tasks?status=${encodeURIComponent(status)}&waitMs=${Number(waitMs) || 0}`);
        return data.tasks || [];
      },
      async submitTaskResult(taskId, body) {
        const data = await request(`/api/tasks/${encodeURIComponent(taskId)}/result`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        return data.task;
      },
      async dispatchCommand(body, waitMs = 0) {
        const data = await request(`/api/commands?waitMs=${Number(waitMs) || 0}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        return data.command;
      }
    };
  }

  const localBridge = options.bridge || new McpBrowserBridge({
    vault,
    token: options.bridgeToken
  });

  return {
    async getStatus() {
      return localBridge.getStatus();
    },
    async getTasks(status = 'pending', waitMs = 0) {
      return status === 'pending' && waitMs > 0
        ? await localBridge.waitForPendingTasks(waitMs)
        : localBridge.listTasks(status);
    },
    async submitTaskResult(taskId, body) {
      return localBridge.submitTaskResult(taskId, body);
    },
    async dispatchCommand(body, waitMs = 0) {
      const cmd = localBridge.dispatchCommand(body);
      return waitMs > 0 ? await localBridge.waitForCommandAck(cmd.id, waitMs) : cmd;
    }
  };
}
