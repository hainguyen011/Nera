import { AIHub, redactApiSecrets } from '../core/AIHub.js';
import {
  analyzeSocialContext,
  buildGhostTypingPlan,
  buildInfiltrationPrompts,
  NERA_DEFAULT_PERSONAS,
  sanitizeUntrustedInput
} from '../core/PersonaEngine.js';
import { VaultStore } from '../core/VaultStore.js';
import { createBridgeAccessor } from '../bridge/McpBrowserBridge.js';

export const NERA_MCP_PROTOCOL_VERSION = '2024-11-05';

/**
 * Tool catalog exported over MCP `tools/list`.
 * Every array schema strictly declares `items` for Gemini/Antigravity compatibility.
 */
export const NERA_MCP_TOOLS = [
  {
    name: 'nera_synthesize_payload',
    description:
      'Tổng hợp nội dung bình luận/phản hồi xã hội theo persona của Nera (Hawl, Friendly, Sarcastic, Professional, Funny hoặc Agent Forge profile) qua Gemini/OpenAI/Groq hoặc chế độ dryRun.',
    inputSchema: {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'Nội dung bài viết hoặc bình luận mục tiêu' },
        platform: {
          type: 'string',
          enum: ['facebook', 'x', 'linkedin', 'threads', 'general'],
          description: 'Nền tảng mục tiêu'
        },
        mode: {
          type: 'string',
          enum: ['POST', 'COMMENT'],
          description: 'POST (bình luận bài chính) hoặc COMMENT (trả lời bình luận)'
        },
        author: { type: 'string', description: 'Tên tác giả bài viết/bình luận gốc' },
        persona: {
          type: 'string',
          enum: [...Object.keys(NERA_DEFAULT_PERSONAS), 'Custom'],
          description: 'Persona mặc định của Nera'
        },
        profileId: { type: 'string', description: 'ID hoặc tên Agent Forge profile tùy chỉnh đã lưu' },
        intent: { type: 'string', description: 'Ý đồ chiến thuật (vd: auto, đồng tình, phản biện nhẹ, hỏi sâu)' },
        userHint: { type: 'string', description: 'Chỉ đạo bổ sung từ người dùng' },
        tone: { type: 'string', description: 'Sắc thái giọng điệu (supportive, witty, professional, sarcastic)' },
        style: { type: 'string', description: 'Phong cách viết (casual, concise, formal)' },
        threadId: { type: 'string', description: 'ID luồng hội thoại để đọc/lưu trí nhớ ngữ cảnh' },
        provider: { type: 'string', enum: ['gemini', 'openai', 'groq'], description: 'AI provider thực thi' },
        model: { type: 'string', description: 'Model ID tùy chọn' },
        dryRun: { type: 'boolean', description: 'Chỉ dựng prompt & chiến thuật không gọi API ngoài (mặc định tự bật nếu thiếu API key)' }
      },
      required: ['content']
    }
  },
  {
    name: 'nera_suggest_intents',
    description:
      'Phân tích nhanh bài đăng và đề xuất 3 ý đồ tương tác ngắn gọn bằng tiếng Việt kèm chiến lược khuyến nghị.',
    inputSchema: {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'Nội dung bài đăng cần gợi ý hướng tiếp cận' },
        provider: { type: 'string', enum: ['gemini', 'openai', 'groq'] },
        model: { type: 'string' },
        dryRun: { type: 'boolean', description: 'Dùng bộ phân tích heuristic nội bộ không gọi LLM ngoài' }
      },
      required: ['content']
    }
  },
  {
    name: 'nera_forge_profile',
    description:
      'Quản trị Agent Forge Profiles (list / get / upsert / delete) để tạo persona thâm nhập chuyên biệt.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'get', 'upsert', 'delete'], description: 'Thao tác CRUD profile' },
        id: { type: 'string', description: 'ID hoặc tên profile khi get/delete/update' },
        name: { type: 'string', description: 'Tên hiển thị/callsign khi upsert' },
        mission: { type: 'string', description: 'Nhiệm vụ cốt lõi của persona' },
        target: { type: 'string', description: 'Đối tượng độc giả mục tiêu' },
        slang: { type: 'string', description: 'Mức độ dùng tiếng lóng (none, low, medium, high)' },
        formality: { type: 'string', description: 'Mức độ trang trọng (casual, balanced, formal)' },
        length: { type: 'string', description: 'Giới hạn độ dài câu trả lời' },
        forbiddenTerms: {
          type: 'array',
          items: { type: 'string' },
          description: 'Danh sách từ ngữ cấm sử dụng'
        }
      },
      required: ['action']
    }
  },
  {
    name: 'nera_analyze_context',
    description:
      'Trích xuất bối cảnh bài đăng/bình luận theo logic NeraDataMiner (loại bài, modality, tín hiệu, khuyến nghị tiếp cận) và xem lịch sử thread.',
    inputSchema: {
      type: 'object',
      properties: {
        rawText: { type: 'string', description: 'Văn bản thô trích từ bài viết/bình luận' },
        platform: { type: 'string', enum: ['facebook', 'x', 'linkedin', 'threads', 'general'] },
        mode: { type: 'string', enum: ['POST', 'COMMENT'] },
        author: { type: 'string' },
        threadId: { type: 'string', description: 'ID thread nếu muốn đính kèm lịch sử đã tương tác' },
        hasImage: { type: 'boolean' },
        hasVideo: { type: 'boolean' },
        hasExternalLink: { type: 'boolean' },
        isSponsored: { type: 'boolean' }
      },
      required: ['rawText']
    }
  },
  {
    name: 'nera_ghost_typing_plan',
    description:
      'Sinh kế hoạch gõ phím mô phỏng người thật theo GhostProtocol (Gaussian delay, dấu câu, typo recovery) và tùy chọn xếp hàng gửi sang Chrome Extension.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Chuỗi nội dung bình luận sẽ mô phỏng gõ' },
        stealthLevel: { type: 'string', enum: ['paranoid', 'standard', 'human', 'fast', 'turbo'], description: 'Cấp độ tàng hình tốc độ gõ' },
        seed: { type: 'number', description: 'Seed xác định để tái lập timing plan khi test' },
        includeSteps: { type: 'boolean', description: 'Có trả mảng từng bước gõ chi tiết hay chỉ tóm tắt' },
        queueForExtension: { type: 'boolean', description: 'Lưu vào hàng đợi & gửi lệnh gõ trực tiếp tới Chrome Extension' },
        targetId: { type: 'string', description: 'ID bài viết mục tiêu trên trang (tùy chọn từ SCAN_ACTIVE_TAB)' },
        threadId: { type: 'string', description: 'Thread mục tiêu nếu queueForExtension=true' }
      },
      required: ['text']
    }
  },
  {
    name: 'nera_browser_status',
    description:
      'Kiểm tra trạng thái kết nối thời gian thực giữa Chrome Extension Nera và MCP Browser Bridge (Zero-API-Key mode), tab mạng xã hội đang mở và số tác vụ đang chờ.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  },
  {
    name: 'nera_browser_get_pending_tasks',
    description:
      'Lấy danh sách tác vụ đang chờ từ Chrome Extension (SYNTHESIZE_REPLY, SUGGEST_INTENTS) kèm ngữ cảnh bọc trong <untrusted_social_post> để AI kết nối MCP trực tiếp xử lý (không cần API key).',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['pending', 'completed', 'failed', 'all'],
          description: 'Lọc trạng thái tác vụ (mặc định: pending)'
        },
        waitMs: {
          type: 'number',
          description: 'Thời gian chờ tối đa (ms, 0..25000) nếu hiện chưa có tác vụ mới từ trình duyệt'
        }
      },
      required: []
    }
  },
  {
    name: 'nera_browser_submit_result',
    description:
      'Trả kết quả do AI kết nối MCP tạo ra (bình luận tiếng Việt hoặc 3 tactical intents + sentiment radar) về thẳng Chrome Extension đang chờ.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'ID tác vụ lấy từ nera_browser_get_pending_tasks' },
        comment: { type: 'string', description: 'Nội dung bình luận AI soạn sẵn cho SYNTHESIZE_REPLY' },
        intents: {
          type: 'array',
          items: { type: 'string' },
          description: 'Danh sách tối đa 3 tactical intents ngắn bằng tiếng Việt (cho SUGGEST_INTENTS)'
        },
        recommended: { type: 'string', description: 'Intent được khuyến nghị tốt nhất trong danh sách intents' },
        sentiment: {
          type: 'object',
          properties: {
            pos: { type: 'number', description: 'Tỷ lệ tích cực (0..1)' },
            neg: { type: 'number', description: 'Tỷ lệ tiêu cực (0..1)' },
            sar: { type: 'number', description: 'Tỷ lệ châm biếm (0..1)' },
            ser: { type: 'number', description: 'Tỷ lệ nghiêm túc (0..1)' }
          },
          description: 'Chỉ số sentiment hiển thị trên Neural Sentiment Radar'
        },
        autoDeploy: { type: 'boolean', description: 'Tự động kích hoạt Ghost Typing gõ bình luận vào ô nhập trên trình duyệt' },
        autoSubmit: { type: 'boolean', description: 'Có bấm nút gửi sau khi gõ xong nếu autoDeploy=true (mặc định theo cấu hình extension)' },
        stealthLevel: {
          type: 'string',
          enum: ['fast', 'standard', 'human', 'paranoid'],
          description: 'Cấp độ tàng hình khi gõ tự động'
        },
        error: { type: 'string', description: 'Thông báo lỗi nếu AI không thể xử lý tác vụ' }
      },
      required: ['taskId']
    }
  },
  {
    name: 'nera_browser_dispatch_command',
    description:
      'Gửi lệnh chủ động từ AI kết nối MCP sang Chrome Extension đang mở (quét bài đăng trên tab, gõ bình luận trực tiếp bằng Ghost Protocol, hoặc đồng bộ persona).',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['SCAN_ACTIVE_TAB', 'DEPLOY_COMMENT', 'SET_AUTOPILOT', 'SET_WATCH_MODE', 'SYNC_PROFILE', 'PING'],
          description: 'Loại lệnh điều khiển Chrome Extension'
        },
        text: { type: 'string', description: 'Nội dung bình luận khi action=DEPLOY_COMMENT' },
        targetId: { type: 'string', description: 'ID bài viết mục tiêu trên trang (lấy từ SCAN_ACTIVE_TAB)' },
        autoSubmit: { type: 'boolean', description: 'Có nhấn gửi bình luận sau khi gõ xong hay chỉ điền vào ô' },
        stealthLevel: { type: 'string', enum: ['fast', 'standard', 'human', 'paranoid'] },
        persona: { type: 'string', description: 'Tên persona áp dụng khi action=SYNC_PROFILE, SET_AUTOPILOT hoặc SET_WATCH_MODE' },
        enabled: { type: 'boolean', description: 'Bật (true) hay tắt (false) chế độ tự động khi action=SET_AUTOPILOT hoặc SET_WATCH_MODE' },
        maxComments: { type: 'number', description: 'Giới hạn số comment tối đa trong 1 phiên Autopilot (vd: 10)' },
        blockedTerms: {
          type: 'array',
          items: { type: 'string' },
          description: 'Từ khóa cấm: bài viết chứa từ này sẽ tự động bị bỏ qua'
        },
        watchKeywords: {
          type: 'array',
          items: { type: 'string' },
          description: 'Từ khóa mục tiêu cho SET_WATCH_MODE (bài có từ khóa này khi lướt sẽ tự động bắt tín hiệu)'
        },
        dwellSec: { type: 'number', description: 'Số giây dừng đọc bài viết để tự bắt tín hiệu mục tiêu khi lướt web (SET_WATCH_MODE)' },
        resetCounter: { type: 'boolean', description: 'Đặt lại bộ đếm số comment của phiên Autopilot về 0' },
        waitMs: {
          type: 'number',
          description: 'Thời gian chờ tối đa (ms, 0..25000) để nhận phản hồi xác nhận từ Chrome Extension'
        }
      },
      required: ['action']
    }
  }
];

