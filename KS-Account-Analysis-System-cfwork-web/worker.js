// Kuaishou Account Analysis System - Cloudflare Worker
// Author: Kuaishou Analysis Bot
// Description: User analysis system with AI integration

// ==============================================================================
// 🟢 环境变量配置说明 (ENVIRONMENT VARIABLES)
//
// 请在 Cloudflare Worker 的后台设置 (Settings -> Variables) 中配置以下变量：
//
// 1. NVIDIA_API_KEY (必填)
//    - 用途：用于调用英伟达 DeepSeek AI 模型进行智能分析。
//    - 获取：请访问 https://build.nvidia.com/ 申请 API Key。
//    - 示例：nvapi-xxxxxxxxxxxxxxxxxxxxxxxxxxxx
//
// 2. KS_COOKIE (必填)
//    - 用途：必须配置有效的快手 Cookie 才能获取数据 (避免风控)。
//    - 获取：在浏览器登录快手网页版 (www.kuaishou.com)，按 F12 打开控制台 -> Network -> 刷新页面 -> 找到任意请求 request headers 中的 "Cookie" 字段复制。
//    - 格式：did=...; didv=...; kpf=...
//
// ==============================================================================

// 硬编码配置 (Hardcoded Config)
const CONFIG = {
    // Nvidia API Endpoint (DeepSeek)
    // 开发者注意：这是英伟达托管的 DeepSeek 模型接口
    NVIDIA_API_URL: 'https://integrate.api.nvidia.com/v1/chat/completions',
    NVIDIA_MODEL: 'deepseek-ai/deepseek-v3.2'
};

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);

        // 1. 路由：Serve Frontend UI
        if (url.pathname === '/' && request.method === 'GET') {
            return new Response(htmlContent, {
                headers: { 'content-type': 'text/html;charset=UTF-8' },
            });
        }

        // 2. 路由：API Proxy - Get Profile (获取用户信息)
        if (url.pathname === '/api/profile' && request.method === 'POST') {
            return handleProfileRequest(request, env);
        }

        // 3. 路由：API Proxy - Analyze (AI 分析 - 初次分析)
        if (url.pathname === '/api/analyze' && request.method === 'POST') {
            return handleAnalyzeRequest(request, env);
        }

        // 4. 路由：API Chat - 多轮对话 (带上下文管理)
        if (url.pathname === '/api/chat' && request.method === 'POST') {
            return handleChatRequest(request, env);
        }

        // 5. 路由：API Compress - 压缩上下文
        if (url.pathname === '/api/compress' && request.method === 'POST') {
            return handleCompressRequest(request, env);
        }

        return new Response('Not Found', { status: 404 });
    }
};

/**
 * 处理用户信息请求
 * 包含：搜索逻辑 (处理数字 ID) 和 详情逻辑 (处理内部 ID)
 */
