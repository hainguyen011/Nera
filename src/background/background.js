/**
 * Nera Background - Zero-API-Key MCP Bridge Service Worker (ES Module)
 */
import { StorageManager } from '../core/StorageManager.js';
import { buildInfiltrationPrompts, sanitizeUntrustedInput } from '../core/PersonaEngine.js';
import { McpBridgeClient } from '../core/McpBridgeClient.js';

const HEARTBEAT_ALARM = 'nera-mcp-heartbeat';
let bridgeConnected = false;
let commandLoopRunning = false;

function broadcastLog(text, status = 'info') {
  chrome.runtime.sendMessage({
    type: 'LOG_UPDATE',
    text,
    status
  }).catch(() => {});
}

function broadcastBridgeStatus(status) {
  chrome.runtime.sendMessage({
    type: 'MCP_STATUS_UPDATE',
    data: status
  }).catch(() => {});
}

function inferPlatformFromUrl(url = '') {
  const lower = String(url).toLowerCase();
  if (lower.includes('facebook.com')) return 'facebook';
  if (lower.includes('x.com') || lower.includes('twitter.com')) return 'x';
  if (lower.includes('linkedin.com')) return 'linkedin';
  if (lower.includes('threads.net')) return 'threads';
  return 'general';
}

async function getActiveSocialTab() {
  try {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tabs[0]) return tabs[0];
    const socialTabs = await chrome.tabs.query({
      url: ['https://*.facebook.com/*', 'https://*.x.com/*', 'https://*.twitter.com/*', 'https://*.linkedin.com/*']
    });
    return socialTabs[0] || null;
  } catch {
    return null;
  }
}

async function syncBridgeHeartbeat() {
  try {
    const config = await StorageManager.getConfig();
    const tab = await getActiveSocialTab();
    const activeTab = tab
      ? { url: tab.url || '', title: tab.title || '', platform: inferPlatformFromUrl(tab.url || '') }
      : null;

    const res = await McpBridgeClient.sendHeartbeat(config.bridgeUrl, config.bridgeToken, {
      extensionVersion: chrome.runtime.getManifest?.().version || '2.0.0',
      activeTab,
      persona: config.persona,
      activeProfileId: config.activeProfileId,
      autopilotActive: Boolean(config.autopilotActive),
      watchModeActive: Boolean(config.watchModeActive),
      watchTargetKeywords: Array.isArray(config.watchTargetKeywords) ? config.watchTargetKeywords : [],
      profiles: config.agentProfiles || []
    });

    bridgeConnected = true;
    broadcastBridgeStatus({
      connected: true,
      bridgeUrl: config.bridgeUrl,
      pendingCommandCount: res.pendingCommandCount || 0
    });
    ensureCommandLoop();
    return { connected: true, bridgeUrl: config.bridgeUrl, ...res };
  } catch (err) {
    bridgeConnected = false;
    const config = await StorageManager.getConfig().catch(() => ({ bridgeUrl: 'http://127.0.0.1:3939' }));
    const errMsg = err?.message || 'MCP Bridge unreachable';
    broadcastBridgeStatus({ connected: false, bridgeUrl: config.bridgeUrl, error: errMsg });
    return { connected: false, bridgeUrl: config.bridgeUrl, error: errMsg };
  }
}

