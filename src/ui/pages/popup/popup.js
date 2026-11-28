/**
 * Nera Popup Logic - Zero-API-Key MCP Bridge Configuration Manager
 */

document.addEventListener('DOMContentLoaded', async () => {
  const bridgeUrlInput = document.getElementById('bridgeUrl');
  const bridgeTokenInput = document.getElementById('bridgeToken');
  const bridgeStatusText = document.getElementById('bridgeStatusText');
  const personaSelect = document.getElementById('persona');
  const customGroup = document.getElementById('customGroup');
  const customPromptInput = document.getElementById('customPrompt');
  const saveBtn = document.getElementById('saveBtn');

  function toggleCustomGroup(value) {
    customGroup.style.display = value === 'Custom' ? 'block' : 'none';
  }

  function renderBridgeStatus(status) {
    if (!bridgeStatusText) return;
    if (status?.connected) {
      bridgeStatusText.innerText = `MCP STATUS: LINKED (${status.bridgeUrl})`;
      bridgeStatusText.style.color = '#34d399';
    } else {
      bridgeStatusText.innerText = `MCP STATUS: OFFLINE (${status?.error || 'Start nera-mcp'})`;
      bridgeStatusText.style.color = '#f87171';
    }
  }

  async function refreshStatus() {
    try {
      const status = await chrome.runtime.sendMessage({ type: 'TEST_MCP_BRIDGE' });
      renderBridgeStatus(status);
    } catch (err) {
      renderBridgeStatus({ connected: false, error: err?.message });
    }
  }

  const config = await chrome.storage.local.get(['bridgeUrl', 'bridgeToken', 'persona', 'customPrompt']);
  bridgeUrlInput.value = config.bridgeUrl || 'http://127.0.0.1:3939';
  if (config.bridgeToken) bridgeTokenInput.value = config.bridgeToken;
  if (config.persona) {
    personaSelect.value = config.persona;
    toggleCustomGroup(config.persona);
  }
  if (config.customPrompt) customPromptInput.value = config.customPrompt;

  personaSelect.addEventListener('change', () => {
    toggleCustomGroup(personaSelect.value);
  });

  saveBtn.addEventListener('click', async () => {
    const bridgeUrl = bridgeUrlInput.value.trim().replace(/\/+$/, '') || 'http://127.0.0.1:3939';
    const bridgeToken = bridgeTokenInput.value.trim();
    const persona = personaSelect.value;
    const customPrompt = customPromptInput.value.trim();

    await chrome.storage.local.set({
      bridgeUrl,
      bridgeToken,
      persona,
      customPrompt
    });

    await refreshStatus();

    saveBtn.innerText = 'SYNCED WITH MCP';
    saveBtn.style.background = '#4CAF50';

    setTimeout(() => {
      saveBtn.innerText = 'Save & Connect MCP';
      saveBtn.style.background = '#00ff41';
    }, 2000);
  });

  await refreshStatus();
});