async function handleProfileRequest(request, env) {
    try {
        const payload = await request.json();
        let targetId = payload.targetId; // 用户输入的 ID

        // 🟢 仅使用环境变量中的 Cookie，强制要求配置
        const userCookie = env.KS_COOKIE;

        if (!userCookie) {
            return new Response(JSON.stringify({ status: 500, error: '服务端未配置 KS_COOKIE 环境变量，无法访问快手接口。' }), {
                headers: { 'content-type': 'application/json' }
            });
        }

        // 1. 预处理：判断是否为 URL 并提取核心 ID/Handle
        let searchKeyword = targetId;
        try {
            const urlObj = new URL(targetId);
            // 尝试从路径中提取，例如 https://live.kuaishou.com/profile/Kstf777c
            const pathParts = urlObj.pathname.split('/').filter(p => p);
            // 通常 profile 后面就是 ID
            const profileIndex = pathParts.indexOf('profile');
            if (profileIndex !== -1 && profileIndex + 1 < pathParts.length) {
                searchKeyword = pathParts[profileIndex + 1];
            } else {
                // 如果不是标准 profile 链接，尝试取最后一个非空段
                if (pathParts.length > 0) {
                    searchKeyword = pathParts[pathParts.length - 1];
                }
            }
        } catch (e) {
            // 不是 URL，直接作为 ID 使用
            searchKeyword = targetId;
        }

        console.log(`[ID Resolution] Raw: ${targetId} -> Keyword: ${searchKeyword}`);

        let internalUserId = searchKeyword;
        let searchUserData = null; // 🟢 保存搜索结果作为备用数据

        // 2. 统一搜索逻辑：无论是数字 ID、Handle (如 Kstf777c) 还是 昵称，都通过搜索获取精确的 internal user_id
        // 直接调用详情接口容易报 "参数格式错误(21)"，因为接口往往需要内部数值 ID 或特定 EID
        const searchUrl = 'https://www.kuaishou.com/graphql';
        const searchHeaders = {
            'Host': 'www.kuaishou.com',
            'Origin': 'https://www.kuaishou.com',
            'Referer': 'https://www.kuaishou.com/search/author?searchKey=' + encodeURIComponent(searchKeyword),
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Content-Type': 'application/json',
            'Cookie': userCookie,
            'kpn': 'KUAISHOU_VISION'
        };

        const searchQuery = {
            operationName: "visionSearchUser",
            variables: { keyword: searchKeyword, pcursor: "", searchSessionId: "" },
            // 🔧 修复：使用正确的驼峰命名字段 (isFollowing, fansCount, photoCount)
            // 注意：sex, city, living 字段在 VisionUser 类型中不存在，已移除
            query: "query visionSearchUser($keyword: String, $pcursor: String, $searchSessionId: String) { visionSearchUser(keyword: $keyword, pcursor: $pcursor, searchSessionId: $searchSessionId) { result users { user_id user_name headurl user_text isFollowing fansCount photoCount } } }"
        };

        try {
            const searchResp = await fetch(searchUrl, {
                method: 'POST',
                headers: searchHeaders,
                body: JSON.stringify(searchQuery)
            });

            const searchData = await searchResp.json();

            // 🟢 详细日志：打印完整搜索响应
            console.log(`[ID Resolution] Search API Response Status: ${searchResp.status}`);
            console.log(`[ID Resolution] Search API Full Response:`, JSON.stringify(searchData, null, 2));

            if (searchData?.data?.visionSearchUser?.users?.length > 0) {
                // 优先精确匹配：如果搜索结果中有和 keyword 完全一致的 name 或 handle，优先取那个
                // 但通常第一个结果就是最匹配的
                const user = searchData.data.visionSearchUser.users[0];
                internalUserId = user.user_id;

                // 🟢 保存搜索结果作为备用数据
                searchUserData = {
                    user_id: user.user_id,
                    user_name: user.user_name,
                    headurl: user.headurl,
                    user_text: user.user_text,
                    // 🔧 修复：使用正确的驼峰命名字段
                    // 注意：sex, city, living 字段在 VisionUser 类型中不存在，已移除
                    fan: user.fansCount,
                    photo: user.photoCount
                };

                console.log(`[ID Resolution] ✅ Resolved ${searchKeyword} -> ${internalUserId}`);
                console.log(`[ID Resolution] 📦 Backup user data saved:`, JSON.stringify(searchUserData));
            } else {
                console.warn(`[ID Resolution] ⚠️ Search returned no results for ${searchKeyword}.`);
                console.warn(`[ID Resolution] Result details: users array is empty or undefined. Trying Live API fallback...`);
            }
        } catch (err) {
            console.error('[ID Resolution] ❌ Search API fetch failed:', err.message, err.stack);
        }

        // 3. 兜底方案：如果搜不到 (users为空) 或 search 报错，尝试使用 Live API (利用 Referer 获取信息)
        // 用户提示这种方式对某些 Handle 有效：Kstf777c
        if (internalUserId === searchKeyword) { // means not resolved yet (assuming raw ID isn't the final one if it's alphanumeric)
            console.log(`[ID Resolution] 🔄 Search did not resolve. Trying Live API for: ${searchKeyword}`);
            try {
                // 🔹 生成随机 did 以绕过简单风控
                const randomDid = 'web_' + Math.random().toString(36).substring(2, 15);
                const miningCookie = userCookie.includes('did=') ? userCookie : `${userCookie}; did=${randomDid}`;

                const liveUrl = 'https://live.kuaishou.com/live_api/baseuser/userinfo';
                const liveHeaders = {
                    'Host': 'live.kuaishou.com',
                    'Origin': 'https://live.kuaishou.com',
                    'Referer': `https://live.kuaishou.com/profile/${searchKeyword}`, // 关键：Referer 携带 Handle
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                    'Content-Type': 'application/json',
                    'Cookie': miningCookie
                };

                const liveResp = await fetch(liveUrl, {
                    method: 'POST',
                    headers: liveHeaders,
                    body: JSON.stringify({}) // 空 Body
                });

                const liveData = await liveResp.json();

                // 🟢 详细日志：打印 Live API 完整响应
                console.log(`[ID Resolution] Live API Response Status: ${liveResp.status}`);
                console.log(`[ID Resolution] Live API Full Response:`, JSON.stringify(liveData, null, 2));

                if (liveData?.data?.ownerInfo?.originUserId) {
                    internalUserId = liveData.data.ownerInfo.originUserId;
                    console.log(`[ID Resolution] ✅ Live API Resolved ${searchKeyword} -> ${internalUserId}`);
                } else {
                    console.warn(`[ID Resolution] ⚠️ Live API response did not contain ownerInfo.originUserId for ${searchKeyword}`);
                    console.warn(`[ID Resolution] Live API data.ownerInfo:`, JSON.stringify(liveData?.data?.ownerInfo, null, 2));
                }
            } catch (e) {
                console.error('[ID Resolution] ❌ Live API fetch failed:', e.message, e.stack);
            }
        }

        // 3.5 🆕 HTML 页面抓取备用方案：直接获取用户主页 HTML 并解析 __INITIAL_STATE__
        if (internalUserId === searchKeyword && !searchUserData) {
            console.log(`[ID Resolution] 🔄 Trying HTML page scraping for: ${searchKeyword}`);
            try {
                const profilePageUrl = `https://www.kuaishou.com/profile/${searchKeyword}`;
                const pageHeaders = {
                    'Host': 'www.kuaishou.com',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
                    'Cookie': userCookie
                };

                const pageResp = await fetch(profilePageUrl, {
                    method: 'GET',
                    headers: pageHeaders
                });

                const htmlText = await pageResp.text();
                console.log(`[ID Resolution] HTML page length: ${htmlText.length} chars`);

                // 尝试从 HTML 中提取 __INITIAL_STATE__ 数据
                const stateMatch = htmlText.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});?\s*(?:<\/script>|window\.)/);
                if (stateMatch && stateMatch[1]) {
                    try {
                        // 处理可能的 undefined 值（JSON 不支持）
                        let stateStr = stateMatch[1]
                            .replace(/:\s*undefined/g, ':null')
                            .replace(/,\s*}/g, '}')
                            .replace(/,\s*]/g, ']');

                        const initialState = JSON.parse(stateStr);
                        console.log(`[ID Resolution] ✅ Parsed __INITIAL_STATE__ successfully`);

                        // 尝试从不同路径提取用户数据
                        const userInfo = initialState?.userProfile?.userProfile ||
                            initialState?.user?.userInfo ||
                            initialState?.publicUser?.publicProfile ||
                            initialState?.profileData;

                        if (userInfo) {
                            const profile = userInfo.profile || userInfo;
                            const counts = userInfo.ownerCount || {};

                            internalUserId = profile.user_id || profile.userId || profile.originUserId || searchKeyword;

                            searchUserData = {
                                user_id: internalUserId,
                                user_name: profile.user_name || profile.userName || profile.nick || '未知',
                                headurl: profile.headurl || profile.headUrl || profile.avatar || '',
                                user_text: profile.user_text || profile.userText || profile.description || '',
                                fan: counts.fan || counts.fansCount || '未知',
                                photo: counts.photo || counts.photoCount || '未知'
                            };

                            console.log(`[ID Resolution] ✅ HTML Scrape Resolved: ${searchKeyword} -> ${internalUserId}`);
                            console.log(`[ID Resolution] 📦 User data from HTML:`, JSON.stringify(searchUserData));
                        }
                    } catch (jsonErr) {
                        console.warn(`[ID Resolution] ⚠️ Failed to parse __INITIAL_STATE__:`, jsonErr.message);
                    }
                } else {
                    console.warn(`[ID Resolution] ⚠️ __INITIAL_STATE__ not found in HTML`);

                    // 🔹 备用：尝试从 HTML meta 标签或 og 标签提取基本信息
                    const titleMatch = htmlText.match(/<title>([^<]+)<\/title>/);
                    const ogImageMatch = htmlText.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/);
                    const ogDescMatch = htmlText.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/);

                    if (titleMatch) {
                        const userName = titleMatch[1].replace(/ - 快手.*$/, '').trim();
                        if (userName && userName !== '快手') {
                            searchUserData = {
                                user_id: searchKeyword,
                                user_name: userName,
                                headurl: ogImageMatch ? ogImageMatch[1] : '',
                                user_text: ogDescMatch ? ogDescMatch[1] : '',
                                fan: '未知',
                                photo: '未知'
                            };
                            // 使用原始输入作为 ID
                            internalUserId = searchKeyword;
                            console.log(`[ID Resolution] ✅ Extracted basic info from HTML meta tags`);
                            console.log(`[ID Resolution] 📦 Basic user data:`, JSON.stringify(searchUserData));
                        }
                    }
                }
            } catch (e) {
                console.error('[ID Resolution] ❌ HTML page scraping failed:', e.message, e.stack);
            }
        }

        // 4. 最终校验：如果还是解析不出来且看起来不像数字ID，大概率会失败
        // 但我们还是尝试请求 Profile API，不过如果它是字母乱码，Profile API 会报 21
        if (internalUserId === searchKeyword && !/^\d+$/.test(internalUserId)) {
            // 可以在这里提前拦截，或者让它去报错。为了更好的体验，我们拦截它。
            return new Response(JSON.stringify({
                status: 404,
                error: `无法解析 ID: ${searchKeyword}。请检查是否为有效的快手号或链接。搜索和主页探测均未找到该用户。`,
                internalUserId: internalUserId
            }), {
                headers: { 'content-type': 'application/json' }
            });
        }

        // 🟢 智能策略：当搜索 API 已返回有效用户数据时，直接使用搜索数据，避免触发限流
        // 详情 API 经常被限流，而搜索数据已经包含了足够的信息用于 AI 分析
        if (searchUserData) {
            console.log('[Profile API] ✅ Using search data directly to avoid rate limiting');
            console.log('[Profile API] 📦 User data:', JSON.stringify(searchUserData));

            // 尝试获取详细统计数据（使用 Live API 作为优选数据源，因为它通过 Referer 获取且限流较少）
            let enhancedStats = null;

            // 0. 优先使用搜索 API 返回的统计数据 (New Feature)
            if (searchUserData.fan !== undefined && searchUserData.fan !== null) {
                enhancedStats = {
                    fan: searchUserData.fan,
                    follow: searchUserData.follow || '未知',
                    photo: searchUserData.photo || '未知'
                };
                console.log('[Data Consolidation] ✅ Using stats directly from Search API');
            }

            // 1. 尝试 Live API mining (隐蔽挖掘) - 仅当 Search API 没返回数据时
            if (!enhancedStats) {
                try {
                    console.log('[Data Mining] ⛏️ Attempting to mine stats via Live API...');
                    await new Promise(resolve => setTimeout(resolve, 500)); // 只有少量延迟

                    // 🔹 生成随机 did 以绕过简单风控
                    const randomDid = 'web_' + Math.random().toString(36).substring(2, 15);
                    const miningCookie = userCookie.includes('did=') ? userCookie : `${userCookie}; did=${randomDid}`;

                    const liveUrl = 'https://live.kuaishou.com/live_api/profile/public';
                    const liveHeaders = {
                        'Host': 'live.kuaishou.com',
                        'Origin': 'https://live.kuaishou.com',
                        'Referer': `https://live.kuaishou.com/profile/${internalUserId}`,
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                        'Content-Type': 'application/json',
                        'Cookie': miningCookie
                    };

                    // Live API profile endpoint usually needs 'principalId' which is the user ID
                    const liveResp = await fetch(`${liveUrl}?principalId=${internalUserId}`, {
                        method: 'GET',
                        headers: liveHeaders
                    });

                    // 尝试解析 Live API 响应
                    let liveData;
                    try {
                        liveData = await liveResp.json();
                    } catch (e) {
                        console.warn('[Data Mining] Live API returned non-JSON/Error, trying legacy...');
                    }

                    if (liveData?.data?.userProfile) {
                        const p = liveData.data.userProfile;
                        enhancedStats = {
                            fan: p.ownerCount?.fan || '未知',
                            photo: p.ownerCount?.photo || '未知',
                            follow: p.ownerCount?.follow || '未知'
                        };
                        console.log('[Data Mining] ✅ Successfully mined stats:', JSON.stringify(enhancedStats));
                    } else if (liveData?.data?.ownerCount) {
                        enhancedStats = liveData.data.ownerCount;
                        console.log('[Data Mining] ✅ Successfully mined stats (Direct):', JSON.stringify(enhancedStats));
                    } else {
                        // Fallback to older Live API endpoint
                        console.log('[Data Mining] ⚠️ Standard Live API failed, trying legacy endpoint...');
                        const legacyUrl = 'https://live.kuaishou.com/live_api/baseuser/userinfo';
                        const legacyResp = await fetch(legacyUrl, {
                            method: 'POST',
                            headers: liveHeaders,
                            body: JSON.stringify({ principalId: internalUserId })
                        });
                        const legacyData = await legacyResp.json();

                        if (legacyData?.data?.ownerCount) {
                            enhancedStats = legacyData.data.ownerCount;
                            console.log('[Data Mining] ✅ Mined stats via Legacy API:', JSON.stringify(enhancedStats));
                        }
                    }
                } catch (e) {
                    console.warn('[Data Mining] ⚠️ Live API mining failed:', e.message);
                }
            }

            // 2. 如果 Live API 也没挖到，才尝试高风险的 Profile API (Main App API)
            if (!enhancedStats) {
                try {
                    console.log('[Profile API] ⏳ live API failed, risking Main API (waiting 2s)...');
                    await new Promise(resolve => setTimeout(resolve, 2000));

                    const profileUrl = 'https://www.kuaishou.com/rest/v/profile/user';
                    const profileHeaders = {
                        'Host': 'www.kuaishou.com',
                        'Origin': 'https://www.kuaishou.com',
                        'Referer': `https://www.kuaishou.com/profile/${internalUserId}`,
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                        'Content-Type': 'application/json',
                        'Cookie': userCookie,
                        'kpn': 'KUAISHOU_VISION'
                    };

                    const profileResp = await fetch(profileUrl, {
                        method: 'POST',
                        headers: profileHeaders,
                        body: JSON.stringify({ user_id: internalUserId })
                    });

                    const profileBody = await profileResp.text();
                    try {
                        const profileJson = JSON.parse(profileBody);
                        if (profileJson.result === 1 && profileJson.userProfile) {
                            enhancedStats = profileJson.userProfile.ownerCount;
                            console.log('[Profile API] ✅ Main API succeeded:', JSON.stringify(enhancedStats));
                        }
                    } catch (e) { }
                } catch (e) {
                    console.log('[Profile API] ⚠️ Main API failed:', e.message);
                }
            }

            // 构建完整的用户资料响应（基于搜索数据 + 可选的增强统计）
            const userProfile = {
                userProfile: {
                    profile: {
                        user_id: searchUserData.user_id,
                        user_name: searchUserData.user_name,
                        headurl: searchUserData.headurl,
                        user_text: searchUserData.user_text || ''
                    },
                    ownerCount: enhancedStats || {
                        fan: '未知',
                        photo: '未知',
                        follow: '未知'
                    }
                },
                result: 1
            };

            return new Response(JSON.stringify({
                status: 200,
                data: JSON.stringify(userProfile),
                internalUserId: internalUserId,
                searchUserData: searchUserData,
                dataSource: enhancedStats ? 'search+profile' : 'search_only'
            }), {
                headers: { 'content-type': 'application/json' }
            });
        }

        // 备用路径：如果没有搜索数据，尝试直接调用 Profile API
        console.log('[Profile API] ⚠️ No search data available, attempting direct profile fetch...');
        console.log('[Profile API] ⏳ Waiting 3s before fetching profile to avoid rate limit...');
        await new Promise(resolve => setTimeout(resolve, 3000));

        const profileUrl = 'https://www.kuaishou.com/rest/v/profile/user';
        const profileHeaders = {
            'Host': 'www.kuaishou.com',
            'Origin': 'https://www.kuaishou.com',
            'Referer': `https://www.kuaishou.com/profile/${internalUserId}`,
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Content-Type': 'application/json',
            'Cookie': userCookie,
            'kpn': 'KUAISHOU_VISION'
        };

        const profileResp = await fetch(profileUrl, {
            method: 'POST',
            headers: profileHeaders,
            body: JSON.stringify({ user_id: internalUserId })
        });

        const profileBody = await profileResp.text();

        console.log(`[Profile API] Request URL: ${profileUrl}`);
        console.log(`[Profile API] Request Body: { user_id: "${internalUserId}" }`);
        console.log(`[Profile API] Response Status: ${profileResp.status}`);
        console.log(`[Profile API] Response Body (first 500 chars): ${profileBody.substring(0, 500)}`);

        try {
            const profileJson = JSON.parse(profileBody);
            if (profileJson.result !== 1) {
                console.error(`[Profile API] ⚠️ API returned error: result=${profileJson.result}, error_msg=${profileJson.error_msg || 'N/A'}`);
            }
        } catch (e) {
            console.warn(`[Profile API] Response is not valid JSON`);
        }

        return new Response(JSON.stringify({
            status: profileResp.status,
            data: profileBody,
            internalUserId: internalUserId,
            searchUserData: searchUserData
        }), {
            headers: { 'content-type': 'application/json' }
        });

    } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500 });
    }
}