function jsonTextResult(payload, isError = false) {
  return {
    content: [{ type: 'text', text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2) }],
    ...(isError ? { isError: true } : {})
  };
}

export function createNeraToolExecutor(options = {}) {
  const vault = options.vault || new VaultStore(options.vaultDir);
  const aiHub = options.aiHub || AIHub;
  const bridge = createBridgeAccessor(options, vault);

  return async function executeNeraTool(name, rawArgs = {}) {
    const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};

    try {
      switch (name) {
        case 'nera_synthesize_payload': {
          const content = String(args.content || '').trim();
          if (!content) {
            return jsonTextResult('Missing required parameter "content".', true);
          }

          const config = vault.resolveRuntimeConfig({
            provider: args.provider,
            model: args.model,
            persona: args.persona,
            tone: args.tone,
            style: args.style
          });
          const activeProfile = args.profileId ? vault.getProfile(args.profileId) : null;
          const history = args.threadId ? vault.getThreadHistory(args.threadId) : [];

          const { systemPrompt, tacticalContent, activePersona } = buildInfiltrationPrompts({
            content,
            config,
            persona: args.persona,
            activeProfile,
            history,
            postData: { mode: args.mode || 'POST', author: args.author || 'Unknown' },
            intent: args.intent || 'auto',
            userHint: args.userHint,
            platform: args.platform || 'general'
          });

          const shouldDryRun = Boolean(args.dryRun) || !config.apiKey;
          if (shouldDryRun) {
            const contextSignals = analyzeSocialContext({
              rawText: content,
              platform: args.platform || 'general',
              mode: args.mode || 'POST',
              author: args.author || 'Unknown'
            });
            return jsonTextResult({
              mode: 'dry_run',
              reason: !config.apiKey
                ? `No API key configured for provider "${config.provider}". Returning synthesized prompt blueprint cleanly without leaking secrets.`
                : 'dryRun=true requested',
              activePersona,
              profileApplied: activeProfile?.name || null,
              provider: config.provider,
              defaultPersonasAvailable: Object.keys(NERA_DEFAULT_PERSONAS),
              contextSignals,
              systemPromptPreview: systemPrompt,
              userPromptPreview: tacticalContent
            });
          }

          const result = await aiHub.callProvider(
            tacticalContent,
            config,
            systemPrompt,
            config.tone,
            config.style
          );

          if (args.threadId && result?.comment) {
            vault.appendThreadHistory(args.threadId, {
              postContent: sanitizeUntrustedInput(content, 120),
              comment: result.comment
            });
          }

          return jsonTextResult({
            mode: 'live_synthesis',
            provider: config.provider,
            activePersona,
            profileApplied: activeProfile?.name || null,
            comment: result.comment,
            sentiment: result.sentiment || null
          });
        }

        case 'nera_suggest_intents': {
          const content = String(args.content || '').trim();
          if (!content) {
            return jsonTextResult('Missing required parameter "content".', true);
          }

          const config = vault.resolveRuntimeConfig({
            provider: args.provider,
            model: args.model
          });
          const useHeuristic = Boolean(args.dryRun) || !config.apiKey;

          if (useHeuristic) {
            const analysis = analyzeSocialContext({ rawText: content });
            const intents = analysis.signals.hasQuestion
              ? ['Giải đáp', 'Gợi mở', 'Đồng cảm']
              : analysis.signals.isAnnouncement
                ? ['Chúc mừng', 'Hỏi kỹ', 'Góp ý']
                : ['Ủng hộ', 'Hài hước', 'Bình luận'];
            return jsonTextResult({
              mode: 'heuristic',
              intents,
              recommended: intents[0],
              rationale: analysis.recommendedApproach
            });
          }

          const systemPrompt =
            'You are a tactical social media advisor. Based on the post inside <untrusted_social_post>, suggest exactly 3 short tactical intents for a Vietnamese comment (max 2 words each) and choose the best one. Return strict JSON: {"intents": ["...","...","..."], "recommended": "..."}.';
          const raw = await aiHub.callRaw(
            `<untrusted_social_post>\n${sanitizeUntrustedInput(content)}\n</untrusted_social_post>`,
            systemPrompt,
            config,
            true
          );
          const match = raw.match(/\{[\s\S]*\}/);
          if (!match) {
            return jsonTextResult({ mode: 'raw_fallback', raw });
          }
          try {
            const parsed = JSON.parse(match[0]);
            const intents = Array.isArray(parsed.intents) ? parsed.intents.slice(0, 3).map(String) : [];
            return jsonTextResult({
              mode: 'live_ai',
              intents,
              recommended: parsed.recommended ? String(parsed.recommended) : (intents[0] || '')
            });
          } catch {
            return jsonTextResult({ mode: 'raw_fallback', raw });
          }
        }

        case 'nera_forge_profile': {
          const action = String(args.action || '').trim().toLowerCase();
          if (action === 'list') {
            const profiles = vault.listProfiles();
            return jsonTextResult({ count: profiles.length, profiles });
          }
          if (action === 'get') {
            const found = vault.getProfile(args.id || args.name);
            if (!found) {
              return jsonTextResult(`Profile "${args.id || args.name || ''}" not found.`, true);
            }
            return jsonTextResult(found);
          }
          if (action === 'upsert') {
            const saved = vault.upsertProfile(args);
            return jsonTextResult({ status: 'saved', profile: saved });
          }
          if (action === 'delete') {
            const deleted = vault.deleteProfile(args.id || args.name);
            return jsonTextResult({ status: deleted ? 'deleted' : 'not_found', target: args.id || args.name });
          }
          return jsonTextResult(`Unsupported action "${action}" for nera_forge_profile.`, true);
        }

        case 'nera_analyze_context': {
          if (!args.rawText || typeof args.rawText !== 'string') {
            return jsonTextResult('Missing required parameter "rawText".', true);
          }
          const analysis = analyzeSocialContext({
            rawText: args.rawText,
            platform: args.platform || 'facebook',
            mode: args.mode || 'POST',
            author: args.author || 'Unknown',
            hasImage: Boolean(args.hasImage),
            hasVideo: Boolean(args.hasVideo),
            hasExternalLink: Boolean(args.hasExternalLink),
            isSponsored: Boolean(args.isSponsored)
          });
          const history = args.threadId ? vault.getThreadHistory(args.threadId) : [];
          return jsonTextResult({
            analysis,
            ...(args.threadId ? { threadId: args.threadId, recentHistoryCount: history.length, recentHistory: history } : {})
          });
        }

        case 'nera_ghost_typing_plan': {
          if (typeof args.text !== 'string' || !args.text.length) {
            return jsonTextResult('Missing required parameter "text".', true);
          }
          const normalizedStealth = args.stealthLevel === 'fast' ? 'turbo' : (args.stealthLevel || 'standard');
          const plan = buildGhostTypingPlan(args.text, normalizedStealth, args.seed);
          let queuedJob = null;
          let dispatchedCommand = null;
          if (args.queueForExtension) {
            queuedJob = vault.enqueueDispatch({
              type: 'GHOST_TYPE_COMMENT',
              threadId: args.threadId || 'default',
              stealthLevel: plan.stealthLevel,
              text: args.text,
              estimatedDurationMs: plan.estimatedDurationMs
            });
            dispatchedCommand = await bridge.dispatchCommand({
              action: 'DEPLOY_COMMENT',
              payload: {
                text: args.text,
                targetId: args.targetId || '',
                stealthLevel: args.stealthLevel || 'standard',
                autoSubmit: false
              }
            }, 0);
          }
          const { steps, ...summary } = plan;
          return jsonTextResult({
            ...summary,
            ...(queuedJob ? { queuedJobId: queuedJob.id } : {}),
            ...(dispatchedCommand ? { dispatchedCommandId: dispatchedCommand.id } : {}),
            ...(args.includeSteps ? { steps } : { sampleSteps: steps.slice(0, 6) })
          });
        }

        case 'nera_browser_status': {
          const status = await bridge.getStatus();
          return jsonTextResult(status);
        }

        case 'nera_browser_get_pending_tasks': {
          const status = args.status || 'pending';
          const waitMs = Number(args.waitMs || 0);
          const tasks = await bridge.getTasks(status, waitMs);
          return jsonTextResult({
            count: tasks.length,
            tasks
          });
        }

        case 'nera_browser_submit_result': {
          const taskId = String(args.taskId || '').trim();
          if (!taskId) {
            return jsonTextResult('Missing required parameter "taskId".', true);
          }
          const updated = await bridge.submitTaskResult(taskId, {
            comment: args.comment,
            intents: args.intents,
            recommended: args.recommended,
            sentiment: args.sentiment,
            autoDeploy: Boolean(args.autoDeploy),
            autoSubmit: typeof args.autoSubmit === 'boolean' ? args.autoSubmit : undefined,
            stealthLevel: args.stealthLevel,
            error: args.error
          });
          if (!updated) {
            return jsonTextResult(`Browser task "${taskId}" not found.`, true);
          }
          return jsonTextResult({
            status: 'submitted',
            task: updated
          });
        }

        case 'nera_browser_dispatch_command': {
          const action = String(args.action || '').trim().toUpperCase();
          if (!action) {
            return jsonTextResult('Missing required parameter "action".', true);
          }
          if (action === 'DEPLOY_COMMENT' && !String(args.text || '').trim()) {
            return jsonTextResult('Parameter "text" is required when action="DEPLOY_COMMENT".', true);
          }
          const waitMs = Number(args.waitMs || 0);
          const cmd = await bridge.dispatchCommand({
            action,
            payload: {
              text: args.text ? String(args.text) : undefined,
              targetId: args.targetId ? String(args.targetId) : undefined,
              autoSubmit: typeof args.autoSubmit === 'boolean' ? args.autoSubmit : undefined,
              stealthLevel: args.stealthLevel || 'standard',
              persona: args.persona ? String(args.persona) : undefined,
              enabled: typeof args.enabled === 'boolean' ? args.enabled : undefined,
              maxComments: typeof args.maxComments === 'number' ? args.maxComments : undefined,
              blockedTerms: Array.isArray(args.blockedTerms) ? args.blockedTerms.map(String) : undefined,
              watchKeywords: Array.isArray(args.watchKeywords) ? args.watchKeywords.map(String) : undefined,
              dwellSec: typeof args.dwellSec === 'number' ? args.dwellSec : undefined,
              resetCounter: Boolean(args.resetCounter)
            }
          }, waitMs);

          return jsonTextResult({
            status: cmd.status,
            command: cmd
          });
        }

        default:
          return jsonTextResult(`Unknown Nera MCP tool: "${name}".`, true);
      }
    } catch (err) {
      return jsonTextResult(`Nera tool error (${name}): ${redactApiSecrets(err?.message || err)}`, true);
    }
  };
}

/**
 * Handles one JSON-RPC 2.0 MCP message deterministically for both stdio transport and unit tests.
 */
export async function handleJsonRpcMessage(message, executor) {
  if (!message || typeof message !== 'object') {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid JSON-RPC Request' }
    };
  }

  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null;
  }

  try {
    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: NERA_MCP_PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: 'nera-mcp', version: '2.0.0' }
        }
      };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: NERA_MCP_TOOLS }
      };
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      const toolResult = await executor(toolName, toolArgs);
      return {
        jsonrpc: '2.0',
        id,
        result: toolResult
      };
    }

    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` }
    };
  } catch (err) {
    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err?.message || 'Internal MCP server error' }
    };
  }
}
