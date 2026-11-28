<img width="1774" height="887" alt="ChatGPT Image May 9, 2026, 01_56_44 PM" src="https://github.com/user-attachments/assets/b7580cab-e6eb-4f59-92a5-0ffda104e2ee" />


# Nera - AI Infiltration Agent

> [!CAUTION]
> **ETHICAL USE & LEGAL WARNING**: Nera is a high-performance tactical tool. Its capabilities for human-simulation and rapid payload deployment can be dangerous if used maliciously. By using this software, you agree to the [Ethical Use Addendum](LICENSE) and the [Operational Ethics Framework](ETHICS.md). The developer assumes **zero liability** for your actions.

> **"Every system has a flaw. Every conversation is a target. Nera is the ghost in the machine."**

Nera is a high-performance Chrome Extension designed for tactical social media infiltration. It doesn't just comment; it analyzes, synthesizes, and deploys high-fidelity AI payloads directly into the heart of the DOM.

## Core Capabilities

- **Neural Infiltration**: Seamlessly injects a **Ghost Bar UI** into Facebook, X (Twitter), and LinkedIn without triggering defensive heuristics.
- **Multi-Model Synapse**: Integrated with Groq, Gemini, and OpenAI for rapid-fire payload synthesis.
- **Bento Tactical Dashboard**: A premium, high-density dashboard inspired by modern mobile UI for centralized agent control.
- **Agent Forge**: Create and deploy custom AI personas with specific mission directives, slang levels, and target audiences.
- **Paranoid Stealth Engine**: Features 'Ghost Typing' with randomized delays, human-like errors, and tactical pauses.
- **Deep Context Extraction**: Analyzes post metadata, text, and even image/video content to ensure maximum resonance.

## Tactical Stack

- **Frontend**: Vanilla JS (ES6 Modules), Shadow DOM isolation.
- **Styling**: Premium "Blue Electron" aesthetics, high-fidelity CSS transitions.
- **Backend**: Chrome Extension V3 Architecture.
- **Intelligence**: Groq (Llama 3), Google Gemini 2.0, OpenAI GPT-4o.

## Project Structure

```text
NERA/
├── .aevum/             # Aevum Project Intelligence & Plans
├── assets/             # Tactical assets & branding
├── src/
│   ├── background/     # Persistent shadow services
│   ├── content/        # Infiltration entry points
│   │   └── modules/    # Modular tactical components (Infiltrator, DataMiner, etc.)
│   ├── core/           # AI Hub & Neural logic
│   └── ui/             # SidePanel & Dashboard systems
└── manifest.json       # Agent permissions & mapping
```

## Installation Guide

1. **Source Preparation**: Clone or download the Nera project directory to your workspace.
2. **Enable Developer Mode**:
   - Open Chrome and navigate to `chrome://extensions/`.
   - Toggle **Developer mode** in the top right corner.
3. **Load the Agent**:
   - Click the **Load unpacked** button.
   - Select the root directory of the Nera project (containing `manifest.json`).
4. **Pin Nera**: Click the extensions puzzle icon on your toolbar and pin **Nera - AI Infiltration Agent** for rapid access.

## Operational Manual (Usage)

### 1. Initial Configuration
- Open the Nera **Side Panel** or **Popup** by clicking the extension icon.
- Navigate to the **Settings** section to configure API Keys and global providers.
- Use the **Forge** tab to create specialized agents for different infiltration missions.

### 2. Targeting & Infiltration
- Navigate to Facebook, X (Twitter), or LinkedIn.
- Hover over any post or comment thread.
- A **Ghost Bar** (a subtle, translucent control interface) will materialize.
- Click the Nera icon to expand the **Tactical Console**.

### 3. Payload Deployment
- **Synthesize**: Click this to trigger the AI engine. It will analyze the target's context and generate a high-resonance comment.
- **Edit**: Refine the payload directly in the console's editor if tactical adjustments are needed.
- **Launch**: Click Launch to initiate the **Ghost Typing** protocol. Nera will automatically "type" the payload into the platform's input field, mimicking human behavior.

