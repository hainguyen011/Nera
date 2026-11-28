/**
 * SidePanelManager - UI Logic Orchestrator
 */
import { StorageManager } from '../core/StorageManager.js';
import { NeraSelect } from './components/NeraSelect.js';

export const SidePanelManager = {
  elements: {},
  customSelects: [],

  init() {
    this.elements = {
      bridgeUrlInput: document.getElementById('bridgeUrl'),
      bridgeTokenInput: document.getElementById('bridgeToken'),
      mcpTimeoutSecInput: document.getElementById('mcpTimeoutSec'),
      autopilotMaxCommentsInput: document.getElementById('autopilotMaxComments'),
      autopilotBlockedTermsInput: document.getElementById('autopilotBlockedTerms'),
      watchDwellSecInput: document.getElementById('watchDwellSec'),
      watchTargetKeywordsInput: document.getElementById('watchTargetKeywords'),
      watchAutoSubmitSelect: document.getElementById('watchAutoSubmit'),
      toggleWatchModeBtn: document.getElementById('toggleWatchMode'),
      watchModeText: document.getElementById('watchModeText'),
      testMcpBtn: document.getElementById('testMcpBtn'),
      mcpStatusDot: document.getElementById('mcpStatusDot'),
      mcpStatusText: document.getElementById('mcpStatusText'),
      mcpStatusBanner: document.getElementById('mcpStatusBanner'),
      stealthLevelSelect: document.getElementById('stealthLevel'),
      personaSelect: document.getElementById('persona'),
      customGroup: document.getElementById('customGroup'),
      customPromptInput: document.getElementById('customPrompt'),
      toneSelect: document.getElementById('tone'),
      saveBtn: document.getElementById('saveConfig'),
      logContainer: document.getElementById('logContainer'),
      tabBtns: document.querySelectorAll('.tab-btn'),
      tabPanes: document.querySelectorAll('.tab-pane'),
      toggleAutopilotBtn: document.getElementById('toggleAutopilot'),
      autopilotIcon: document.getElementById('autopilotIcon'),
      autopilotText: document.getElementById('autopilotText'),
      
      // Forge Elements
      agentNameInput: document.getElementById('agentName'),
      missionDirectiveInput: document.getElementById('missionDirective'),
      targetAudienceSelect: document.getElementById('targetAudience'),
      slangLevelSelect: document.getElementById('slangLevel'),
      formalitySelect: document.getElementById('formality'),
      lengthLimitSelect: document.getElementById('lengthLimit'),
      saveProfileBtn: document.getElementById('saveProfileBtn'),
      profileList: document.getElementById('profileList')
    };


    // Initialize custom select components for all dropdowns
    this.customSelects = NeraSelect.createAll('select');

    this.initTabs();
    this.loadConfig();
    this.attachListeners();
    this.initMessageListener();
    this.initStorageListener();
    this.testBridgeConnection(true);
  },


  initTabs() {
    this.elements.tabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        
        // Update Buttons
        this.elements.tabBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        // Update Panes
        this.elements.tabPanes.forEach(pane => {
          pane.classList.remove('active');
          if (pane.id === target) pane.classList.add('active');
        });
      });
    });
  },

  async loadConfig() {
    const config = await StorageManager.getConfig();

    if (this.elements.bridgeUrlInput) this.elements.bridgeUrlInput.value = config.bridgeUrl || 'http://127.0.0.1:3939';
    if (this.elements.bridgeTokenInput && config.bridgeToken) this.elements.bridgeTokenInput.value = config.bridgeToken;
    if (this.elements.mcpTimeoutSecInput) {
      this.elements.mcpTimeoutSecInput.value = Math.round((config.mcpTimeoutMs || 90000) / 1000);
    }
    if (this.elements.autopilotMaxCommentsInput) {
      this.elements.autopilotMaxCommentsInput.value = config.autopilotMaxComments || 15;
    }
    if (this.elements.autopilotBlockedTermsInput) {
      this.elements.autopilotBlockedTermsInput.value = Array.isArray(config.autopilotBlockedTerms)
        ? config.autopilotBlockedTerms.join(', ')
        : '';
    }
    if (this.elements.watchDwellSecInput) {
      this.elements.watchDwellSecInput.value = config.watchDwellSec !== undefined ? config.watchDwellSec : 4;
    }
    if (this.elements.watchTargetKeywordsInput) {
      this.elements.watchTargetKeywordsInput.value = Array.isArray(config.watchTargetKeywords)
        ? config.watchTargetKeywords.join(', ')
        : '';
    }
    if (this.elements.watchAutoSubmitSelect) {
      this.elements.watchAutoSubmitSelect.value = config.watchAutoSubmit ? 'true' : 'false';
    }
    if (this.elements.watchDwellSecInput) {
      this.elements.watchDwellSecInput.value = config.watchDwellSec !== undefined ? config.watchDwellSec : 4;
    }
    if (this.elements.watchTargetKeywordsInput) {
      this.elements.watchTargetKeywordsInput.value = Array.isArray(config.watchTargetKeywords)
        ? config.watchTargetKeywords.join(', ')
        : '';
    }
    if (this.elements.watchAutoSubmitSelect) {
      this.elements.watchAutoSubmitSelect.value = config.watchAutoSubmit ? 'true' : 'false';
    }
    if (this.elements.watchDwellSecInput) {
      this.elements.watchDwellSecInput.value = config.watchDwellSec !== undefined ? config.watchDwellSec : 4;
    }
    if (this.elements.watchTargetKeywordsInput) {
      this.elements.watchTargetKeywordsInput.value = Array.isArray(config.watchTargetKeywords)
        ? config.watchTargetKeywords.join(', ')
        : '';
    }
    if (this.elements.watchAutoSubmitSelect) {
      this.elements.watchAutoSubmitSelect.value = config.watchAutoSubmit ? 'true' : 'false';
    }
    if (this.elements.watchDwellSecInput) {
      this.elements.watchDwellSecInput.value = config.watchDwellSec !== undefined ? config.watchDwellSec : 4;
    }
    if (this.elements.watchTargetKeywordsInput) {
      this.elements.watchTargetKeywordsInput.value = Array.isArray(config.watchTargetKeywords)
        ? config.watchTargetKeywords.join(', ')
        : '';
    }
    if (this.elements.watchAutoSubmitSelect) {
      this.elements.watchAutoSubmitSelect.value = config.watchAutoSubmit ? 'true' : 'false';
    }
    if (this.elements.watchDwellSecInput) {
      this.elements.watchDwellSecInput.value = config.watchDwellSec !== undefined ? config.watchDwellSec : 4;
    }
    if (this.elements.watchTargetKeywordsInput) {
      this.elements.watchTargetKeywordsInput.value = Array.isArray(config.watchTargetKeywords)
        ? config.watchTargetKeywords.join(', ')
        : '';
    }
    if (this.elements.watchAutoSubmitSelect) {
      this.elements.watchAutoSubmitSelect.value = config.watchAutoSubmit ? 'true' : 'false';
    }
    if (config.stealthLevel && this.elements.stealthLevelSelect) {
      this.elements.stealthLevelSelect.value = config.stealthLevel;
    }
    if (config.persona && this.elements.personaSelect) {
      this.elements.personaSelect.value = config.persona;
      this.toggleCustomGroup(config.persona);
    }
    if (config.customPrompt && this.elements.customPromptInput) {
      this.elements.customPromptInput.value = config.customPrompt;
    }
    if (config.tone && this.elements.toneSelect) {
      this.elements.toneSelect.value = config.tone;
    }

    this.updateAutopilotUI(!!config.autopilotActive);
    this.updateWatchModeUI(!!config.watchModeActive);
    this.updateWatchModeUI(!!config.watchModeActive);
    this.updateWatchModeUI(!!config.watchModeActive);
    this.updateWatchModeUI(!!config.watchModeActive);
    this.updateWatchModeUI(!!config.watchModeActive);

    this.customSelects.forEach(cs => {
      cs.updateTriggerText();
      cs.updateOptionsList();
    });

    this.renderProfiles(config.agentProfiles || [], config.activeProfileId);
  },

  attachListeners() {
    this.elements.personaSelect?.addEventListener('change', () => {
      this.toggleCustomGroup(this.elements.personaSelect.value);
    });

    this.elements.testMcpBtn?.addEventListener('click', () => {
      this.testBridgeConnection(false);
    });

    if (this.elements.saveBtn) {
      this.elements.saveBtn.addEventListener('click', () => this.saveConfig());
    }

    if (this.elements.toggleAutopilotBtn) {
      this.elements.toggleAutopilotBtn.addEventListener('click', async () => {
        const config = await StorageManager.get(['autopilotActive']);
        const nextState = !config.autopilotActive;
        await StorageManager.set({ autopilotActive: nextState });
        this.updateAutopilotUI(nextState);
        this.addLog(nextState ? "Autopilot Mode ENGAGED. Scanning feed..." : "Autopilot Mode DISENGAGED.", nextState ? "success" : "warning");
      });
    }

    if (this.elements.toggleWatchModeBtn) {
      this.elements.toggleWatchModeBtn.addEventListener('click', async () => {
        const config = await StorageManager.get(['watchModeActive']);
        const nextState = !config.watchModeActive;
        await StorageManager.set({ watchModeActive: nextState });
        this.updateWatchModeUI(nextState);
        this.addLog(
          nextState ? "Browse Watcher ACTIVE. Listening for targets (or Alt+N)." : "Browse Watcher PAUSED.",
          nextState ? "ai" : "warning"
        );
      });
    }

    if (this.elements.toggleWatchModeBtn) {
      this.elements.toggleWatchModeBtn.addEventListener('click', async () => {
        const config = await StorageManager.get(['watchModeActive']);
        const nextState = !config.watchModeActive;
        await StorageManager.set({ watchModeActive: nextState });
        this.updateWatchModeUI(nextState);
        this.addLog(
          nextState ? "Browse Watcher ACTIVE. Listening for targets (or Alt+N)." : "Browse Watcher PAUSED.",
          nextState ? "ai" : "warning"
        );
      });
    }

    if (this.elements.toggleWatchModeBtn) {
      this.elements.toggleWatchModeBtn.addEventListener('click', async () => {
        const config = await StorageManager.get(['watchModeActive']);
        const nextState = !config.watchModeActive;
        await StorageManager.set({ watchModeActive: nextState });
        this.updateWatchModeUI(nextState);
        this.addLog(
          nextState ? "Browse Watcher ACTIVE. Listening for targets (or Alt+N)." : "Browse Watcher PAUSED.",
          nextState ? "ai" : "warning"
        );
      });
    }

    if (this.elements.saveProfileBtn) {
      this.elements.saveProfileBtn.addEventListener('click', () => this.saveProfile());
    }
  },

  updateBridgeStatusUI(status) {
    const connected = Boolean(status?.connected);
    if (this.elements.mcpStatusDot) {
      this.elements.mcpStatusDot.style.background = connected ? '#10b981' : '#ef4444';
      this.elements.mcpStatusDot.style.boxShadow = connected ? '0 0 8px #10b981' : '0 0 8px #ef4444';
    }
    if (this.elements.mcpStatusText) {
      this.elements.mcpStatusText.innerText = connected ? 'MCP LINKED' : 'MCP OFFLINE';
      this.elements.mcpStatusText.style.color = connected ? '#34d399' : '#f87171';
    }
    if (this.elements.mcpStatusBanner) {
      this.elements.mcpStatusBanner.innerText = connected
        ? `MCP Connected (${status.bridgeUrl}) — Zero-API-Key`
        : `Offline (${status?.error || 'Start nera-mcp server'})`;
      this.elements.mcpStatusBanner.style.color = connected ? '#34d399' : '#fca5a5';
    }
  },

  async testBridgeConnection(silent = false) {
    try {
      const status = await chrome.runtime.sendMessage({ type: 'TEST_MCP_BRIDGE' });
      this.updateBridgeStatusUI(status);
      if (!silent) {
        if (status?.connected) {
          this.addLog(`MCP Bridge linked (${status.bridgeUrl}). Ready for MCP AI.`, 'success');
        } else {
          this.addLog(`MCP Bridge offline: ${status?.error || 'Check nera-mcp server'}`, 'error');
        }
      }
    } catch (err) {
      this.updateBridgeStatusUI({ connected: false, error: err?.message });
    }
  },

  initMessageListener() {
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type === "LOG_UPDATE") {
        this.addLog(message.text, message.status);
      }
      if (message.type === "SENTIMENT_UPDATE") {
        this.updateRadar(message.data);
      }
      if (message.type === "MCP_STATUS_UPDATE") {
        this.updateBridgeStatusUI(message.data);
      }
    });
  },
  initStorageListener() {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local') {
        if (changes.persona) {
          this.elements.personaSelect.value = changes.persona.newValue;
          this.toggleCustomGroup(changes.persona.newValue);
          
          // Sync custom selects
          this.customSelects.forEach(cs => {
            if (cs.nativeSelect.id === 'persona') {
              cs.updateTriggerText();
              cs.updateOptionsList();
            }
          });
        }
        if (changes.autopilotActive) {
          this.updateAutopilotUI(!!changes.autopilotActive.newValue);
        }
      }
    });
  },

  updateRadar(data) {
    const fields = ['pos', 'neg', 'sar', 'ser'];
    fields.forEach(field => {
      const val = Math.round((data[field] || 0) * 100);
      const bar = document.getElementById(`bar-${field}`);
      const stat = document.getElementById(`stat-${field}`);
      if (bar) bar.style.width = `${val}%`;
      if (stat) stat.innerText = `${val}%`;
    });
  },

  toggleCustomGroup(value) {
    if (this.elements.customGroup) {
      this.elements.customGroup.style.display = value === 'Custom' ? 'block' : 'none';
    }
  },

  updateAutopilotUI(isActive) {
    if (!this.elements.toggleAutopilotBtn) return;
    if (isActive) {
      this.elements.toggleAutopilotBtn.style.background = '#ef4444';
      this.elements.autopilotText.innerText = 'Stop Autopilot';
      this.elements.autopilotIcon.innerHTML = '<rect x="4" y="4" width="16" height="16" rx="2" ry="2"></rect>';
    } else {
      this.elements.toggleAutopilotBtn.style.background = '#2563eb';
      this.elements.autopilotText.innerText = 'Start Autopilot';
      this.elements.autopilotIcon.innerHTML = '<polygon points="5 3 19 12 5 21 5 3"></polygon>';
    }
  },

  async saveConfig() {
    if (!this.elements.saveBtn) {
      console.error("[NERA] Cannot save: Save button missing.");
      return;
    }

    const rawUrl = this.elements.bridgeUrlInput ? this.elements.bridgeUrlInput.value.trim() : 'http://127.0.0.1:3939';
    const timeoutSec = Math.max(10, Number(this.elements.mcpTimeoutSecInput?.value || 90));
    const maxComments = Math.max(1, Math.min(100, Number(this.elements.autopilotMaxCommentsInput?.value || 15)));
    const blockedTerms = (this.elements.autopilotBlockedTermsInput?.value || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const config = {
      bridgeUrl: rawUrl.replace(/\/+$/, '') || 'http://127.0.0.1:3939',
      bridgeToken: this.elements.bridgeTokenInput ? this.elements.bridgeTokenInput.value.trim() : '',
      mcpTimeoutMs: timeoutSec * 1000,
      autopilotMaxComments: maxComments,
      autopilotBlockedTerms: blockedTerms,
      stealthLevel: this.elements.stealthLevelSelect ? this.elements.stealthLevelSelect.value : 'standard',
      persona: this.elements.personaSelect ? this.elements.personaSelect.value : 'Hawl',
      tone: this.elements.toneSelect ? this.elements.toneSelect.value : 'neutral',
      customPrompt: this.elements.customPromptInput ? this.elements.customPromptInput.value.trim() : ''
    };

    await StorageManager.setConfig(config);
    await this.testBridgeConnection(false);

    this.elements.saveBtn.innerText = 'CONFIGURATION SYNCED';
    this.elements.saveBtn.style.background = '#ffffff';
    this.elements.saveBtn.style.color = '#000000';
    
    setTimeout(() => {
      this.elements.saveBtn.innerText = 'Save & Synchronize';
      this.elements.saveBtn.style.background = '#ededed';
    }, 2000);
  },

  addLog(text, status = 'info') {
    const logEntry = document.createElement('div');
    const time = new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    
    let color = '#ccc'; // Brighter default
    if (status === 'success') color = '#34d399'; // Brighter green
    if (status === 'error') color = '#f87171'; // Brighter red
    if (status === 'ai') color = '#60a5fa'; // Brighter blue
    if (status === 'info') color = '#94a3b8'; // Tactical slate

    logEntry.innerHTML = `<span style="color: rgba(255,255,255,0.2)">[${time}]</span> <span style="color: ${color}">${text}</span>`;
    this.elements.logContainer.appendChild(logEntry);
    this.elements.logContainer.scrollTop = this.elements.logContainer.scrollHeight;
  },

  async saveProfile() {
    if (!this.elements.agentNameInput) return;
    
    const name = this.elements.agentNameInput.value.trim();
    if (!name) {
        this.addLog("Agent name required for deployment.", "error");
        return;
    }

    const profile = {
        id: Date.now().toString(),
        name: name,
        mission: this.elements.missionDirectiveInput ? this.elements.missionDirectiveInput.value.trim() : '',
        target: this.elements.targetAudienceSelect ? this.elements.targetAudienceSelect.value : 'general',
        slang: this.elements.slangLevelSelect ? this.elements.slangLevelSelect.value : 'none',
        formality: this.elements.formalitySelect ? this.elements.formalitySelect.value : 'natural',
        length: this.elements.lengthLimitSelect ? this.elements.lengthLimitSelect.value : 'medium'
    };

    const config = await StorageManager.getConfig();
    const profiles = config.agentProfiles || [];
    
    // Check for existing profile with same name and update if found, otherwise add new
    const existingIndex = profiles.findIndex(p => p.name === name);
    if (existingIndex >= 0) {
        profiles[existingIndex] = profile;
    } else {
        profiles.push(profile);
    }

    await StorageManager.set({ agentProfiles: profiles, activeProfileId: profile.id });
    this.renderProfiles(profiles, profile.id);
    this.addLog(`Agent [${name}] forged and commissioned.`, "success");
    
    this.elements.saveProfileBtn.innerText = "FORGED";
    setTimeout(() => this.elements.saveProfileBtn.innerText = "SAVE", 2000);
  },

  renderProfiles(profiles, activeId) {
    if (!this.elements.profileList) return;
    this.elements.profileList.innerHTML = '';
    
    if (profiles.length === 0) {
        this.elements.profileList.innerHTML = '<div style="color: #444; font-size: 11px; font-style: italic;">No agents forged yet.</div>';
        return;
    }

    profiles.forEach(p => {
        const item = document.createElement('div');
        item.style.cssText = `
            background: ${p.id === activeId ? 'rgba(59, 130, 246, 0.1)' : 'rgba(255, 255, 255, 0.02)'};
            border: 1px solid ${p.id === activeId ? 'var(--primary)' : 'var(--border)'};
            border-radius: 8px;
            padding: 10px 12px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            cursor: pointer;
            transition: all 0.2s;
        `;

        item.innerHTML = `
            <div style="flex: 1;">
                <div style="font-size: 12px; font-weight: 600; color: ${p.id === activeId ? 'var(--primary)' : 'var(--text)'}">${p.name}</div>
                <div style="font-size: 9px; color: var(--text-muted);">${p.target} | ${p.formality}</div>
            </div>
            <button class="delete-profile" data-id="${p.id}" style="background: transparent; border: none; color: #f87171; cursor: pointer; padding: 4px;">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
        `;

        item.onclick = (e) => {
            if (e.target.closest('.delete-profile')) return;
            this.activateProfile(p);
        };

        const delBtn = item.querySelector('.delete-profile');
        delBtn.onclick = async (e) => {
            e.stopPropagation();
            await this.deleteProfile(p.id);
        };

        this.elements.profileList.appendChild(item);
    });
  },

  async activateProfile(profile) {
    this.elements.agentNameInput.value = profile.name;
    this.elements.missionDirectiveInput.value = profile.mission || '';
    this.elements.targetAudienceSelect.value = profile.target;
    this.elements.slangLevelSelect.value = profile.slang;
    this.elements.formalitySelect.value = profile.formality;
    this.elements.lengthLimitSelect.value = profile.length;

    // Update custom selects
    this.customSelects.forEach(cs => {
        if (['targetAudience', 'slangLevel', 'formality', 'lengthLimit'].includes(cs.nativeSelect.id)) {
            cs.refresh();
        }
    });

    await StorageManager.set({ activeProfileId: profile.id });
    const config = await StorageManager.getConfig();
    this.renderProfiles(config.agentProfiles || [], profile.id);
    this.addLog(`Agent [${profile.name}] active.`, "info");
  },

  async deleteProfile(id) {
    const config = await StorageManager.getConfig();
    const profiles = (config.agentProfiles || []).filter(p => p.id !== id);
    const activeId = config.activeProfileId === id ? null : config.activeProfileId;
    
    await StorageManager.set({ agentProfiles: profiles, activeProfileId: activeId });
    this.renderProfiles(profiles, activeId);
    this.addLog("Agent decommissioned.", "warning");
  }
};