/**
 * 处理 AI 分析请求
 * 对接 Nvidia DeepSeek
 */
async function handleAnalyzeRequest(request, env) {
    try {
        const payload = await request.json();
        const profileData = payload.profileData;

        if (!env.NVIDIA_API_KEY) {
            return new Response('Missing NVIDIA_API_KEY environment variable', { status: 500 });
        }

        // 构建 Prompt
        const systemPrompt = `你是一个专业的短视频账号分析专家。请根据提供的快手账号数据，进行深入、犀利且有建设性的分析。
请从以下几个维度进行分析：
1. **账号概览**：对账号当前的量级、定位进行一句话总结。
2. **数据诊断**：分析粉丝数、作品数等关键指标。
3. **内容建议**：根据简介和现有信息，推测其内容风格，并给出优化建议。
4. **发展方向**：给出未来涨粉变现的可行路径。

请使用 Markdown 格式输出，尽量使用表情符号增加趣味性，语气要专业但亲切。`;

        const userPrompt = `账号信息如下：\n${JSON.stringify(profileData, null, 2)}`;

        // 调用 Nvidia API
        const aiResponse = await fetch(CONFIG.NVIDIA_API_URL, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${env.NVIDIA_API_KEY}`,
                'Content-Type': 'application/json',
                'Accept': 'text/event-stream' // 请求流式响应
            },
            body: JSON.stringify({
                model: CONFIG.NVIDIA_MODEL,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userPrompt }
                ],
                temperature: 0.7,
                top_p: 1,
                max_tokens: 1024,
                stream: true // 开启流式
            })
        });

        // 转发流式响应
        const { readable, writable } = new TransformStream();
        aiResponse.body.pipeTo(writable);

        return new Response(readable, {
            headers: {
                'Content-Type': 'text/event-stream',
                'Cache-Control': 'no-cache',
                'Connection': 'keep-alive',
                'Access-Control-Allow-Origin': '*'
            }
        });

    } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500 });
    }
}

/**
 * 处理多轮对话请求
 * 支持上下文管理和流式响应
 */
async function handleChatRequest(request, env) {
    try {
        const payload = await request.json();
        const { messages, accountContext, maxTokens = 128000 } = payload;

        if (!env.NVIDIA_API_KEY) {
            return new Response('Missing NVIDIA_API_KEY environment variable', { status: 500 });
        }

        // 构建系统提示词（包含账号上下文）
        const systemPrompt = `你是一个专业的短视频账号分析专家，正在对快手账号进行深度分析和咨询。
当前分析的账号信息：
${JSON.stringify(accountContext, null, 2)}

请基于这个账号的数据，回答用户的问题。要求：
1. 回答要专业、有深度
2. 使用 Markdown 格式
3. 适当使用表情符号增加趣味性
4. 给出可操作的建议`;

        // 构建完整消息列表
        const fullMessages = [
            { role: "system", content: systemPrompt },
            ...messages
        ];

        // 估算当前 Token 用量
        const estimatedTokens = estimateTokens(JSON.stringify(fullMessages));

        // 调用 AI
        const aiResponse = await fetch(CONFIG.NVIDIA_API_URL, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${env.NVIDIA_API_KEY}`,
                'Content-Type': 'application/json',
                'Accept': 'text/event-stream'
            },
            body: JSON.stringify({
                model: CONFIG.NVIDIA_MODEL,
                messages: fullMessages,
                temperature: 0.7,
                top_p: 1,
                max_tokens: 2048,
                stream: true
            })
        });

        // 创建自定义 TransformStream 来注入 Token 统计
        const { readable, writable } = new TransformStream();
        const writer = writable.getWriter();
        const encoder = new TextEncoder();

        // 在流开始时发送 Token 统计
        const tokenInfo = {
            type: 'token_info',
            used: estimatedTokens,
            max: maxTokens,
            percentage: Math.round((estimatedTokens / maxTokens) * 100)
        };
        writer.write(encoder.encode(`data: ${JSON.stringify(tokenInfo)}\n\n`));

        // 管道传输 AI 响应
        (async () => {
            const reader = aiResponse.body.getReader();
            try {
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    await writer.write(value);
                }
            } finally {
                writer.close();
            }
        })();

        return new Response(readable, {
            headers: {
                'Content-Type': 'text/event-stream',
                'Cache-Control': 'no-cache',
                'Connection': 'keep-alive',
                'Access-Control-Allow-Origin': '*'
            }
        });

    } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500 });
    }
}