async function executeInboundCommand(cmd) {
  const config = await StorageManager.getConfig();
  try {
    if (cmd.action === 'PING') {
      await McpBridgeClient.ackCommand(config.bridgeUrl, config.bridgeToken, cmd.id, {
        result: { pongAt: new Date().toISOString(), extensionConnected: true }
      });
      return;
    }

    if (cmd.action === 'SYNC_PROFILE') {
      const nextPersona = cmd.payload?.persona;
      if (nextPersona) {
        await StorageManager.setConfig({ persona: nextPersona });
        broadcastLog(`[MCP] Synced active persona -> ${nextPersona}`, 'ai');
      }
      await McpBridgeClient.ackCommand(config.bridgeUrl, config.bridgeToken, cmd.id, {
        result: { syncedPersona: nextPersona || config.persona }
      });
      return;
    }

    if (cmd.action === 'SET_AUTOPILOT') {
      const updates = {};
      if (typeof cmd.payload?.enabled === 'boolean') updates.autopilotActive = cmd.payload.enabled;
      if (cmd.payload?.persona) updates.persona = cmd.payload.persona;
      if (typeof cmd.payload?.maxComments === 'number' && cmd.payload.maxComments > 0) {
        updates.autopilotMaxComments = Math.round(cmd.payload.maxComments);
      }
      if (Array.isArray(cmd.payload?.blockedTerms)) {
        updates.autopilotBlockedTerms = cmd.payload.blockedTerms;
      }
      if (Object.keys(updates).length > 0) {
        await StorageManager.setConfig(updates);
      }

      const nextEnabled = typeof updates.autopilotActive === 'boolean' ? updates.autopilotActive : Boolean(config.autopilotActive);
      const tab = await getActiveSocialTab();
      let tabAck = null;
      if (tab && tab.id) {
        tabAck = await chrome.tabs.sendMessage(tab.id, {
          type: 'NERA_SET_AUTOPILOT',
          payload: cmd.payload || {}
        }).catch(() => null);
      }

      broadcastLog(
        nextEnabled ? '[MCP] Remote Autopilot ENGAGED for active group/feed.' : '[MCP] Remote Autopilot PAUSED.',
        nextEnabled ? 'success' : 'warning'
      );
      await syncBridgeHeartbeat();
      await McpBridgeClient.ackCommand(config.bridgeUrl, config.bridgeToken, cmd.id, {
        result: { autopilotActive: nextEnabled, ...(tabAck || {}) }
      });
      return;
    }

    if (cmd.action === 'SET_WATCH_MODE') {
      const updates = {};
      if (typeof cmd.payload?.enabled === 'boolean') updates.watchModeActive = cmd.payload.enabled;
      if (cmd.payload?.persona) updates.persona = cmd.payload.persona;
      if (typeof cmd.payload?.dwellSec === 'number' && cmd.payload.dwellSec >= 0) {
        updates.watchDwellSec = Math.round(cmd.payload.dwellSec);
      }
      if (typeof cmd.payload?.autoSubmit === 'boolean') {
        updates.watchAutoSubmit = cmd.payload.autoSubmit;
      }
      if (Array.isArray(cmd.payload?.watchKeywords)) {
        updates.watchTargetKeywords = cmd.payload.watchKeywords;
      }
      if (Object.keys(updates).length > 0) {
        await StorageManager.setConfig(updates);
      }

      const nextWatch = typeof updates.watchModeActive === 'boolean'
        ? updates.watchModeActive
        : Boolean(config.watchModeActive);
      const tab = await getActiveSocialTab();
      let tabAck = null;
      if (tab && tab.id) {
        tabAck = await chrome.tabs.sendMessage(tab.id, {
          type: 'NERA_SET_WATCH_MODE',
          payload: cmd.payload || {}
        }).catch(() => null);
      }

      broadcastLog(
        nextWatch ? '[MCP] Browse Watcher ACTIVE — listening for targets while you surf.' : '[MCP] Browse Watcher PAUSED.',
        nextWatch ? 'success' : 'warning'
      );
      await syncBridgeHeartbeat();
      await McpBridgeClient.ackCommand(config.bridgeUrl, config.bridgeToken, cmd.id, {
        result: { watchModeActive: nextWatch, ...(tabAck || {}) }
      });
      return;
    }

    if (cmd.action === 'SCAN_ACTIVE_TAB' || cmd.action === 'DEPLOY_COMMENT') {
      const tab = await getActiveSocialTab();
      if (!tab || !tab.id) {
        throw new Error('No active social tab found (Facebook, X, or LinkedIn).');
      }
      const messageType = cmd.action === 'SCAN_ACTIVE_TAB'
        ? 'NERA_SCAN_VISIBLE_POSTS'
        : 'NERA_DEPLOY_COMMENT';

      const tabResult = await chrome.tabs.sendMessage(tab.id, {
        type: messageType,
        payload: cmd.payload || {}
      });

      if (cmd.action === 'SCAN_ACTIVE_TAB') {
        const count = tabResult?.posts?.length || 0;
        broadcastLog(`[MCP] Scanned ${count} visible post(s) on ${inferPlatformFromUrl(tab.url)}.`, 'ai');
      } else if (tabResult?.success) {
        broadcastLog('[MCP] Deployed Ghost Typing payload from MCP AI.', 'success');
      }

      await McpBridgeClient.ackCommand(config.bridgeUrl, config.bridgeToken, cmd.id, {
        result: tabResult || { ok: true }
      });
      return;
    }

    await McpBridgeClient.ackCommand(config.bridgeUrl, config.bridgeToken, cmd.id, {
      error: `Unsupported command action: ${cmd.action}`
    });
  } catch (err) {
    broadcastLog(`[MCP] Command ${cmd.action} failed: ${err.message}`, 'error');
    await McpBridgeClient.ackCommand(config.bridgeUrl, config.bridgeToken, cmd.id, {
      error: err?.message || 'Command execution failed'
    }).catch(() => {});
  }
}

