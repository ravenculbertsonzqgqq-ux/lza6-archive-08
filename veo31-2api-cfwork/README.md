# 大家可以自行转换一下思路，这边由于是要绕过CF的50次子请求才搞这样轮询的，其实有更好的轮询

> https://veo31.ai/

## 使用效果：

https://github.com/user-attachments/assets/1eee23e1-bd4d-490f-b46c-10356f01d4ba

# 🚀 Veo31-2API (Cloudflare Worker 单文件全功能版)

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Platform](https://img.shields.io/badge/Platform-Cloudflare%20Workers-orange.svg)](https://workers.cloudflare.com/)
[![Version](https://img.shields.io/badge/Version-1.0.4-green.svg)](https://github.com/lza6/veo31-2api-cfwork)
[![Author](https://img.shields.io/badge/Author-Chief%20AI%20Officer-purple.svg)](https://github.com/lza6)

> **"技术不仅仅是代码的堆砌，更是打破壁垒、连接想象力的桥梁。"** 🌌

欢迎来到 **Veo31-2API** 的世界！这是一个基于 Cloudflare Workers 的**单文件**解决方案，旨在将高端的视频生成能力（Veo/Sora 类模型）转化为通用的 API 接口和极简的 Web 界面。

无论你是想在 LobeChat 中与 AI 畅聊生成视频，还是想在浏览器中一键"图生视频"，本项目都能以**零成本、无服务器**的方式满足你。

---

## 📖 目录

1.  [🌟 项目核心价值与哲学](#-项目核心价值与哲学)
2.  [✨ 核心特性](#-核心特性)
3.  [🧠 技术原理与架构解密](#-技术原理与架构解密)
4.  [🛠️ 懒人部署教程](#️-懒人部署教程)
5.  [🎮 使用指南](#-使用指南)
6.  [📂 项目结构与文件说明](#-项目结构与文件说明)
7.  [📊 技术评级与优缺点分析](#-技术评级与优缺点分析)
8.  [🔮 未来展望与待办清单](#-未来展望与待办清单)
9.  [📜 开源协议](#-开源协议)

---

## 🌟 项目核心价值与哲学

在 AI 爆发的时代，**算力**和**接口限制**往往是阻碍创意的两座大山。Cloudflare Workers 虽然免费且强大，但其 **50 次子请求 (Subrequests)** 的限制让许多长耗时任务（如视频生成）望而却步。

**Veo31-2API 的诞生，就是为了优雅地"欺骗"时间和限制。**

*   **对普通用户**：它是一个无需购买服务器、无需懂 Linux 命令，复制粘贴即可拥有的"视频生成神器"。
*   **对开发者**：它是一个展示如何通过**双模轮询架构**在 Serverless 环境下突破超长任务限制的教科书级案例。
*   **价值观**：我们相信技术应普惠大众。通过开源，我们希望你不仅能用它，更能通过阅读代码感到"原来我也行"，激发你的动手能力和开源精神。💪

---

## ✨ 核心特性

### 1. ⚡️ 终极架构：双模轮询
这是本项目的**灵魂**。为了解决 Cloudflare 50 次请求限制：
*   **🌐 WebUI 模式**：采用**客户端轮询**。Worker 只负责提交任务，浏览器接管进度查询。**理论上支持无限时长的视频生成**，彻底绕过 CF 限制。
*   **🔌 API 模式**：采用**自适应后端轮询**。针对 LobeChat/NextChat 等无法修改前端的场景，Worker 内部使用智能算法（3s → 6s → 20s）动态调整查询频率，在 50 次机会内覆盖尽可能长的时间。

### 2. 🎨 完整且优雅的 WebUI
*   **🚀 内置驾驶舱**：无需部署前端，Worker 直接返回 HTML。
*   **🖼️ 图生视频**：支持上传图片作为参考，自动代理上传请求。
*   **📊 实时反馈**：进度条、状态文本、视频预览、一键下载。
*   **🌙 暗黑模式**：极客风 UI，护眼且专业。

### 3. 🔌 极致兼容性
*   **🔗 OpenAI 格式**：完全兼容 `/v1/chat/completions` 接口。
*   **🔄 生态支持**：完美接入 LobeChat, NextChat, ComfyUI, LangChain 等主流工具。

---

## 🧠 技术原理与架构解密

如果你是开发者或 AI 爱好者，这一节是为你准备的**技术蓝图**。

### 🏗️ 系统架构

```mermaid
flowchart TD
    A[🎮 用户/客户端] --> B{🌐 Cloudflare Worker}
    
    B --> C[📡 上游 Veo31 API]
    C --> D[🆔 返回 TaskID]
    
    subgraph G1 [🖥️ WebUI 模式 - 客户端轮询]
        E[📝 提交生成任务] --> F[⏳ 返回 TaskID 给浏览器]
        F --> G[🔄 浏览器循环查询状态]
        G --> H[✅ 获取视频结果]
    end
    
    subgraph G2 [🔌 API 模式 - 后端轮询]
        I[💬 接收聊天请求] --> J[⚡ 智能轮询算法<br/>3s→6s→20s]
        J --> K[🔄 内部状态查询]
        K --> L[📹 流式返回视频链接]
    end
    
    D --> E
    D --> J
    
    style A fill:#e1f5fe
    style B fill:#f3e5f5
    style C fill:#fff3e0
    style G1 fill:#e8f5e8
    style G2 fill:#fff8e1
```

### 🧪 关键技术点

1.  **⚡ Serverless JavaScript (ES Modules)**:
    *   运行在 V8 隔离环境中，毫秒级启动。
    *   **关键变量 `ctx.waitUntil`**: 用于处理非阻塞任务，但在本项目中，我们主要利用 `await` 保持连接以兼容流式输出。

2.  **🎯 自适应等待算法**:
    *   *灵感来源*: 参考了分布式系统中常见的退避算法 (Backoff Strategy)。
    *   *核心逻辑*:
        *   `0-30秒`: 每 3 秒查询一次 (快速响应短任务/失败情况)
        *   `30-120秒`: 每 6 秒查询一次
        *   `120秒以上`: 每 20 秒查询一次 (长尾等待)
    *   *设计目标*: 将有限的 50 次请求机会，均匀分布在 15 分钟的时间轴上。

3.  **📡 SSE (Server-Sent Events)**:
    *   用于实现打字机效果。我们模拟了 OpenAI 的流式格式，让聊天软件以为自己在和 GPT 对话，实际上是在等待视频生成。

4.  **🌍 CORS (跨域资源共享)**:
    *   手动处理 `OPTIONS` 预检请求，确保 WebUI 可以跨域调用 API。

---

## 🛠️ 懒人部署教程

新手看这里！只需 3 步，拥有你的专属视频生成器。

### 第一步：准备工作
1.  📝 注册一个 [Cloudflare](https://dash.cloudflare.com/) 账号
2.  🔑 获取你的上游 API Key (Veo31 的 Key，或者你自己搭建的后端 Key)

### 第二步：创建 Worker
1.  🖥️ 登录 Cloudflare 面板，点击左侧 **Workers & Pages**
2.  🆕 点击 **Create Application** → **Create Worker**
3.  🚀 点击 **Deploy** (先随便部署一个)
4.  ✏️ 点击 **Edit code** 进入代码编辑器

### 第三步：注入灵魂 (复制粘贴)
1.  📋 打开本仓库的 `worker.js` 文件（或者直接复制你手中的代码）
2.  🗑️ **全选** Cloudflare 编辑器里的代码，**删除**，然后**粘贴**我们的代码
3.  ⚙️ **修改配置** (可选，推荐用环境变量):
    *   在代码顶部的 `CONFIG` 区域，你可以看到 `API_MASTER_KEY`。你可以直接改代码，也可以在 Worker 的 `Settings` → `Variables` 中添加 `API_MASTER_KEY`
4.  📤 点击右上角 **Deploy**

🎉 **大功告成！** 点击 Worker 的 URL (例如 `https://xxx.workers.dev`)，你就能看到漂亮的驾驶舱界面了！

---

## 🎮 使用指南

### 场景一：开发者驾驶舱 (WebUI)
*   **🌐 访问**: 直接浏览器打开 Worker 网址
*   **🛠️ 操作流程**:
    1.  🔑 输入 API Key (如果代码里没写死)
    2.  🤖 选择模型 (Sora-2 等)
    3.  🖼️ (可选) 点击上传区域上传图片，进行"图生视频"
    4.  ✍️ 输入提示词，点击"开始生成"
    5.  ⏳ **关掉页面也没事**（只要你记住了 TaskID），或者留着页面看进度条跑满

### 场景二：LobeChat / NextChat (API 调用)
*   **🔗 接口地址**: `https://你的worker域名/v1/chat/completions`
*   **🔑 API Key**: 你设置的 `API_MASTER_KEY`
*   **🤖 模型名称**: `sora-2-text-to-video` (手动输入)
*   **💬 使用**: 像聊天一样发送"一只在海边奔跑的柯基"，AI 会回复"正在提交任务..."，稍等片刻，视频链接就会自动显示出来

---

## 📂 项目结构与文件说明

为了方便理解，以下是项目的逻辑结构（虽然物理上只有一个文件）：

```text
veo31-2api/
├── worker.js                # [核心] 所有逻辑都在这里
│   ├── CONFIG               # 配置常量 (版本、Key、上游地址)
│   ├── fetch()              # 主入口路由分发
│   ├── handleUI()           # 返回 HTML/CSS/JS 构成的 WebUI
│   ├── handleChat()         # 处理流式对话 (API模式核心)
│   ├── handleStatus()       # 处理状态查询 (WebUI模式核心)
│   ├── performGeneration()  # 任务执行器 (含自适应轮询算法)
│   └── ...辅助函数           # CORS, SSE 封装等
├── README.md                # 说明文档
└── LICENSE                  # Apache 2.0 协议
```

---

## 📊 技术评级与优缺点分析

| 维度 | 评级 (1-5⭐) | 说明 |
| :--- | :---: | :--- |
| **🚀 部署便捷性** | ⭐⭐⭐⭐⭐ | 复制粘贴即用，无依赖，零环境配置 |
| **🎨 UI/UX 体验** | ⭐⭐⭐⭐ | 暗黑极简风，进度反馈直观，但受限于单文件，交互逻辑较简单 |
| **💻 代码质量** | ⭐⭐⭐⭐ | 模块化清晰，注释详尽，使用了现代 ES6+ 语法 |
| **🛡️ 稳定性** | ⭐⭐⭐⭐ | 双模轮询极大提高了成功率，但仍依赖上游 API 的稳定性 |
| **🔧 扩展性** | ⭐⭐⭐ | 适合轻量级修改。若要增加数据库等复杂功能，建议迁移至 Next.js |

### ✅ 优势
1.  **💰 免费**：利用 CF 免费额度，个人使用绰绰有余
2.  **⏰ 抗超时**：WebUI 模式彻底解决了 Serverless 函数执行时间短的问题
3.  **🔄 多模态**：同时支持文生视频和图生视频

### ❌ 局限
1.  **🔢 子请求限制**：在 API 模式下，如果视频生成超过 15 分钟且轮询过于频繁，仍可能触发 CF 限制（虽然算法已尽量避免）
2.  **💾 无持久化**：没有数据库，刷新页面后历史记录会丢失（WebUI 端）

---

## 🔮 未来展望与待办清单

虽然目前版本已经很棒，但我们追求完美。以下是留给后来者（或者未来的我）的改进空间：

### 🚧 待实现功能
- [ ] **👥 多用户鉴权系统**: 目前是单 Key 模式，未来可接入 KV 存储实现多用户 Key 管理
- [ ] **📚 历史记录回溯**: 利用 Cloudflare D1 数据库存储生成的视频历史
- [ ] **🤖 更多模型支持**: 扩展 Runway, Pika 等其他上游接口
- [ ] **🔔 Webhook 回调**: 让上游主动通知 Worker，彻底废除轮询机制（需要上游支持）

### 🛠️ 开发者扩展指南
如果你想定制这个项目：
1.  **🎨 修改 UI**: 搜索 `handleUI` 函数，里面的 HTML 字符串就是界面，随便改
2.  **⚙️ 修改轮询策略**: 搜索 `performGeneration` 函数，调整 `waitTime` 的逻辑
3.  **🔌 增加新接口**: 在 `fetch` 函数的 `if/else` 路由中添加新的路径判断

---

## 📜 开源协议

本项目采用 **Apache License 2.0** 协议开源。

这意味着你可以：
*   ✅ 商业使用
*   ✅ 修改代码
*   ✅ 分发副本
*   ✅ 私有使用

但你必须：
*   ℹ️ 保留版权声明和许可证副本
*   ℹ️ 如果修改了文件，需要说明修改

---

### 👨‍💻 致谢与互动

如果你觉得这个项目对你有帮助，请给仓库点个 **Star** ⭐️！你的支持是我持续更新的动力。

如果你发现了 Bug 或有更好的想法，欢迎提 **Issue** 或 **Pull Request**。让我们一起构建更开放、更自由的 AI 世界！

> *项目地址: [https://github.com/lza6/veo31-2api-cfwork](https://github.com/lza6/veo31-2api-cfwork)*

---
*用心创造 ❤️ by Chief AI Officer & Veo31 Team*