/**
 * 压缩上下文请求
 * 当 Token 超过阈值时，调用 AI 总结历史对话
 */
async function handleCompressRequest(request, env) {
    try {
        const payload = await request.json();
        const { messages, accountContext } = payload;

        if (!env.NVIDIA_API_KEY) {
            return new Response('Missing NVIDIA_API_KEY environment variable', { status: 500 });
        }

        const compressPrompt = `请将以下对话历史压缩成一个简洁的摘要，保留关键信息和结论，用于后续对话的上下文：

对话历史：
${messages.map(m => `${m.role}: ${m.content}`).join('\n\n')}

请输出一个简洁但完整的摘要，包含：
1. 讨论的主要话题
2. 达成的结论
3. 用户关心的重点
4. 给出的主要建议`;

        const aiResponse = await fetch(CONFIG.NVIDIA_API_URL, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${env.NVIDIA_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: CONFIG.NVIDIA_MODEL,
                messages: [
                    { role: "user", content: compressPrompt }
                ],
                temperature: 0.3,
                max_tokens: 1024,
                stream: false
            })
        });

        const result = await aiResponse.json();
        const summary = result.choices?.[0]?.message?.content || '';
        const compressedTokens = estimateTokens(summary);

        return new Response(JSON.stringify({
            summary,
            tokens: ***REDACTED***
        }), {
            headers: { 'content-type': 'application/json' }
        });

    } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500 });
    }
}

/**
 * 估算文本的 Token 数量
 * 简化版本：中文约 2 tokens/字，英文约 0.75 tokens/字
 */
function estimateTokens(text) {
    if (!text) return 0;

    const chineseChars = (text.match(/[\u4e00-\u9fff]/g) || []).length;
    const otherChars = text.length - chineseChars;

    return Math.ceil(chineseChars * 2 + otherChars * 0.75);
}