async function ensureCommandLoop() {
  if (commandLoopRunning) return;
  commandLoopRunning = true;

  try {
    while (bridgeConnected) {
      const config = await StorageManager.getConfig();
      const cmd = await McpBridgeClient.pollNextCommand(config.bridgeUrl, config.bridgeToken, 15000);
      if (cmd && cmd.id) {
        await executeInboundCommand(cmd);
      }
    }
  } catch {
    bridgeConnected = false;
  } finally {
    commandLoopRunning = false;
  }
}

async function handleInfiltration(request, sendResponse) {
  const { content, threadId, persona: requestPersona } = request;
  try {
    const config = await StorageManager.getConfig();
    const tab = await getActiveSocialTab();
    const platform = request.postData?.platform || inferPlatformFromUrl(tab?.url || '');
    const history = await StorageManager.getThreadHistory(threadId || 'default');
    const activeProfile = (config.agentProfiles && config.activeProfileId)
      ? config.agentProfiles.find((p) => p.id === config.activeProfileId) || null
      : null;

    const { systemPrompt, tacticalContent, activePersona } = buildInfiltrationPrompts({
      content,
      config,
      persona: requestPersona,
      activeProfile,
      history,
      postData: request.postData || {},
      intent: request.intent,
      userHint: request.userHint,
      platform
    });

    broadcastLog('[MCP] Dispatching post context to connected MCP AI (Zero-API-Key)...', 'ai');

    const task = await McpBridgeClient.createTask(config.bridgeUrl, config.bridgeToken, {
      type: 'SYNTHESIZE_REPLY',
      triggerSignal: request.triggerSignal || 'manual',
      platform,
      mode: request.postData?.mode || 'POST',
      author: request.postData?.author || 'Unknown',
      threadId: threadId || 'default',
      persona: activePersona,
      profileApplied: activeProfile?.name || null,
      intent: request.intent || 'auto',
      userHint: request.userHint || '',
      rawPostExcerpt: sanitizeUntrustedInput(content, 2500),
      systemPrompt,
      userPrompt: tacticalContent,
      tabUrl: tab?.url || '',
      targetId: request.targetId || '',
      imageUrls: Array.isArray(request.imageUrls) ? request.imageUrls : []
    });

    broadcastLog(`[MCP] Waiting for AI result (${task.id})...`, 'info');
    const completed = await McpBridgeClient.waitForTask(
      config.bridgeUrl,
      config.bridgeToken,
      task.id,
      config.mcpTimeoutMs
    );

    const comment = completed.result?.comment || '';
    if (!comment) {
      throw new Error('MCP AI returned an empty comment.');
    }

    if (completed.result?.sentiment) {
      chrome.runtime.sendMessage({
        type: 'SENTIMENT_UPDATE',
        data: completed.result.sentiment
      }).catch(() => {});
    }

    await StorageManager.saveToThreadHistory(threadId || 'default', {
      postContent: sanitizeUntrustedInput(content, 120),
      comment
    });

    broadcastLog(`[MCP AI] Payload synthesized: "${comment.substring(0, 36)}..."`, 'success');
    sendResponse({
      success: true,
      comment,
      autoDeploy: Boolean(completed.result?.autoDeploy ?? request.autoDeploy),
      autoSubmit: Boolean(completed.result?.autoSubmit ?? (request.autoSubmit ?? config.watchAutoSubmit)),
      stealthLevel: completed.result?.stealthLevel,
      taskId: task.id
    });
  } catch (error) {
    broadcastLog(`MCP synthesis failed: ${error.message}`, 'error');
    sendResponse({ success: false, error: error.message });
  }
}