### 4. Stealth Protocols
Adjust your infiltration signature via the Stealth settings:
- **Fast**: High-speed injection, bypassing human-simulated delays.
- **Human**: Standard interaction speed with realistic keystroke delays.
- **Paranoid**: Maximum stealth. Includes randomized typos, auto-corrections, and strategic pauses. (Highly recommended for high-security environments to evade AI detection).

## Deployment Summary

1. Clone this repository into your tactical workspace.
2. Start the Nera MCP Server via your MCP Host (`mcp_config.json`) or standalone (`npm run bridge`).
3. Load as an unpacked extension in Chrome Developer Mode (`2.0.0`).
4. Verify `MCP LINKED` in Nera Side Panel (no API keys required) and initiate infiltration.

## MCP Server Tool & Zero-API-Key Browser Bridge (v2.0)

Nera runs as a zero-dependency Node.js ES module **Model Context Protocol (MCP)** server (`src/mcp/server.js`) paired with a built-in **Loopback Browser Bridge** (`http://127.0.0.1:3939`, also runnable standalone via `npm run bridge`). The Chrome Extension connects directly to this MCP Bridge **without storing or requiring any LLM API keys** — all AI reasoning and payload synthesis happen directly through the AI client connected to your MCP server.

### Exposed MCP Tools (9 Tools)

- **Browser <-> MCP AI Bridge Tools**:
  - `nera_browser_status`: Inspect live Chrome Extension connection, active social tab (`facebook` / `x` / `linkedin`), pending tasks, and active profile.
  - `nera_browser_get_pending_tasks`: Pull pending requests (`SYNTHESIZE_REPLY`, `SUGGEST_INTENTS`) sent from the Chrome Extension with `<untrusted_social_post>` fencing (supports `waitMs` long-polling).
  - `nera_browser_submit_result`: Submit the MCP AI's Vietnamese comment, 3 tactical intents, Neural Sentiment Radar metrics, and optional `autoDeploy` back to the waiting Chrome Extension.
  - `nera_browser_dispatch_command`: Proactively instruct the connected Chrome Extension (`SCAN_ACTIVE_TAB`, `DEPLOY_COMMENT`, `SYNC_PROFILE`, `PING`).
- **Persona, Forge & Ghost Protocol Tools**:
  - `nera_synthesize_payload`: Builds prompt blueprints / replies using Nera personas or Agent Forge profiles (zero-API-key MCP AI blueprint by default).
  - `nera_suggest_intents`: Heuristic / tactical intent extractor.
  - `nera_forge_profile`: Full CRUD (`list`, `get`, `upsert`, `delete`) for Agent Forge mission profiles persisted in the local vault (`NERA_VAULT_DIR` or `~/.nera`).
  - `nera_analyze_context`: Extracts platform/post signals and thread history context.
  - `nera_ghost_typing_plan`: Generates keystroke-level Ghost Typing timing plans (`fast`, `standard`, `human`, `paranoid`) and optionally dispatches directly to the Extension.

### Quick Start & `mcp_config.json` (Zero API Keys Required)

```bash
npm test
npm run mcp     # Starts stdio MCP Server + auto-starts Loopback Bridge at 127.0.0.1:3939
npm run bridge  # Optional standalone Browser Bridge daemon
```

```json
{
  "mcpServers": {
    "nera": {
      "command": "node",
      "args": ["d:/I2FLabs Vietnam/Nera/src/mcp/server.js"],
      "env": {
        "NERA_BRIDGE_PORT": "3939",
        "NERA_VAULT_DIR": "d:/I2FLabs Vietnam/Nera/.nera_vault"
      }
    }
  }
}
```

## Ethical Disclaimer

Nera is designed for high-efficiency engagement, but it must be used responsibly. The "Paranoid" stealth mode is a defensive tool, not a weapon for harassment.

- **Liability**: You are solely responsible for any content generated.
- **Non-Commercial**: Use for personal financial gain or commercial profit is strictly prohibited.
- **Authorship**: hainguyen011 is the sole creator; attribution must be maintained.
- **Rules**: Respect the Terms of Service of the platforms you inhabit.
- **Framework**: Read the [ETHICS.md](ETHICS.md) for detailed guidelines.

---

**Developed by [hainguyen011](https://github.com/hainguyen011) | Repository: [Nera](https://github.com/hainguyen011/Nera)**
**Managed by Hawl (VOD-HAC-9X0F2E)**