// FRONTEND UI CONTENT
const htmlContent = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>Kuaishou Insight | 灵视分析</title>
    <!-- Fonts -->
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;800&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet">
    
    <style>
        /* =========================================
           THEME SYSTEM (CSS Variables)
           ========================================= */
        :root {
            /* Default: Warm White (Minimalist) */
            --bg-body: #f7f7f8;
            --bg-card: #ffffff;
            --bg-input: #f0f0f2;
            --text-main: #1a1a1c;
            --text-muted: #85858a;
            --primary: #FF5000; /* Vibrant Orange */
            --primary-dim: rgba(255, 80, 0, 0.1);
            --border: #e0e0e5;
            --shadow: 0 4px 20px rgba(0,0,0,0.04);
            --glass: rgba(255,255,255,0.8);
            --radius-lg: 24px;
            --radius-md: 16px;
            --font-main: 'Outfit', sans-serif;
            --font-code: 'JetBrains Mono', monospace;
            --anim-speed: 0.4s;
            --sidebar-width: 320px;
        }

        [data-theme="cyberpunk"] {
            --bg-body: #050507;
            --bg-card: rgba(20, 20, 25, 0.7);
            --bg-input: rgba(0, 0, 0, 0.5);
            --text-main: #e0e0e0;
            --text-muted: #666666;
            --primary: #00F0FF; /* Cyan */
            --primary-dim: rgba(0, 240, 255, 0.15);
            --border: rgba(255, 255, 255, 0.08);
            --shadow: 0 8px 32px rgba(0,0,0,0.5);
            --glass: rgba(0,0,0,0.6);
        }

        * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
        
        body {
            margin: 0; padding: 0;
            background-color: var(--bg-body);
            color: var(--text-main);
            font-family: var(--font-main);
            transition: background-color var(--anim-speed), color var(--anim-speed);
            overflow-x: hidden;
            display: flex;
            justify-content: center;
            min-height: 100vh;
        }

        /* Bg Pattern for Cyberpunk */
        [data-theme="cyberpunk"] body::before {
            content: ''; position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: 
                radial-gradient(circle at 10% 20%, rgba(0, 240, 255, 0.05) 0%, transparent 40%),
                radial-gradient(circle at 90% 80%, rgba(255, 0, 60, 0.05) 0%, transparent 40%);
            z-index: -1;
            pointer-events: none;
        }

        /* SVG Icon Base Styles */
        .icon-svg {
            width: 20px;
            height: 20px;
            stroke-width: 2;
            stroke: currentColor;
            fill: none;
            stroke-linecap: round;
            stroke-linejoin: round;
        }

        /* =========================================
           LAYOUT & CONTAINER
           ========================================= */
        .app-container {
            width: 100%;
            max-width: 1200px;
            padding: 20px;
            display: flex;
            flex-direction: column;
            gap: 20px;
            position: relative;
        }

        header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 10px 0;
            z-index: 100;
        }

        .logo {
            font-size: 24px;
            font-weight: 800;
            letter-spacing: -0.5px;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .logo svg { color: var(--primary); width: 28px; height: 28px; }

        .header-actions {
            display: flex;
            gap: 12px;
        }

        .icon-btn {
            width: 44px; height: 44px;
            border-radius: 50%;
            border: 1px solid var(--border);
            background: var(--bg-card);
            color: var(--text-main);
            display: flex; align-items: center; justify-content: center;
            cursor: pointer;
            transition: all 0.2s;
            font-size: 20px;
            padding: 0;
        }
        .icon-btn:hover {
            border-color: var(--primary);
            color: var(--primary);
            transform: translateY(-2px);
        }
        
        /* Theme toggle specifics */
        .icon-sun, .icon-moon { display: none; }
        [data-theme="light"] .icon-sun { display: block; }
        [data-theme="cyberpunk"] .icon-moon { display: block; }


        /* =========================================
           MAIN SEARCH AREA
           ========================================= */
        .hero-section {
            text-align: center;
            padding: 60px 20px;
            transition: all var(--anim-speed);
            max-width: 600px;
            margin: 0 auto;
        }

        .hero-title {
            font-size: 42px;
            font-weight: 800;
            margin-bottom: 12px;
            background: linear-gradient(135deg, var(--text-main), var(--text-muted));
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }
        
        .hero-subtitle {
            color: var(--text-muted);
            margin-bottom: 40px;
            font-size: 16px;
        }

        .search-box {
            position: relative;
            max-width: 500px;
            margin: 0 auto;
        }

        .search-input {
            width: 100%;
            height: 64px;
            border-radius: 32px;
            border: 2px solid var(--border);
            padding: 0 60px 0 24px;
            font-size: 18px;
            font-family: var(--font-main);
            background: var(--bg-card);
            color: var(--text-main);
            box-shadow: var(--shadow);
            transition: all 0.3s;
        }

        .search-input:focus {
            outline: none;
            border-color: var(--primary);
            box-shadow: 0 8px 30px var(--primary-dim);
        }

        .search-btn {
            position: absolute;
            right: 8px; top: 8px;
            width: 48px; height: 48px;
            border-radius: 50%;
            background: var(--primary);
            color: #fff;
            border: none;
            cursor: pointer;
            display: flex; align-items: center; justify-content: center;
            font-size: 20px;
            transition: transform 0.2s;
            padding: 0;
        }
        .search-btn:hover { transform: scale(1.05); }
        .search-btn:active { transform: scale(0.95); }
        .search-btn svg { width: 22px; height: 22px; }

        /* =========================================
           ANALYSIS DASHBOARD (Hidden initially)
           ========================================= */
        .dashboard {
            display: none;
            grid-template-columns: 350px 1fr;
            gap: 24px;
            margin-top: 20px;
            animation: slideUp 0.5s ease;
        }

        @keyframes slideUp {
            from { opacity: 0; transform: translateY(40px); }
            to { opacity: 1; transform: translateY(0); }
        }

        /* Profile Card */
        .profile-card {
            background: var(--bg-card);
            border: 1px solid var(--border);
            border-radius: var(--radius-lg);
            padding: 30px;
            text-align: center;
            box-shadow: var(--shadow);
            position: sticky;
            top: 20px;
            height: fit-content;
        }

        .avatar {
            width: 120px; height: 120px;
            border-radius: 50%;
            border: 4px solid var(--bg-body);
            box-shadow: 0 8px 24px rgba(0,0,0,0.1);
            margin-bottom: 20px;
            object-fit: cover;
        }

        .user-name { font-size: 24px; font-weight: 700; margin-bottom: 4px; }
        .user-id { font-family: var(--font-code); color: var(--text-muted); font-size: 13px; margin-bottom: 24px; }

        .stats-grid {
            display: grid; grid-template-columns: 1fr 1fr 1fr;
            gap: 10px; margin-bottom: 24px;
        }
        .stat-item h3 { margin: 0; font-size: 18px; color: var(--text-main); }
        .stat-item p { margin: 4px 0 0; font-size: 11px; color: var(--text-muted); text-transform: uppercase; }

        .user-bio {
            font-size: 14px;
            color: var(--text-muted);
            line-height: 1.6;
            text-align: left;
            background: var(--bg-input);
            padding: 16px;
            border-radius: 12px;
        }

        /* Analysis Terminal */
        .analysis-panel {
            background: var(--bg-card);
            border: 1px solid var(--border);
            border-radius: var(--radius-lg);
            padding: 30px;
            box-shadow: var(--shadow);
            min-height: 500px;
            display: flex;
            flex-direction: column;
        }

        .panel-header {
            display: flex; justify-content: space-between; align-items: center;
            margin-bottom: 20px; padding-bottom: 15px;
            border-bottom: 1px solid var(--border);
        }
        .panel-title { font-size: 18px; font-weight: 700; display: flex; align-items: center; gap: 8px; }
        .panel-title svg { color: var(--primary); }
        .status-badge {
            font-size: 12px; padding: 4px 12px; border-radius: 20px;
            background: var(--bg-input); color: var(--text-muted);
        }
        .status-badge.active { background: var(--primary-dim); color: var(--primary); }

        /* =========================================
           RESPONSIVE DESIGN (Mobile)
           ========================================= */
        @media (max-width: 768px) {
            .app-container { padding: 10px; }
            .dashboard {
                grid-template-columns: 1fr; /* Stack vertically */
                display: flex;
                flex-direction: column;
            }
            .profile-card {
                position: static; /* No sticky on mobile */
                width: 100%;
            }
            .analysis-panel {
                min-height: 400px;
            }
            .hero-title { font-size: 32px; }
            .sidebar { width: 85%; max-width: 320px; }
            
            /* Chat mobile adjustments */
            .chat-container {
                padding-bottom: 80px; /* Space for input */
            }
            .input-area {
                padding: 10px;
            }
        }
        
        .markdown-content {
            flex: 1;
            font-size: 15px;
            line-height: 1.7;
            color: var(--text-main);
            overflow-wrap: break-word; /* Prevent long words breaking layout */
        }
        .markdown-content h1, .markdown-content h2, .markdown-content h3 { margin-top: 1.5em; }
        .markdown-content p { margin-bottom: 1em; }
        .markdown-content ul { padding-left: 20px; }
        .markdown-content strong { color: var(--primary); }
        
        /* Cursor Blink */
        .cursor::after {
            content: '▋';
            color: var(--primary);
            animation: blink 1s step-end infinite;
        }
        @keyframes blink { 50% { opacity: 0; } }

        /* =========================================
           USER CENTER / SIDEBAR
           ========================================= */
        .sidebar-overlay {
            position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 199;
            opacity: 0; pointer-events: none; transition: opacity 0.3s;
        }
        .sidebar-overlay.open { opacity: 1; pointer-events: auto; }

        .sidebar {
            position: fixed; top: 0; right: -100%;
            width: var(--sidebar-width); height: 100%;
            background: var(--bg-card);
            z-index: 200;
            transition: right 0.3s cubic-bezier(0.16, 1, 0.3, 1);
            padding: 24px;
            display: flex; flex-direction: column;
            box-shadow: -4px 0 20px rgba(0,0,0,0.1);
        }
        .sidebar.open { right: 0; }

        .sidebar-header {
            display: flex; justify-content: space-between; align-items: center;
            margin-bottom: 30px;
        }
        .sidebar-title { font-size: 20px; font-weight: 800; }

        .history-list { overflow-y: auto; flex: 1; }
        .history-item {
            padding: 16px; border-radius: 12px;
            background: var(--bg-input);
            margin-bottom: 12px;
            cursor: pointer;
            transition: transform 0.2s;
        }
        .history-item:hover { transform: translateX(-4px); }
        .h-name { font-weight: 600; font-size: 14px; margin-bottom: 4px; }
        .h-time { font-size: 11px; color: var(--text-muted); display: flex; justify-content: space-between; }
        .h-time span.tag { color: var(--primary); }

        /* =========================================
           RESPONSIVE PRESETS
           ========================================= */
        @media (max-width: 768px) {
            .dashboard { grid-template-columns: 1fr; }
            .profile-card { position: static; }
            .hero-title { font-size: 32px; }
            .sidebar { width: 85%; }
        }

        /* Loading Spinner */
        .spinner {
            width: 20px; height: 20px; border: 2px solid rgba(255,255,255,0.3); border-top-color: #fff;
            border-radius: 50%; animation: spin 0.8s linear infinite; display: none;
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        .loading .spinner { display: block; }
        .loading svg { display: none; }

        /* =========================================
           CHAT SYSTEM STYLES
           ========================================= */
        .chat-container {
            display: none;
            flex-direction: column;
            height: 100%;
            min-height: 500px;
        }
        .chat-container.active { display: flex; }

        /* Token Progress Bar */
        .token-bar-container {
            padding: 12px 16px;
            background: var(--bg-input);
            border-radius: 12px;
            margin-bottom: 16px;
        }
        .token-bar-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 8px;
            font-size: 12px;
        }
        .token-bar-header .label { color: var(--text-muted); }
        .token-bar-header .value { font-family: var(--font-code); color: var(--primary); font-weight: 600; }
        .token-bar {
            height: 6px;
            background: var(--border);
            border-radius: 3px;
            overflow: hidden;
        }
        .token-bar-fill {
            height: 100%;
            background: linear-gradient(90deg, var(--primary), #FF8C00);
            border-radius: 3px;
            transition: width 0.3s ease;
        }
        .token-bar-fill.warning { background: linear-gradient(90deg, #FF6B00, #FF3D00); }
        .token-bar-fill.danger { background: linear-gradient(90deg, #FF3D00, #D32F2F); }

        /* Chat Actions */
        .chat-actions {
            display: flex;
            gap: 8px;
            margin-bottom: 12px;
        }
        .chat-action-btn {
            padding: 6px 12px;
            font-size: 12px;
            border: 1px solid var(--border);
            border-radius: 20px;
            background: var(--bg-card);
            color: var(--text-muted);
            cursor: pointer;
            transition: all 0.2s;
            display: flex;
            align-items: center;
            gap: 4px;
        }
        .chat-action-btn:hover {
            border-color: var(--primary);
            color: var(--primary);
        }
        .chat-action-btn svg { width: 14px; height: 14px; }

        /* Messages List */
        .chat-messages {
            flex: 1;
            overflow-y: auto;
            padding: 16px;
            display: flex;
            flex-direction: column;
            gap: 16px;
            background: var(--bg-input);
            border-radius: 16px;
            margin-bottom: 16px;
        }
        .chat-message {
            max-width: 85%;
            padding: 12px 16px;
            border-radius: 16px;
            line-height: 1.6;
            animation: fadeIn 0.3s ease;
        }
        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(10px); }
            to { opacity: 1; transform: translateY(0); }
        }
        .chat-message.user {
            align-self: flex-end;
            background: var(--primary);
            color: #fff;
            border-bottom-right-radius: 4px;
        }
        .chat-message.assistant {
            align-self: flex-start;
            background: var(--bg-card);
            color: var(--text-main);
            border-bottom-left-radius: 4px;
            box-shadow: var(--shadow);
        }
        .chat-message.assistant .markdown-content { font-size: 14px; }
        .chat-message.system {
            align-self: center;
            background: var(--primary-dim);
            color: var(--primary);
            font-size: 12px;
            padding: 8px 16px;
        }
        .chat-message .msg-meta {
            font-size: 10px;
            opacity: 0.7;
            margin-top: 6px;
            text-align: right;
        }

        /* Chat Input */
        .chat-input-container {
            display: flex;
            gap: 10px;
            align-items: flex-end;
        }
        .chat-input-wrapper {
            flex: 1;
            position: relative;
        }
        .chat-input {
            width: 100%;
            min-height: 48px;
            max-height: 150px;
            padding: 12px 16px;
            padding-right: 70px;
            border: 2px solid var(--border);
            border-radius: 24px;
            background: var(--bg-card);
            color: var(--text-main);
            font-family: var(--font-main);
            font-size: 14px;
            resize: none;
            transition: border-color 0.2s;
        }
        .chat-input:focus {
            outline: none;
            border-color: var(--primary);
        }
        .chat-input-tokens {
            position: absolute;
            right: 60px;
            bottom: 14px;
            font-size: 10px;
            color: var(--text-muted);
            font-family: var(--font-code);
        }
        .chat-send-btn {
            width: 48px;
            height: 48px;
            border-radius: 50%;
            border: none;
            background: var(--primary);
            color: #fff;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: transform 0.2s, opacity 0.2s;
            flex-shrink: 0;
        }
        .chat-send-btn:hover { transform: scale(1.05); }
        .chat-send-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .chat-send-btn svg { width: 20px; height: 20px; }

    </style>
</head>
<body data-theme="light">

    <!-- Overlay & Sidebar -->
    <div class="sidebar-overlay" onclick="toggleSidebar()"></div>
    <div class="sidebar" id="userSidebar">
        <div class="sidebar-header">
            <div class="sidebar-title">历史记录</div>
            <button class="icon-btn" onclick="toggleSidebar()">
                <svg class="icon-svg" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            </button>
        </div>
        <div class="history-list" id="historyList">
            <!-- Items injected by JS -->
            <div style="text-align:center; color:var(--text-muted); padding:20px; font-size:13px;">暂无记录</div>
        </div>
    </div>

    <div class="app-container">
        <!-- Header -->
        <header>
            <div class="logo">
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>
                灵视 INSIGHT
            </div>
            <div class="header-actions">
                <button class="icon-btn" onclick="toggleTheme()" title="切换主题">
                    <!-- Sun Icon -->
                    <svg class="icon-svg icon-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>
                    <!-- Moon Icon -->
                    <svg class="icon-svg icon-moon" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
                </button>
                <button class="icon-btn" onclick="toggleSidebar()" title="用户中心">
                    <svg class="icon-svg" viewBox="0 0 24 24"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                </button>
            </div>
        </header>

        <!-- Search / Hero -->
        <section class="hero-section" id="heroSection">
            <div class="hero-title">AI 驱动的账号透视</div>
            <div class="hero-subtitle">输入快手号或作品链接，DeepSeek 核心为您深度剖析。</div>
            
            <div class="search-box">
                <input type="text" class="search-input" id="targetId" placeholder="请输入快手号 / 数字ID...">
                <button class="search-btn" onclick="startAnalysis()" id="searchBtn">
                    <svg class="icon-svg" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                    <div class="spinner"></div>
                </button>
            </div>
        </section>

        <!-- Main Dashboard -->
        <main class="dashboard" id="mainDashboard">
            
            <!-- Left: Profile Card -->
            <div class="profile-card">
                <img src="" alt="Avatar" class="avatar" id="p_avatar">
                <div class="user-name" id="p_name">--</div>
                <div class="user-id">ID: <span id="p_id">--</span></div>
                
                <div class="stats-grid">
                    <div class="stat-item">
                        <h3 id="s_fan">0</h3>
                        <p>粉丝</p>
                    </div>
                    <div class="stat-item">
                        <h3 id="s_photo">0</h3>
                        <p>作品</p>
                    </div>
                    <div class="stat-item">
                        <h3 id="s_follow">0</h3>
                        <p>关注</p>
                    </div>
                </div>

                <div class="user-bio" id="p_bio">暂无简介...</div>
            </div>

            <!-- Right: Analysis Terminal -->
            <div class="analysis-panel">
                <div class="panel-header">
                    <div class="panel-title">
                        <svg class="icon-svg" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/><path d="M5 3v4M3 5h4"/></svg>
                        深度分析报告
                    </div>
                    <div class="status-badge" id="aiStatus">等待分析...</div>
                </div>
                <!-- Markdown Content (初始分析报告) -->
                <div class="markdown-content" id="aiOutput">
                    <span style="color:var(--text-muted)">// 请在左侧输入 ID 并点击搜索以开始...</span>
                </div>

                <!-- Chat Container (对话模式) -->
                <div class="chat-container" id="chatContainer">
                    <!-- Token Progress Bar -->
                    <div class="token-bar-container">
                        <div class="token-bar-header">
                            <span class="label">📊 上下文容量</span>
                            <span class="value"><span id="tokenUsed">0</span> / <span id="tokenMax">128K</span> (<span id="tokenPercent">0</span>%)</span>
                        </div>
                        <div class="token-bar">
                            <div class="token-bar-fill" id="tokenBarFill" style="width: 0%"></div>
                        </div>
                    </div>

                    <!-- Chat Actions -->
                    <div class="chat-actions">
                        <button class="chat-action-btn" onclick="newChatSession()">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
                            新建会话
                        </button>
                        <button class="chat-action-btn" onclick="clearChat()">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                            清空对话
                        </button>
                    </div>

                    <!-- Messages List -->
                    <div class="chat-messages" id="chatMessages">
                        <!-- Messages will be injected here -->
                    </div>

                    <!-- Chat Input -->
                    <div class="chat-input-container">
                        <div class="chat-input-wrapper">
                            <textarea class="chat-input" id="chatInput" placeholder="继续提问..." rows="1" oninput="updateInputTokens()"></textarea>
                            <span class="chat-input-tokens" id="inputTokenCount">0 tokens</span>
                        </div>
                        <button class="chat-send-btn" id="chatSendBtn" onclick="sendChatMessage()">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m22 2-7 20-4-9-9-4 20-7z"/><path d="m22 2-11 11"/></svg>
                        </button>
                    </div>
                </div>
            </div>

        </main>
    </div>

    <!-- Scripts -->
    <script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
    <script>
        // ============================
        // STATE & INIT
        // ============================
        const state = {
            theme: localStorage.getItem('ks_theme') || 'light',
            history: JSON.parse(localStorage.getItem('ks_history') || '[]'),
            isAnalyzing: false,
            // 🟢 Chat System State
            chatMode: false,
            chatMessages: [],
            accountContext: null,
            tokenConfig: {
                max: 128000,
                threshold: 0.8, // 80% 触发压缩
                used: 0
            },
            isChatting: false
        };

        // Init Theme
        setTheme(state.theme);
        renderHistory();

        // ============================
        // THEME LOGIC
        // ============================
        function toggleTheme() {
            const newTheme = state.theme === 'light' ? 'cyberpunk' : 'light';
            setTheme(newTheme);
        }

        function setTheme(theme) {
            state.theme = theme;
            document.body.setAttribute('data-theme', theme);
            localStorage.setItem('ks_theme', theme);
        }

        function toggleSidebar() {
            document.querySelector('.sidebar').classList.toggle('open');
            document.querySelector('.sidebar-overlay').classList.toggle('open');
        }

        // ============================
        // ANALYSIS LOGIC
        // ============================
        async function startAnalysis() {
            if (state.isAnalyzing) return;
            
            const input = document.getElementById('targetId').value.trim();
            // Cookie logic removed from frontend, handled by backend ENV
            
            if (!input) return alert('请输入目标ID');

            const btn = document.getElementById('searchBtn');
            const dashboard = document.getElementById('mainDashboard');
            
            // UI Reset
            btn.classList.add('loading');
            state.isAnalyzing = true;
            document.getElementById('aiOutput').innerHTML = '<span class="cursor"></span>';
            document.getElementById('aiStatus').innerText = '正在获取数据...';
            document.getElementById('aiStatus').classList.add('active');

            try {
                // 1. Fetch Profile
                const profileResp = await fetch('/api/profile', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ targetId: input }) // No cookie sent
                });

                const profileResult = await profileResp.json();
                
                if (profileResult.status !== 200) {
                    throw new Error(profileResult.error || '未找到用户');
                }

                // Parse Profile Body
                let profileData;
                try {
                     const inner = JSON.parse(profileResult.data);
                     
                     // 🟢 检查 API 是否返回错误（如限流）
                     if (inner.result !== 1 && inner.result !== undefined) {
                         console.warn('[Frontend] Profile API returned error:', inner.error_msg);
                         
                         // 使用 searchUserData 备用数据
                         if (profileResult.searchUserData) {
                             console.log('[Frontend] 🔄 Using searchUserData as fallback');
                             const fallback = profileResult.searchUserData;
                             profileData = {
                                 profile: {
                                     user_id: fallback.user_id,
                                     user_name: fallback.user_name,
                                     headurl: fallback.headurl,
                                     user_text: fallback.user_text
                                 },
                                 stats: { fan: '暂无', photo: '暂无', follow: '暂无' } // 备用数据没有详细统计
                             };
                             updateProfileCard({
                                 name: fallback.user_name,
                                 id: fallback.user_id,
                                 avatar: fallback.headurl,
                                 bio: fallback.user_text,
                                 stats: { fan: 0, photo: 0, follow: 0 }
                             });
                         } else {
                             throw new Error(inner.error_msg || '获取用户信息失败');
                         }
                     } else if (inner.userProfile) {
                         // Direct Profile API format (正常响应)
                         updateProfileCard({
                             name: inner.userProfile.profile.user_name,
                             id: inner.userProfile.profile.user_id,
                             avatar: inner.userProfile.profile.headurl,
                             bio: inner.userProfile.profile.user_text,
                             stats: inner.userProfile.ownerCount
                         });
                         profileData = inner.userProfile;
                     } else if (inner.data?.visionSearchUser?.users?.[0]) {
                         // Search API format fallback
                         const user = inner.data.visionSearchUser.users[0];
                         profileData = {
                             profile: user,
                             stats: { fan: 0, photo: 0, follow: 0 }
                         };
                         updateProfileCard({
                             name: user.user_name,
                             id: user.user_id,
                             avatar: user.headurl,
                             bio: user.user_text,
                             stats: { fan: 0, photo: 0, follow: 0 }
                         });
                     } else {
                         throw new Error('数据格式无法解析');
                     }
                } catch(e) {
                     // 最后尝试使用 searchUserData
                     if (profileResult.searchUserData) {
                         console.log('[Frontend] 🔄 Exception caught, using searchUserData as fallback');
                         const fallback = profileResult.searchUserData;
                         profileData = {
                             profile: {
                                 user_id: fallback.user_id,
                                 user_name: fallback.user_name,
                                 headurl: fallback.headurl,
                                 user_text: fallback.user_text
                             },
                             stats: { fan: '暂无', photo: '暂无', follow: '暂无' }
                         };
                         updateProfileCard({
                             name: fallback.user_name,
                             id: fallback.user_id,
                             avatar: fallback.headurl,
                             bio: fallback.user_text,
                             stats: { fan: 0, photo: 0, follow: 0 }
                         });
                     } else {
                         console.error(e);
                         throw new Error('解析用户信息失败: ' + e.message);
                     }
                }

                // 🟢 保存账号上下文用于后续对话
                state.accountContext = {
                    nickname: profileData.profile.user_name,
                    userId: profileData.profile.user_id,
                    bio: profileData.profile.user_text,
                    avatar: profileData.profile.headurl,
                    stats: profileData.stats
                };
                state.tokenConfig.used = estimateTokens(JSON.stringify(state.accountContext));

                // Show Dashboard
                document.querySelector('.hero-section').style.padding = '20px 20px'; // Shrink header
                dashboard.style.display = 'grid';
                
                // Add to History
                addToHistory(profileData.profile.user_name, profileData.profile.user_id, profileData.profile.headurl);

                // 2. Start AI Stream
                document.getElementById('aiStatus').innerText = 'AI 正在思考...';
                
                // 🟢 安全获取统计数据（兼容备用数据模式）
                let statsForAI = profileData.stats || { fan: '暂无', photo: '暂无', follow: '暂无' };
                if (profileData.ownerCount) {
                    statsForAI = profileData.ownerCount;
                }
                
                const aiResp = await fetch('/api/analyze', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ 
                        profileData: {
                            nickname: profileData.profile.user_name,
                            bio: profileData.profile.user_text,
                            stats: statsForAI
                        } 
                    })
                });

                const reader = aiResp.body.getReader();
                const decoder = new TextDecoder();
                let mdText = "";
                let outputEl = document.getElementById('aiOutput');
                let buffer = ""; // 🟢 缓冲区处理跨 chunk 的不完整行

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    
                    const chunk = decoder.decode(value, { stream: true });
                    buffer += chunk;
                    
                    // 🟢 按实际换行符分割 (SSE 使用 \\n 分隔)
                    const lines = buffer.split('\\n');
                    
                    // 保留最后一个可能不完整的行
                    buffer = lines.pop() || "";
                    
                    for (const line of lines) {
                        const trimmedLine = line.trim();
                        if (!trimmedLine) continue;
                        
                        if (trimmedLine.startsWith('data: ')) {
                            const dataStr = trimmedLine.slice(6);
                            if (dataStr === '[DONE]') continue;
                            
                            try {
                                const dataObj = JSON.parse(dataStr);
                                const delta = dataObj.choices?.[0]?.delta;
                                const content = delta?.content || "";
                                
                                if (content) {
                                    mdText += content;
                                    // 🟢 实时渲染 Markdown
                                    outputEl.innerHTML = marked.parse(mdText) + '<span class="cursor"></span>';
                                    // 自动滚动到底部
                                    outputEl.scrollTop = outputEl.scrollHeight;
                                }
                            } catch (e) {
                                // 忽略解析错误的行
                                console.debug('[Stream Parse] Skipped line:', dataStr.substring(0, 50));
                            }
                        }
                    }
                }
                
                // 🟢 处理缓冲区中剩余的数据
                if (buffer.trim().startsWith('data: ')) {
                    const dataStr = buffer.trim().slice(6);
                    if (dataStr !== '[DONE]') {
                        try {
                            const dataObj = JSON.parse(dataStr);
                            const content = dataObj.choices?.[0]?.delta?.content || "";
                            if (content) {
                                mdText += content;
                                outputEl.innerHTML = marked.parse(mdText) + '<span class="cursor"></span>';
                            }
                        } catch (e) {}
                    }
                }
                
                // 🟢 最终渲染（移除游标）
                outputEl.innerHTML = marked.parse(mdText);
                
                document.getElementById('aiStatus').innerText = '分析完成';
                document.getElementById('aiStatus').classList.remove('active');
                
                // 🟢 启用聊天模式，让用户可以继续追问
                setTimeout(() => {
                    enableChatMode(mdText);
                }, 1500);

            } catch (err) {
                alert('出错了: ' + err.message);
                document.getElementById('aiStatus').innerText = '错误';
            } finally {
                btn.classList.remove('loading');
                state.isAnalyzing = false;
            }
        }

        // ============================
        // UI HELPERS
        // ============================
        function updateProfileCard(data) {
            document.getElementById('p_name').innerText = data.name;
            document.getElementById('p_id').innerText = data.id;
            document.getElementById('p_avatar').src = data.avatar;
            document.getElementById('p_bio').innerText = data.bio || '无简介';
            
            document.getElementById('s_fan').innerText = formatNum(data.stats.fan);
            document.getElementById('s_photo').innerText = formatNum(data.stats.photo);
            document.getElementById('s_follow').innerText = formatNum(data.stats.follow);
        }

        function formatNum(num) {
            if (num > 10000) return (num/10000).toFixed(1) + 'w';
            return num;
        }

        function addToHistory(name, id, avatar) {
            // Remove dupe
            state.history = state.history.filter(i => i.id !== id);
            // Add new
            state.history.unshift({ name, id, avatar, time: new Date().toLocaleTimeString() });
            // Limit 10
            if (state.history.length > 10) state.history.pop();
            
            localStorage.setItem('ks_history', JSON.stringify(state.history));
            renderHistory();
        }

        function renderHistory() {
            const container = document.getElementById('historyList');
            if (state.history.length === 0) {
                container.innerHTML = '<div style="text-align:center; color:var(--text-muted); padding:20px; font-size:13px;">暂无记录</div>';
                return;
            }
            
            container.innerHTML = state.history.map(item => \`
                <div class="history-item" onclick="loadHistory('\${item.id}')">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <img src="\${item.avatar}" style="width:30px; height:30px; border-radius:50%;">
                        <div style="flex:1;">
                            <div class="h-name">\${item.name}</div>
                            <div class="h-time">
                                <span>ID: \${item.id}</span>
                                <span class="tag">\${item.time}</span>
                            </div>
                        </div>
                    </div>
                </div>
            \`).join('');
        }

        function loadHistory(id) {
            document.getElementById('targetId').value = id;
            toggleSidebar();
            startAnalysis();
        }

        // ============================
        // CHAT SYSTEM LOGIC
        // ============================
        
        // 估算 Token 数量（前端版本）
        function estimateTokens(text) {
            if (!text) return 0;
            const chineseChars = (text.match(/[\u4e00-\u9fff]/g) || []).length;
            const otherChars = text.length - chineseChars;
            return Math.ceil(chineseChars * 2 + otherChars * 0.75);
        }

        // 更新输入框 Token 计数
        function updateInputTokens() {
            const input = document.getElementById('chatInput');
            const tokens = estimateTokens(input.value);
            document.getElementById('inputTokenCount').innerText = tokens + ' tokens';
            
            // 自动调整高度
            input.style.height = 'auto';
            input.style.height = Math.min(input.scrollHeight, 150) + 'px';
        }

        // 更新 Token 进度条
        function updateTokenBar() {
            const { used, max } = state.tokenConfig;
            const percent = Math.round((used / max) * 100);
            
            document.getElementById('tokenUsed').innerText = (used / 1000).toFixed(1) + 'K';
            document.getElementById('tokenPercent').innerText = percent;
            
            const fill = document.getElementById('tokenBarFill');
            fill.style.width = percent + '%';
            fill.className = 'token-bar-fill';
            if (percent >= 80) fill.classList.add('warning');
            if (percent >= 95) fill.classList.add('danger');
        }

        // 切换到聊天模式
        function enableChatMode(initialReport) {
            state.chatMode = true;
            document.getElementById('aiOutput').style.display = 'none'; // Hide the original streaming output to avoid dupe
            document.getElementById('chatContainer').classList.add('active');
            
            // 初始化系统消息 - 使用生成的报告作为第一条消息
            if (state.chatMessages.length === 0 && initialReport) {
                // Add to internal state
                state.chatMessages.push({ role: 'assistant', content: initialReport });
                // Add to UI
                addMessage('assistant', initialReport);
            } else if (state.chatMessages.length === 0) {
                addSystemMessage('📊 分析报告已生成。您可以继续提问深入了解该账号。');
            }
            updateTokenBar();
        }

        // 添加系统消息
        function addSystemMessage(text) {
            const container = document.getElementById('chatMessages');
            const msgEl = document.createElement('div');
            msgEl.className = 'chat-message system';
            msgEl.innerText = text;
            container.appendChild(msgEl);
            container.scrollTop = container.scrollHeight;
        }

        // 添加消息到界面
        function addMessage(role, content, tokens = 0) {
            const container = document.getElementById('chatMessages');
            const msgEl = document.createElement('div');
            msgEl.className = 'chat-message ' + role;
            
            if (role === 'assistant') {
                msgEl.innerHTML = '<div class="markdown-content">' + marked.parse(content) + '</div>';
            } else {
                msgEl.innerText = content;
            }
            
            if (tokens > 0) {
                const meta = document.createElement('div');
                meta.className = 'msg-meta';
                meta.innerText = tokens + ' tokens';
                msgEl.appendChild(meta);
            }
            
            container.appendChild(msgEl);
            container.scrollTop = container.scrollHeight;
            return msgEl;
        }

        // 发送聊天消息
        async function sendChatMessage() {
            if (state.isChatting) return;
            
            const input = document.getElementById('chatInput');
            const text = input.value.trim();
            if (!text) return;
            
            const userTokens = estimateTokens(text);
            
            // 添加用户消息
            state.chatMessages.push({ role: 'user', content: text });
            addMessage('user', text, userTokens);
            
            // 更新 Token 计数
            state.tokenConfig.used += userTokens;
            updateTokenBar();
            
            // 清空输入框
            input.value = '';
            updateInputTokens();
            
            // 检查是否需要压缩
            const usagePercent = state.tokenConfig.used / state.tokenConfig.max;
            if (usagePercent >= state.tokenConfig.threshold) {
                await compressContext();
            }
            
            // 开始聊天
            state.isChatting = true;
            document.getElementById('chatSendBtn').disabled = true;
            document.getElementById('aiStatus').innerText = 'AI 思考中...';
            document.getElementById('aiStatus').classList.add('active');
            
            try {
                const response = await fetch('/api/chat', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        messages: state.chatMessages,
                        accountContext: state.accountContext,
                        maxTokens: ***REDACTED***
                    })
                });
                
                // 创建 AI 消息占位符
                const aiMsgEl = addMessage('assistant', '');
                const contentEl = aiMsgEl.querySelector('.markdown-content');
                
                // 流式读取
                const reader = response.body.getReader();
                const decoder = new TextDecoder();
                let buffer = '';
                let aiText = '';
                
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    
                    buffer += decoder.decode(value, { stream: true });
                    const lines = buffer.split('\\n');
                    buffer = lines.pop() || '';
                    
                    for (const line of lines) {
                        const trimmed = line.trim();
                        if (!trimmed || !trimmed.startsWith('data: ')) continue;
                        
                        const dataStr = trimmed.slice(6);
                        if (dataStr === '[DONE]') continue;
                        
                        try {
                            const data = JSON.parse(dataStr);
                            
                            // 处理 Token 信息
                            if (data.type === 'token_info') {
                                state.tokenConfig.used = data.used;
                                updateTokenBar();
                                continue;
                            }
                            
                            // 处理内容
                            const content = data.choices?.[0]?.delta?.content || '';
                            if (content) {
                                aiText += content;
                                contentEl.innerHTML = marked.parse(aiText);
                                document.getElementById('chatMessages').scrollTop = 
                                    document.getElementById('chatMessages').scrollHeight;
                            }
                        } catch (e) {}
                    }
                }
                
                // 保存 AI 消息
                const aiTokens = estimateTokens(aiText);
                state.chatMessages.push({ role: 'assistant', content: aiText });
                state.tokenConfig.used += aiTokens;
                updateTokenBar();
                
                // 添加 Token 元信息
                const meta = document.createElement('div');
                meta.className = 'msg-meta';
                meta.innerText = aiTokens + ' tokens';
                aiMsgEl.appendChild(meta);
                
                document.getElementById('aiStatus').innerText = '对话中';
                
            } catch (err) {
                addSystemMessage('❌ 发送失败: ' + err.message);
            } finally {
                state.isChatting = false;
                document.getElementById('chatSendBtn').disabled = false;
                document.getElementById('aiStatus').classList.remove('active');
            }
        }

        // 压缩上下文
        async function compressContext() {
            addSystemMessage('⏳ 上下文接近上限，正在压缩历史对话...');
            
            try {
                const response = await fetch('/api/compress', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        messages: state.chatMessages,
                        accountContext: state.accountContext
                    })
                });
                
                const result = await response.json();
                
                // 用摘要替换历史消息
                state.chatMessages = [
                    { role: 'system', content: '【历史对话摘要】\\n' + result.summary }
                ];
                state.tokenConfig.used = result.tokens;
                updateTokenBar();
                
                addSystemMessage('✅ 上下文已压缩，释放了大量空间！');
                
            } catch (err) {
                addSystemMessage('❌ 压缩失败: ' + err.message);
            }
        }

        // 新建会话
        function newChatSession() {
            if (!confirm('确定要新建会话吗？当前对话将被清空。')) return;
            
            state.chatMessages = [];
            state.tokenConfig.used = estimateTokens(JSON.stringify(state.accountContext));
            
            document.getElementById('chatMessages').innerHTML = '';
            addSystemMessage('🆕 新会话已创建。账号上下文已保留，您可以继续提问。');
            updateTokenBar();
        }

        // 清空对话
        function clearChat() {
            if (!confirm('确定要清空对话吗？')) return;
            
            state.chatMessages = [];
            state.tokenConfig.used = estimateTokens(JSON.stringify(state.accountContext));
            
            document.getElementById('chatMessages').innerHTML = '';
            addSystemMessage('🗑️ 对话已清空。');
            updateTokenBar();
        }

        // 键盘快捷键：Enter 发送，Shift+Enter 换行
        document.addEventListener('DOMContentLoaded', () => {
            const chatInput = document.getElementById('chatInput');
            if (chatInput) {
                chatInput.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendChatMessage();
                    }
                });
            }
        });

    </script>
</body>
</html>`;