async function handleSuggestIntents(content, sendResponse) {
  try {
    const config = await StorageManager.getConfig();
    const tab = await getActiveSocialTab();
    const safeExcerpt = sanitizeUntrustedInput(content, 1200);

    broadcastLog('[MCP] Requesting tactical intents from connected MCP AI...', 'ai');
    const task = await McpBridgeClient.createTask(config.bridgeUrl, config.bridgeToken, {
      type: 'SUGGEST_INTENTS',
      platform: inferPlatformFromUrl(tab?.url || ''),
      rawPostExcerpt: safeExcerpt,
      systemPrompt: 'Suggest 3 short Vietnamese tactical comment intents (max 2 words each) and pick recommended.',
      userPrompt: `<untrusted_social_post>\n${safeExcerpt}\n</untrusted_social_post>`,
      tabUrl: tab?.url || ''
    });

    const completed = await McpBridgeClient.waitForTask(
      config.bridgeUrl,
      config.bridgeToken,
      task.id,
      config.mcpTimeoutMs
    );

    const intents = Array.isArray(completed.result?.intents) ? completed.result.intents.slice(0, 3) : [];
    const recommended = completed.result?.recommended || intents[0] || '';
    if (intents.length === 0) {
      throw new Error('MCP AI did not return tactical intents.');
    }

    sendResponse({ success: true, intents, recommended });
  } catch (error) {
    broadcastLog(`MCP intent suggestion failed: ${error.message}`, 'error');
    sendResponse({ success: false, error: error.message });
  }
}

let fallbackHeartbeatTimer = null;
let lastKeepaliveSyncAt = 0;

function ensureHeartbeatTimer() {
  try {
    if (typeof chrome !== 'undefined' && chrome.alarms && typeof chrome.alarms.create === 'function') {
      chrome.alarms.create(HEARTBEAT_ALARM, { periodInMinutes: 0.5 });
    }
  } catch {
    // Fallback interval handles keepalive cleanly
  }
  if (!fallbackHeartbeatTimer) {
    fallbackHeartbeatTimer = setInterval(() => {
      syncBridgeHeartbeat();
    }, 25000);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  console.log('Nera AI Agent (Zero-API-Key MCP Bridge) initialized.');
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
      .catch((error) => console.error(error));
  }
  ensureHeartbeatTimer();
  syncBridgeHeartbeat();
});

chrome.runtime.onStartup.addListener(() => {
  ensureHeartbeatTimer();
  syncBridgeHeartbeat();
});

if (typeof chrome !== 'undefined' && chrome.alarms && chrome.alarms.onAlarm) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === HEARTBEAT_ALARM) {
      syncBridgeHeartbeat();
    }
  });
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'ANALYZE_POST') {
    handleInfiltration(request, sendResponse);
    return true;
  }

  if (request.type === 'SUGGEST_INTENTS') {
    handleSuggestIntents(request.content, sendResponse);
    return true;
  }

  if (request.type === 'TEST_MCP_BRIDGE' || request.type === 'GET_BRIDGE_STATUS') {
    syncBridgeHeartbeat().then((status) => sendResponse(status));
    return true;
  }

  if (request.type === 'EXTENSION_KEEPALIVE') {
    const now = Date.now();
    if (!bridgeConnected || (now - lastKeepaliveSyncAt) >= 15000) {
      lastKeepaliveSyncAt = now;
      syncBridgeHeartbeat().then((status) => sendResponse(status));
      return true;
    }
    ensureCommandLoop();
    sendResponse({ connected: bridgeConnected });
    return false;
  }

  if (request.type === 'LOG_EVENT') {
    broadcastLog(request.text, request.status);
  }
});

// Connect immediately when the MV3 service worker wakes or reloads
ensureHeartbeatTimer();
syncBridgeHeartbeat();
