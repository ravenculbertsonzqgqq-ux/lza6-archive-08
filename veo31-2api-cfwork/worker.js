// =================================================================================
//  项目: veo31-2api (Cloudflare Worker 单文件全功能版)
//  版本: 1.0.4 (终极架构: 客户端/服务端双模轮询 + 完整UI + 图生视频)
//  作者: 首席AI执行官
//  日期: 2025-11-22
//
//  [核心特性]
//  1. 完美解决 Cloudflare 50 子请求限制 (WebUI 采用客户端轮询，API 采用自适应轮询)。
//  2. 支持超长视频生成 (10分钟+)。
//  3. 完整 UI：包含图生视频上传、实时进度条、视频预览、下载功能。
//  4. 兼容性：同时支持 Web 直接使用 和 LobeChat/NextChat/ComfyUI 调用。
// =================================================================================

// --- [第一部分: 核心配置] ---
const CONFIG = {
  PROJECT_NAME: "veo31-2api",
  PROJECT_VERSION: "1.0.4",
  
  // ⚠️ 请在 Cloudflare 环境变量中设置 API_MASTER_KEY，或者修改此处
  API_MASTER_KEY: "1", 
  
  UPSTREAM_ORIGIN: "https://veo31.ai",
  
  // 模型列表
  MODELS: [
    "sora-2-text-to-video",
    "sora-2-image-to-video"
  ],
  DEFAULT_MODEL: "sora-2-text-to-video",
};

// --- [第二部分: Worker 入口路由] ---
export default {
  async fetch(request, env, ctx) {
    // 优先使用环境变量，否则使用代码中的配置
    const apiKey = env.API_MASTER_KEY || CONFIG.API_MASTER_KEY;
    const url = new URL(request.url);
    
    // 1. 开发者驾驶舱 (Web UI)
    if (url.pathname === '/') {
      return handleUI(request, apiKey);
    } 
    // 2. 聊天接口 (流式 - 核心生成逻辑)
    else if (url.pathname === '/v1/chat/completions') {
      return handleChatCompletions(request, apiKey, ctx);
    } 
    // 3. 绘图/视频接口 (非流式 - 兼容旧版)
    else if (url.pathname === '/v1/images/generations') {
      return handleImageGenerations(request, apiKey, ctx);
    }
    // 4. [新增] 状态查询接口 (供 WebUI 客户端轮询使用，绕过 CF 限制)
    else if (url.pathname === '/v1/query/status') {
      return handleStatusQuery(request, apiKey);
    }
    // 5. 模型列表
    else if (url.pathname === '/v1/models') {
      return handleModelsRequest();
    } 
    // 6. 图片上传代理 (图生视频用)
    else if (url.pathname === '/proxy/upload') {
      return handleImageUpload(request, apiKey);
    } 
    // 7. CORS 预检
    else if (request.method === 'OPTIONS') {
      return handleCorsPreflight();
    } 
    else {
      return createErrorResponse(`Endpoint not found: ${url.pathname}`, 404, 'not_found');
    }
  }
};

// --- [第三部分: 核心业务逻辑] ---

/**
 * 执行生成任务的核心函数
 * @param {string} prompt - 提示词
 * @param {string} aspectRatio - 比例
 * @param {string} imageFileName - 图片文件名 (可选)
 * @param {function} onProgress - 进度回调
 * @param {boolean} clientPollMode - 是否开启客户端轮询模式 (WebUI专用)
 */
