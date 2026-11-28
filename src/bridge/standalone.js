#!/usr/bin/env node
import { McpBrowserBridge } from './McpBrowserBridge.js';

const bridge = new McpBrowserBridge();
const res = await bridge.start();

if (!res.started) {
  console.error(`[NERA BRIDGE] Port already in use (${res.bridgeUrl}). Exiting.`);
  process.exit(1);
}

console.log(`[NERA BRIDGE] Listening on ${res.bridgeUrl} (Zero-API-Key MCP Mode)`);

process.on('SIGINT', async () => {
  await bridge.stop();
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await bridge.stop();
  process.exit(0);
});
