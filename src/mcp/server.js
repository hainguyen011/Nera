#!/usr/bin/env node
import * as readline from 'node:readline';
import { McpBrowserBridge } from '../bridge/McpBrowserBridge.js';
import { createNeraToolExecutor, handleJsonRpcMessage } from './NeraMcpServer.js';

let bridge = null;
let executorOptions = {};

if (process.env.NERA_DISABLE_BRIDGE !== '1') {
  bridge = new McpBrowserBridge();
  const bridgeStatus = await bridge.start();
  if (bridgeStatus.started) {
    executorOptions = { bridge };
    console.error(`[nera-mcp] Browser Bridge active at ${bridgeStatus.bridgeUrl} (Zero-API-Key mode)`);
  } else if (bridgeStatus.reason === 'EADDRINUSE') {
    executorOptions = { remoteBridgeUrl: bridgeStatus.bridgeUrl };
    bridge = null;
    console.error(`[nera-mcp] Attached to active Browser Bridge at ${bridgeStatus.bridgeUrl}`);
  }
}

const executor = createNeraToolExecutor(executorOptions);

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity
});

rl.on('line', async (rawLine) => {
  const trimmed = rawLine.trim();
  if (!trimmed) return;

  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' }
      }) + '\n'
    );
    return;
  }

  const response = await handleJsonRpcMessage(msg, executor);
  if (response !== null) {
    process.stdout.write(JSON.stringify(response) + '\n');
  }
});

async function shutdown() {
  if (bridge) await bridge.stop();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