async function performGeneration(prompt, aspectRatio, imageFileName, onProgress, clientPollMode = false) {
  // A. 构造任务载荷
  const videoId = `video_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  
  const payload = {
    prompt: prompt,
    aspectRatio: aspectRatio || "16:9",
    videoId: videoId
  };

  if (imageFileName) {
    payload.image = imageFileName;
  }

  if (onProgress) await onProgress({ status: 'submitting', message: `任务提交中 (ID: ${videoId})...` });

  // B. 提交到上游
  const genResponse = await fetch(`${CONFIG.UPSTREAM_ORIGIN}/api/generate/stream`, {
    method: 'POST',
    headers: getCommonHeaders(),
    body: JSON.stringify(payload)
  });

  if (!genResponse.ok) {
    throw new Error(`上游服务拒绝: ${genResponse.status} - ${genResponse.statusText}`);
  }

  // [关键分支 1] WebUI 模式：立即返回 ID，让前端自己去查
  // 这样 Worker 就可以立即结束，不会占用连接时长和子请求配额
  if (clientPollMode) {
    return { mode: 'async', videoId: videoId };
  }

  // [关键分支 2] API 模式 (LobeChat等)：后端必须保持连接并轮询
  // 采用“自适应等待策略”来节省子请求次数
  let isCompleted = false;
  let videoUrl = null;
  const startTime = Date.now();
  let pollCount = 0;
  
  while (!isCompleted) {
    // 超时检查 (15分钟)
    const elapsed = Date.now() - startTime;
    if (elapsed > 900000) throw new Error("生成超时 (超过15分钟)");

    // 轮询上游状态
    const pollResponse = await fetch(`${CONFIG.UPSTREAM_ORIGIN}/api/webhook?videoId=${videoId}`, {
      method: 'GET',
      headers: getCommonHeaders()
    });
    pollCount++;
    
    const pollData = await pollResponse.json();
    
    if (pollData.status === 'completed') {
      isCompleted = true;
      videoUrl = pollData.videoUrl;
    } else if (pollData.status === 'failed') {
      throw new Error(pollData.error || "上游返回生成失败");
    } else {
      // 计算模拟进度
      let progress = Math.min(99, Math.floor((elapsed / 180000) * 100)); 
      
      if (onProgress) {
        await onProgress({ 
          status: 'processing', 
          progress: progress, 
          state: pollData.status 
        });
      }
      
      // [核心优化] 自适应等待算法 (Adaptive Polling)
      // 目的：在 CF 限制的 50 次请求内，覆盖尽可能长的时间
      let waitTime = 3000; 
      
      if (elapsed < 30000) {
        waitTime = 3000;      // 前30秒: 3秒一次 (快速反馈失败或极速任务)
      } else if (elapsed < 120000) {
        waitTime = 6000;      // 30秒-2分钟: 6秒一次
      } else {
        waitTime = 20000;     // 2分钟后: 20秒一次 (长尾等待，节省请求数)
      }

      // 如果请求次数接近临界值 (45次)，强制拉长等待时间
      if (pollCount > 45) waitTime = 30000;

      await new Promise(r => setTimeout(r, waitTime));
    }
  }
  
  return { mode: 'sync', videoUrl: videoUrl };
}

// 处理 Chat Completions (流式)
async function handleChatCompletions(request, apiKey, ctx) {
  if (!verifyAuth(request, apiKey)) return createErrorResponse('Unauthorized', 401, 'unauthorized');

  let requestData;
  try { requestData = await request.json(); } catch (e) { return createErrorResponse('Invalid JSON', 400, 'invalid_json'); }

  const messages = requestData.messages || [];
  const lastMessage = messages[messages.length - 1]?.content || "";
  
  // 解析参数
  let promptText = lastMessage;
  let aspectRatio = "16:9";
  let imageFileName = null;
  let clientPollMode = false; // 默认为后端轮询 (兼容 API)

  try {
    // 尝试解析前端传来的 JSON 指令
    if (lastMessage.trim().startsWith('{') && lastMessage.includes('prompt')) {
      const parsed = JSON.parse(lastMessage);
      promptText = parsed.prompt || promptText;
      aspectRatio = parsed.aspectRatio || "16:9";
      imageFileName = parsed.imageFileName || null;
      // 前端 UI 会发送这个标志，指示开启客户端轮询
      if (parsed.clientPollMode) clientPollMode = true;
    }
  } catch (e) {}

  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  const requestId = `chatcmpl-${crypto.randomUUID()}`;

  ctx.waitUntil((async () => {
    try {
      const result = await performGeneration(promptText, aspectRatio, imageFileName, async (info) => {
        // 仅在后端轮询模式下发送进度，前端轮询模式下由前端自己查
        if (!clientPollMode) {
          if (info.status === 'submitting') {
            await sendSSE(writer, encoder, requestId, `正在提交任务...\n`);
          } else if (info.status === 'processing') {
            await sendSSE(writer, encoder, requestId, `[PROGRESS]${info.progress}%[/PROGRESS]`);
          }
        }
      }, clientPollMode);

      if (result.mode === 'async') {
        // WebUI 模式：只返回 ID，让前端自己去查
        // 发送特殊标记 [TASK_ID:xxx]
        await sendSSE(writer, encoder, requestId, `[TASK_ID:${result.videoId}]`);
      } else {
        // API 模式：等待直到完成，返回最终视频链接
        const markdown = `\n\n![生成的视频](${result.videoUrl})`;
        await sendSSE(writer, encoder, requestId, markdown);
      }

      await writer.write(encoder.encode(`data: [DONE]\n\n`));
      await writer.close();

    } catch (error) {
      await sendSSE(writer, encoder, requestId, `\n\n**错误**: ${error.message}`);
      await writer.write(encoder.encode(`data: [DONE]\n\n`));
      await writer.close();
    }
  })());

  return new Response(readable, {
    headers: corsHeaders({ 'Content-Type': 'text/event-stream' })
  });
}

// [新增] 状态查询代理 (供 WebUI 客户端轮询)
async function handleStatusQuery(request, apiKey) {
  if (!verifyAuth(request, apiKey)) return createErrorResponse('Unauthorized', 401, 'unauthorized');
  
  const url = new URL(request.url);
  const videoId = url.searchParams.get('videoId');
  
  if (!videoId) return createErrorResponse('Missing videoId', 400, 'invalid_request');

  try {
    // 这是一个全新的请求，拥有独立的 50 次子请求配额
    const response = await fetch(`${CONFIG.UPSTREAM_ORIGIN}/api/webhook?videoId=${videoId}`, {
      method: 'GET',
      headers: getCommonHeaders()
    });
    const data = await response.json();
    return new Response(JSON.stringify(data), { headers: corsHeaders({ 'Content-Type': 'application/json' }) });
  } catch (e) {
    return createErrorResponse(e.message, 500, 'upstream_error');
  }
}

// 处理 Image Generations (非流式 - 保持后端轮询)
async function handleImageGenerations(request, apiKey, ctx) {
  if (!verifyAuth(request, apiKey)) return createErrorResponse('Unauthorized', 401, 'unauthorized');

  let requestData;
  try { requestData = await request.json(); } catch (e) { return createErrorResponse('Invalid JSON', 400, 'invalid_json'); }

  const prompt = requestData.prompt;
  const size = requestData.size || "1024x1024"; 
  let aspectRatio = "16:9";
  if (size === "1024x1792") aspectRatio = "9:16";
  if (size === "1024x1024") aspectRatio = "1:1";

  try {
    // 绘图接口通常不支持流式返回ID，所以使用后端轮询模式
    const result = await performGeneration(prompt, aspectRatio, null, null, false);
    return new Response(JSON.stringify({
      created: Math.floor(Date.now() / 1000),
      data: [{ url: result.videoUrl, revised_prompt: prompt }]
    }), {
      headers: corsHeaders({ 'Content-Type': 'application/json' })
    });
  } catch (error) {
    return createErrorResponse(error.message, 500, 'generation_failed');
  }
}

// --- [辅助函数] ---

function createErrorResponse(message, status, code) {
  return new Response(JSON.stringify({ error: { message, type: 'api_error', code } }), {
    status, headers: corsHeaders({ 'Content-Type': 'application/json' })
  });
}

function corsHeaders(headers = {}) {
  return {
    ...headers,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

function handleCorsPreflight() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

function handleModelsRequest() {
  return new Response(JSON.stringify({
    object: 'list',
    data: CONFIG.MODELS.map(id => ({ id, object: 'model', created: Date.now(), owned_by: 'veo31' }))
  }), { headers: corsHeaders({ 'Content-Type': 'application/json' }) });
}

// 图片上传代理
async function handleImageUpload(request, apiKey) {
  if (!verifyAuth(request, apiKey)) return createErrorResponse('Unauthorized', 401, 'unauthorized');
  try {
    const formData = await request.formData();
    const upstreamFormData = new FormData();
    upstreamFormData.append('file', formData.get('file'));
    
    const response = await fetch(`${CONFIG.UPSTREAM_ORIGIN}/api/upload/image`, {
      method: 'POST',
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Origin': CONFIG.UPSTREAM_ORIGIN,
        'Referer': `${CONFIG.UPSTREAM_ORIGIN}/`
      },
      body: upstreamFormData
    });
    
    const data = await response.json();
    return new Response(JSON.stringify(data), { headers: corsHeaders({'Content-Type': 'application/json'}) });
  } catch (e) {
    return createErrorResponse(e.message, 500, 'upload_failed');
  }
}

async function sendSSE(writer, encoder, requestId, content) {
  const chunk = {
    id: requestId, object: 'chat.completion.chunk', created: Math.floor(Date.now()/1000),
    model: CONFIG.DEFAULT_MODEL, choices: [{ index: 0, delta: { content }, finish_reason: null }]
  };
  await writer.write(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
}

function verifyAuth(request, validKey) {
  const auth = request.headers.get('Authorization');
  return auth && auth === `Bearer ${validKey}`;
}

function getCommonHeaders() {
  return {
    'Content-Type': 'application/json',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
    'Origin': CONFIG.UPSTREAM_ORIGIN,
    'Referer': `${CONFIG.UPSTREAM_ORIGIN}/`,
    'Accept': '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9'
  };
}

// --- [第四部分: 开发者驾驶舱 UI (WebUI 客户端轮询版)] ---
function handleUI(request, apiKey) {
  const origin = new URL(request.url).origin;
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${CONFIG.PROJECT_NAME} - 驾驶舱</title>
    <style>
      :root { --bg: #121212; --panel: #1E1E1E; --border: #333; --text: #E0E0E0; --primary: #FFBF00; --accent: #007AFF; }
      body { font-family: 'Segoe UI', sans-serif; background: var(--bg); color: var(--text); margin: 0; height: 100vh; display: flex; overflow: hidden; }
      .sidebar { width: 380px; background: var(--panel); border-right: 1px solid var(--border); padding: 20px; display: flex; flex-direction: column; overflow-y: auto; }
      .main { flex: 1; display: flex; flex-direction: column; padding: 20px; }
      
      /* 组件样式 */
      .box { background: #252525; padding: 12px; border-radius: 6px; border: 1px solid var(--border); margin-bottom: 15px; }
      .label { font-size: 12px; color: #888; margin-bottom: 5px; display: block; }
      .code-block { font-family: monospace; font-size: 12px; color: var(--primary); word-break: break-all; background: #111; padding: 8px; border-radius: 4px; cursor: pointer; }
      .code-block:hover { background: #000; }
      
      input, select, textarea { width: 100%; background: #333; border: 1px solid #444; color: #fff; padding: 8px; border-radius: 4px; margin-bottom: 10px; box-sizing: border-box; }
      button { width: 100%; padding: 10px; background: var(--primary); border: none; border-radius: 4px; font-weight: bold; cursor: pointer; color: #000; }
      button:disabled { background: #555; cursor: not-allowed; }
      
      /* 上传组件 */
      .upload-area { border: 1px dashed #555; border-radius: 4px; padding: 20px; text-align: center; cursor: pointer; transition: 0.2s; background-size: cover; background-position: center; position: relative; min-height: 80px; display: flex; align-items: center; justify-content: center; }
      .upload-area:hover { border-color: var(--primary); background-color: #2a2a2a; }
      .upload-text { font-size: 12px; color: #888; pointer-events: none; }
      
      /* 聊天窗口 */
      .chat-window { flex: 1; background: #000; border: 1px solid var(--border); border-radius: 8px; padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 15px; }
      .msg { max-width: 80%; padding: 10px 15px; border-radius: 8px; line-height: 1.5; }
      .msg.user { align-self: flex-end; background: #333; color: #fff; }
      .msg.ai { align-self: flex-start; background: #1a1a1a; border: 1px solid #333; width: 100%; max-width: 100%; }
      
      /* 进度条 */
      .progress-container { width: 100%; background: #333; height: 6px; border-radius: 3px; margin: 10px 0; overflow: hidden; display: none; }
      .progress-bar { height: 100%; background: var(--primary); width: 0%; transition: width 0.5s; }
      .status-text { font-size: 12px; color: #888; margin-top: 5px; }

      /* 视频播放器 */
      video { width: 100%; max-height: 500px; background: #000; border-radius: 4px; margin-top: 10px; }
      .download-btn { display: inline-block; margin-top: 10px; background: #333; color: #fff; text-decoration: none; padding: 8px 15px; border-radius: 4px; font-size: 14px; border: 1px solid #555; }
      .download-btn:hover { background: #444; }
    </style>
</head>
<body>
    <div class="sidebar">
        <h2 style="margin-top:0">🚀 ${CONFIG.PROJECT_NAME} <span style="font-size:12px;color:#888">v${CONFIG.PROJECT_VERSION}</span></h2>
        
        <div class="box">
            <span class="label">API 密钥 (点击复制)</span>
            <div class="code-block" onclick="copy('${apiKey}')">${apiKey}</div>
        </div>

        <div class="box">
            <span class="label">API 接口地址 (Endpoint)</span>
            <span class="label">1. 聊天/视频流式 (Chat)</span>
            <div class="code-block" onclick="copy('${origin}/v1/chat/completions')">${origin}/v1/chat/completions</div>
            <span class="label" style="margin-top:8px">2. 绘图/ComfyUI (Image)</span>
            <div class="code-block" onclick="copy('${origin}/v1/images/generations')">${origin}/v1/images/generations</div>
        </div>

        <div class="box">
            <span class="label">模型</span>
            <select id="model">
                ${CONFIG.MODELS.map(m => `<option value="${m}">${m}</option>`).join('')}
            </select>
            
            <span class="label">比例</span>
            <select id="ratio">
                <option value="16:9">16:9 (横屏)</option>
                <option value="9:16">9:16 (竖屏)</option>
                <option value="1:1">1:1 (方形)</option>
            </select>

            <span class="label">参考图 (图生视频 - 可选)</span>
            <input type="file" id="file-input" accept="image/*" style="display:none" onchange="handleFileSelect()">
            <div class="upload-area" id="upload-area" onclick="document.getElementById('file-input').click()">
                <span class="upload-text" id="upload-text">点击上传图片</span>
            </div>

            <span class="label" style="margin-top:10px">提示词</span>
            <textarea id="prompt" rows="4" placeholder="描述你想生成的视频内容..."></textarea>
            
            <button id="btn-gen" onclick="generate()">开始生成视频</button>
        </div>
    </div>

    <main class="main">
        <div class="chat-window" id="chat">
            <div style="color:#666; text-align:center; margin-top:50px;">
                系统就绪。支持 API 调用或直接在此测试。<br>
                <small>WebUI 已启用客户端轮询模式，支持超长任务。</small>
            </div>
        </div>
    </main>

    <script>
        const API_KEY = "${apiKey}";
        const ENDPOINT = "${origin}/v1/chat/completions";
        const STATUS_ENDPOINT = "${origin}/v1/query/status";
        const UPLOAD_URL = "${origin}/proxy/upload";
        
        let uploadedFileName = null;
        let pollInterval = null;

        function copy(text) {
            navigator.clipboard.writeText(text);
            alert('已复制: ' + text);
        }

        // 图片上传逻辑
        async function handleFileSelect() {
            const input = document.getElementById('file-input');
            const file = input.files[0];
            if (!file) return;

            const area = document.getElementById('upload-area');
            const text = document.getElementById('upload-text');
            
            // 预览
            const reader = new FileReader();
            reader.onload = (e) => {
                area.style.backgroundImage = \`url(\${e.target.result})\`;
                text.style.display = 'none';
            };
            reader.readAsDataURL(file);

            // 上传
            text.style.display = 'block';
            text.innerText = "正在上传...";
            
            const formData = new FormData();
            formData.append('file', file);

            try {
                const res = await fetch(UPLOAD_URL, {
                    method: 'POST',
                    headers: { 'Authorization': 'Bearer ' + API_KEY },
                    body: formData
                });
                const data = await res.json();
                if (data.success) {
                    uploadedFileName = data.fileName; // 保存文件名供生成使用
                    text.innerText = "✅ 上传成功";
                    text.style.color = "#66BB6A";
                    text.style.textShadow = "0 1px 2px black";
                } else {
                    text.innerText = "❌ 上传失败";
                    alert('上传失败: ' + (data.message || '未知错误'));
                }
            } catch (e) {
                text.innerText = "❌ 错误";
                alert('上传请求错误: ' + e.message);
            }
        }

        function appendMsg(role, html) {
            const div = document.createElement('div');
            div.className = \`msg \${role}\`;
            div.innerHTML = html;
            document.getElementById('chat').appendChild(div);
            return div;
        }

        async function generate() {
            const prompt = document.getElementById('prompt').value.trim();
            if (!prompt) return alert('请输入提示词');

            const btn = document.getElementById('btn-gen');
            btn.disabled = true;
            btn.innerText = "提交任务中...";

            if(document.querySelector('.chat-window').innerText.includes('系统就绪')) {
                document.getElementById('chat').innerHTML = '';
            }

            // 显示用户消息
            let userHtml = prompt;
            if (uploadedFileName) {
                userHtml += '<br><span style="font-size:12px; color:#888">[已附带参考图]</span>';
            }
            appendMsg('user', userHtml);
            
            // 创建 AI 回复容器
            const aiContainer = appendMsg('ai', \`
                <div class="status-text">正在连接服务器...</div>
                <div class="progress-container" style="display:block">
                    <div class="progress-bar" style="width: 1%"></div>
                </div>
                <div class="video-area"></div>
            \`);
            
            const progressBar = aiContainer.querySelector('.progress-bar');
            const statusText = aiContainer.querySelector('.status-text');
            const videoArea = aiContainer.querySelector('.video-area');

            try {
                // 1. 提交任务 (开启 clientPollMode)
                // 构造特殊 Prompt 传参 (包含 imageFileName 和 clientPollMode)
                const payloadPrompt = JSON.stringify({
                    prompt: prompt,
                    aspectRatio: document.getElementById('ratio').value,
                    imageFileName: uploadedFileName,
                    clientPollMode: true // 告诉后端：给我 ID，我自己查
                });

                const res = await fetch(ENDPOINT, {
                    method: 'POST',
                    headers: { 'Authorization': 'Bearer ' + API_KEY, 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        model: document.getElementById('model').value,
                        messages: [{ role: 'user', content: payloadPrompt }],
                        stream: true
                    })
                });

                const reader = res.body.getReader();
                const decoder = new TextDecoder();
                let buffer = '';
                let taskId = null;

                // 读取流，获取 Task ID
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    buffer += decoder.decode(value, { stream: true });
                    
                    // 检查是否包含任务ID
                    if (buffer.includes('[TASK_ID:')) {
                        const match = buffer.match(/\\[TASK_ID:(.*?)\\]/);
                        if (match) {
                            taskId = match[1];
                            break; // 拿到 ID 就断开流，节省资源
                        }
                    }
                }

                if (!taskId) throw new Error("未获取到任务ID，请检查 API Key 或网络");

                // 2. 客户端轮询 (Client-Side Polling)
                // 此时 Worker 连接已断开，浏览器开始接管
                btn.innerText = "生成中 (可关闭页面)...";
                statusText.innerText = \`任务已提交 (ID: \${taskId})，正在生成...\`;
                
                let startTime = Date.now();
                
                // 清除旧的轮询
                if (pollInterval) clearInterval(pollInterval);

                pollInterval = setInterval(async () => {
                    try {
                        // 每次查询都是一个新的 Worker 请求，不会触发 50 subrequests 限制
                        const statusRes = await fetch(\`\${STATUS_ENDPOINT}?videoId=\${taskId}\`, {
                            headers: { 'Authorization': 'Bearer ' + API_KEY }
                        });
                        const statusData = await statusRes.json();

                        if (statusData.status === 'completed') {
                            clearInterval(pollInterval);
                            progressBar.style.width = '100%';
                            statusText.innerHTML = '<strong>✅ 生成完成</strong>';
                            
                            videoArea.innerHTML = \`
                                <video controls autoplay loop playsinline>
                                    <source src="\${statusData.videoUrl}" type="video/mp4">
                                </video>
                                <div style="display:flex; gap:10px; align-items:center;">
                                    <a href="\${statusData.videoUrl}" download="video.mp4" class="download-btn" target="_blank">⬇️ 下载视频</a>
                                    <span style="font-size:12px; color:#666">右键另存为可保存</span>
                                </div>
                            \`;
                            btn.disabled = false;
                            btn.innerText = "开始生成视频";
                        } else if (statusData.status === 'failed') {
                            clearInterval(pollInterval);
                            statusText.style.color = '#ff4444';
                            statusText.innerText = '生成失败: ' + (statusData.error || '未知错误');
                            btn.disabled = false;
                            btn.innerText = "开始生成视频";
                        } else {
                            // 模拟进度 (因为上游可能不返回具体百分比)
                            const elapsed = Date.now() - startTime;
                            // 假设平均 3 分钟，计算一个虚假进度让用户安心
                            let fakeProgress = Math.min(95, Math.floor((elapsed / 180000) * 100));
                            progressBar.style.width = fakeProgress + '%';
                            statusText.innerText = \`正在生成中... \${fakeProgress}% (状态: \${statusData.status})\`;
                        }
                    } catch (e) {
                        console.error("轮询错误:", e);
                        // 网络错误不停止轮询，继续重试
                    }
                }, 3000); // 每3秒查一次，UI 响应非常快

            } catch (e) {
                statusText.innerText = '请求失败: ' + e.message;
                btn.disabled = false;
                btn.innerText = "开始生成视频";
            }
        }
    </script>
</body>
</html>`;

  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
