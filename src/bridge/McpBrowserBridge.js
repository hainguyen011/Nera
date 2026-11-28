import * as http from 'node:http';
import { EventEmitter } from 'node:events';
import { URL } from 'node:url';
import { VaultStore } from '../core/VaultStore.js';
import { sanitizeUntrustedInput } from '../core/PersonaEngine.js';

const MAX_BODY_BYTES = 256 * 1024;
const DEFAULT_PORT = 3939;
const DEFAULT_HOST = '127.0.0.1';

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (origin.startsWith('chrome-extension://')) return true;
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) return true;
  return false;
}

function isAllowedHostHeader(hostHeader) {
  if (!hostHeader) return true;
  return /^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(hostHeader);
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

function sendJson(res, statusCode, payload, origin = '*') {
  const allowOrigin = origin && isAllowedOrigin(origin) ? origin : 'null';
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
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
    const next = {
      ...current,
      lastHeartbeat: new Date().toISOString(),
      extensionVersion: payload.extensionVersion || current.extensionVersion,
      activeTab: payload.activeTab || current.activeTab,
      activePersona: payload.persona || current.activePersona,
      activeProfileId: payload.activeProfileId ?? current.activeProfileId,
      autopilotActive: typeof payload.autopilotActive === 'boolean' ? payload.autopilotActive : Boolean(current.autopilotActive),
      watchModeActive: typeof payload.watchModeActive === 'boolean' ? payload.watchModeActive : Boolean(current.watchModeActive),
      watchTargetKeywords: Array.isArray(payload.watchTargetKeywords)
        ? payload.watchTargetKeywords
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
    const task = {
      id,
      type: String(input.type || 'SYNTHESIZE_REPLY'),
      triggerSignal: String(input.triggerSignal || 'manual'),
      status: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      platform: String(input.platform || 'general'),
      mode: String(input.mode || 'POST'),
      author: sanitizeUntrustedInput(input.author || 'Unknown', 80),
      threadId: input.threadId ? String(input.threadId) : 'default',
      persona: String(input.persona || 'Hawl'),
      profileApplied: input.profileApplied || null,
      intent: input.intent ? sanitizeUntrustedInput(input.intent, 120) : 'auto',
      userHint: input.userHint ? sanitizeUntrustedInput(input.userHint, 300) : '',
      rawPostExcerpt: sanitizeUntrustedInput(input.rawPostExcerpt || '', 2500),
      systemPrompt: String(input.systemPrompt || ''),
      userPrompt: String(input.userPrompt || ''),
      tabUrl: input.tabUrl ? String(input.tabUrl) : '',
      targetId: input.targetId ? String(input.targetId) : '',
      imageUrls: Array.isArray(input.imageUrls) ? input.imageUrls.slice(0, 5) : [],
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
    const cmd = {
      id: `nera_cmd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      action: String(input.action || 'PING'),
      payload: input.payload && typeof input.payload === 'object' ? input.payload : {},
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
    if (!isAllowedHostHeader(req.headers.host)) {
      sendJson(res, 403, { ok: false, error: 'Forbidden host header' }, origin);
      return;
    }
    if (!isAllowedOrigin(origin)) {
      sendJson(res, 403, { ok: false, error: 'Forbidden origin' }, origin);
      return;
    }

    if (req.method === 'OPTIONS') {
      sendJson(res, 204, {}, origin);
      return;
    }

    if (this.token && req.headers['x-nera-token'] !== this.token) {
      sendJson(res, 401, { ok: false, error: 'Invalid or missing X-Nera-Token' }, origin);
      return;
    }

    const parsedUrl = new URL(req.url || '/', `http://${this.host}:${this.boundPort ?? this.port}`);
    const pathname = parsedUrl.pathname;

    try {
      if (req.method === 'GET' && pathname === '/api/bridge/status') {
        sendJson(res, 200, this.getStatus(), origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/bridge/heartbeat') {
        const body = await readJsonBody(req);
        const state = this.recordHeartbeat(body);
        sendJson(res, 200, {
          ok: true,
          state,
          profiles: this.vault.listProfiles(),
          pendingCommandCount: this.listCommands('pending').length
        }, origin);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/tasks') {
        const statusFilter = parsedUrl.searchParams.get('status') || '';
        const waitMs = Number(parsedUrl.searchParams.get('waitMs') || 0);
        const tasks = statusFilter === 'pending' && waitMs > 0
          ? await this.waitForPendingTasks(waitMs)
          : this.listTasks(statusFilter);
        sendJson(res, 200, { ok: true, tasks }, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/tasks') {
        const body = await readJsonBody(req);
        const task = this.createTask(body);
        sendJson(res, 201, { ok: true, task }, origin);
        return;
      }

      const taskResultMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/result$/);
      if (req.method === 'POST' && taskResultMatch) {
        const body = await readJsonBody(req);
        const updated = this.submitTaskResult(decodeURIComponent(taskResultMatch[1]), body);
        if (!updated) {
          sendJson(res, 404, { ok: false, error: 'Task not found' }, origin);
          return;
        }
        sendJson(res, 200, { ok: true, task: updated }, origin);
        return;
      }

      const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
      if (req.method === 'GET' && taskMatch) {
        const taskId = decodeURIComponent(taskMatch[1]);
        const waitMs = Number(parsedUrl.searchParams.get('waitMs') || 0);
        const task = waitMs > 0 ? await this.waitForTaskResolution(taskId, waitMs) : this.getTask(taskId);
        if (!task) {
          sendJson(res, 404, { ok: false, error: 'Task not found' }, origin);
          return;
        }
        sendJson(res, 200, { ok: true, task }, origin);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/commands/next') {
        const waitMs = Number(parsedUrl.searchParams.get('waitMs') || 0);
        const command = await this.waitForNextCommand(waitMs);
        sendJson(res, 200, { ok: true, command }, origin);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/commands') {
        const statusFilter = parsedUrl.searchParams.get('status') || '';
        sendJson(res, 200, { ok: true, commands: this.listCommands(statusFilter) }, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/commands') {
        const body = await readJsonBody(req);
        const waitMs = Number(parsedUrl.searchParams.get('waitMs') || body.waitMs || 0);
        const cmd = this.dispatchCommand(body);
        const finalCmd = waitMs > 0 ? await this.waitForCommandAck(cmd.id, waitMs) : cmd;
        sendJson(res, 201, { ok: true, command: finalCmd }, origin);
        return;
      }

      const cmdAckMatch = pathname.match(/^\/api\/commands\/([^/]+)\/ack$/);
      if (req.method === 'POST' && cmdAckMatch) {
        const body = await readJsonBody(req);
        const updated = this.ackCommand(decodeURIComponent(cmdAckMatch[1]), body);
        if (!updated) {
          sendJson(res, 404, { ok: false, error: 'Command not found' }, origin);
          return;
        }
        sendJson(res, 200, { ok: true, command: updated }, origin);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/profiles') {
        sendJson(res, 200, { ok: true, profiles: this.vault.listProfiles() }, origin);
        return;
      }

      sendJson(res, 404, { ok: false, error: `Unknown endpoint: ${pathname}` }, origin);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err?.message || 'Bridge error' }, origin);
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
