<a href="https://github.com/lza6/OpenWebUI-Slicer/releases/download/1.0/OpenWebUI-Slicer.exe" download style="background-color:#4CAF50; color:white; padding:10px 20px; text-decoration:none; border-radius:5px; display:inline-block;">
📥 一键下载 OpenWebUI-Slicer.exe
</a>

## 先行查看基本使用教程（图片教程）
<<img width="1502" height="1248" alt="1dfcfd12d7f0e43baf93f8825060f5db" src="https://github.com/user-attachments/assets/97cdb18b-1c70-4331-a84a-c3706520e71d" />
<img width="2546" height="1226" alt="1b68877db8c9aa86ea0639e077a0019e" src="https://github.com/user-attachments/assets/222f77ab-c925-4dc9-917a-ea8d45970a80" />
#### 最终结果：
<img width="750" height="1271" alt="aa3ab3636ecb3414c51e754077322199" src="https://github.com/user-attachments/assets/f9aa9207-3b31-4114-8f61-2b17d7844229" />



# 🔪 OpenWebUI-Slicer（Open Web UI 记忆注入切片器）

> **"微创手术处理巨型文档，让AI的记忆流畅无阻"**

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Python](https://img.shields.io/badge/Python-3.8%2B-yellow.svg)](https://www.python.org/)
[![GUI](https://img.shields.io/badge/GUI-Tkinter%20%7C%20TkinterDnD2-green.svg)](https://docs.python.org/3/library/tkinter.html)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey.svg)]()

**仓库地址**: [https://github.com/lza6/OpenWebUI-Slicer](https://github.com/lza6/OpenWebUI-Slicer)

---

## 📖 目录

1. [项目背景](#-项目背景)
2. [解决的问题](#-解决的问题)
3. [功能亮点](#-功能亮点)
4. [快速开始](#-快速开始)
5. [详细使用指南](#-详细使用指南)
6. [系统架构](#-系统架构)
7. [技术实现](#-技术实现)
8. [优缺点分析](#-优缺点分析)
9. [开发与贡献](#-开发与贡献)
10. [开源精神](#-开源精神)

---

## 🧘 项目背景

在AI知识管理领域，Open Web UI是一款优秀的开源界面，但当我们尝试导入大规模文档（如数十万字的长篇文献）时，浏览器往往因渲染压力过大而卡顿甚至崩溃。

**OpenWebUI-Slicer** 的诞生源于一个简单而深刻的理念：**"分而治之" (Divide and Conquer)**。

就像外科医生通过微创手术解决复杂问题，本工具将庞大的知识库智能地切割成浏览器和AI都能舒适处理的"薄片"，然后通过精心设计的对话结构，将这些片段重新组织成连贯的知识记忆。

这不仅是一个技术工具，更是一种**"让技术适应物理限制与人性需求"**的哲学实践。我们希望通过这个项目证明：**即使是最基础的Python脚本，只要逻辑完备，也能解决实际生产中的痛点。**

---

## 🎯 解决的问题

### 🔴 痛点识别
1. **浏览器崩溃风险**：单条消息超过200KB（约10万字）会导致Open Web UI渲染阻塞，从卡顿到白屏
2. **上下文丢失**：超出模型上下文窗口的内容会被自动截断
3. **管理混乱**：导入的历史记录缺乏分类标签，难以在海量对话中快速定位
4. **媒体支持不足**：标准文本导入无法保留图片等多媒体信息

### 🟢 解决方案
1. **智能切片算法**：自动将长文本按可配置阈值（默认1.5万字）分割为多轮对话
2. **流式对话模拟**：模拟人类分批发送信息的过程，减轻前端渲染压力
3. **元数据增强**：自动添加标题和标签，实现导入即分类
4. **多模态支持**：支持图片拖拽，自动转换为Base64编码嵌入对话

---

## ✨ 功能亮点

* **⚡ 零依赖部署**：提供独立可执行文件，无需安装Python环境
* **🖱️ 拖拽式交互**：支持.txt、无后缀文件及图片的直接拖拽处理
* **🧠 智能防卡死**：多线程处理大文件，界面操作始终流畅
* **🏷️ 标签化管理**：自定义标签系统，知识管理井井有条
* **🖼️ 视觉完整性**：图片无损转换Base64，无需外部图床
* **📊 实时统计面板**：即时显示字符数、预估Token量和切片数量

---

## 🚀 快速开始

### Windows用户
1. **下载**：访问[Release页面](https://github.com/lza6/OpenWebUI-Slicer/releases)下载最新版`OpenWebUI-Slicer.exe`
2. **运行**：双击执行文件（若遇安全警告，选择"更多信息"→"仍要运行"）
3. **开始使用**：界面启动后即可拖拽文件进行处理

### 开发者安装
```bash
# 克隆仓库
git clone https://github.com/lza6/OpenWebUI-Slicer.git
cd OpenWebUI-Slicer

# 安装依赖
pip install tkinterdnd2

# 运行程序
python OpenWebUI_Importer_Ultimate.py
```

---

## 📖 详细使用指南

### 第一步：基础配置
1. **设置标题**：为对话设置描述性标题，如"2024年度财务报告分析"
2. **添加标签**：输入逗号分隔的标签，如`work,finance`，导入后可在Open Web UI侧边栏筛选
3. **调整切片阈值**：根据文档长度调整，推荐保持15000-20000字符范围

### 第二步：内容导入
- **文本文件**：直接将.txt或无后缀文件拖入窗口
- **图片文件**：支持.jpg/.png等格式拖拽
- **混合导入**：可同时拖拽文本和图片，系统会自动组合

### 第三步：生成对话
1. 点击**"⬇️ 添加对话（自动切片）⬇️"**按钮
2. 观察右侧列表，系统会自动生成切片结果
3. 可随时通过"删除选中行"按钮调整对话结构

### 第四步：导出与导入
1. 点击**"🚀 开始转换并保存"**按钮
2. 选择保存位置，生成标准JSON文件
3. 在Open Web UI中：设置→导入对话→选择JSON文件
4. 在历史记录中查看导入结果，标签已自动生效

---

## 🏗️ 系统架构

### 📊 架构图

```mermaid
graph TB
    A[用户交互层] --> B[文件处理引擎]
    B --> C{文件类型判断}
    C -->|文本文件| D[编码检测与读取]
    C -->|图片文件| E[Base64编码转换]
    C -->|其他类型| F[格式警告提示]
    
    D --> G[文本缓冲区]
    E --> H[图片缓冲区]
    
    G --> I{长度检查}
    I -->|超过阈值| J[智能切片算法]
    I -->|未超阈值| K[直接处理]
    
    J --> L[对话结构生成器]
    K --> L
    
    H --> M[多媒体整合器]
    L --> N[JSON序列化器]
    M --> N
    
    N --> O[文件写入器]
    O --> P[完成导出]
    
    style A fill:#e1f5fe,stroke:#01579b,stroke-width:2px
    style B fill:#f3e5f5,stroke:#4a148c,stroke-width:2px
    style J fill:#e8f5e8,stroke:#1b5e20,stroke-width:2px
    style N fill:#fff3e0,stroke:#e65100,stroke-width:2px
    
    classDef button fill:#4CAF50,stroke:#388E3C,stroke-width:2px,color:white
    classDef icon fill:#2196F3,stroke:#1976D2,stroke-width:2px,color:white
    classDef warning fill:#FF9800,stroke:#F57C00,stroke-width:2px,color:white
    
    class A button
    class P button
    class F warning
    class E icon
```

### 📁 项目结构
```
OpenWebUI-Slicer/
├── dist/                           # 发布目录
│   └── OpenWebUI-Slicer.exe       # Windows可执行文件
├── src/                           # 源代码目录
│   ├── OpenWebUI_Importer_Ultimate.py  # 主程序
│   ├── icon.ico                   # 应用程序图标
│   └── resources/                 # 资源文件
├── docs/                          # 文档目录
│   └── screenshots/               # 截图
├── tests/                         # 测试文件
├── requirements.txt               # Python依赖
└── README.md                     # 说明文档
```

### 🔧 技术栈评估

| 技术组件 | 用途 | 复杂度 | 学习资源 |
|---------|------|--------|----------|
| **Python 3.8+** | 核心编程语言 | ★★☆☆☆ | Python官方文档 |
| **Tkinter** | 原生GUI框架 | ★★★☆☆ | Tkinter教程 |
| **TkinterDnD2** | 文件拖拽支持 | ★★★★☆ | PyPI项目页 |
| **JSON序列化** | 数据格式化 | ★★☆☆☆ | Python标准库 |
| **多线程编程** | 防界面卡死 | ★★★★☆ | Python threading模块 |
| **Base64编码** | 图片处理 | ★★★☆☆ | Python base64模块 |

---

## 🔬 技术实现

### 1. 防卡死机制（多线程架构）
```python
def start_export_thread(self):
    """启动导出线程，避免界面阻塞"""
    self.btn_export.config(state="disabled")
    t = threading.Thread(target=self.generate_json, args=(save_path,))
    t.start()
```

**技术原理**：GUI应用通常只有一个主线程负责界面渲染。当执行耗时操作（如处理大文件）时，主线程会被阻塞，导致界面"未响应"。通过创建独立的子线程处理导出任务，主线程可以继续响应用户操作，实现流畅体验。

### 2. 图片编码转换
```python
def process_image(self, path):
    """将图片转换为Open Web UI兼容的Base64格式"""
    with open(path, "rb") as image_file:
        encoded_string = base64.b64encode(image_file.read()).decode('utf-8')
        mime_type, _ = mimetypes.guess_type(path)
        image_uri = f"data:{mime_type};base64,{encoded_string}"
```

**技术原理**：Base64编码将二进制图片数据转换为ASCII字符串，使其能够安全地嵌入JSON文本中。虽然体积增加约33%，但实现了真正的本地化存储，无需依赖外部图床。

### 3. 智能切片算法
```python
def process_and_add_turn(self):
    """核心切片逻辑：将长文本分割为多个对话轮次"""
    total_length = len(raw_text)
    if total_length <= chunk_size:
        # 短文本直接处理
        self.add_single_turn_to_list(raw_text, self.current_images, ai_response_template)
    else:
        # 长文本切片处理
        parts = [raw_text[i:i+chunk_size] for i in range(0, total_length, chunk_size)]
        for idx, part_content in enumerate(parts):
            # 构建分片提示和响应
            if total_parts > 1:
                prefix = f"【系统提示：正在分段发送长文档，这是第 {idx+1}/{total_parts} 部分】\n\n"
                user_msg = prefix + part_content
```

**技术原理**：通过计算文本长度并与阈值比较，决定是否需要切片。切片时保持语义相对完整，并为每个分片添加系统提示，确保AI能够理解文档的结构关系。

### 4. Open Web UI数据协议
工具生成的JSON严格遵循Open Web UI导入格式：
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "title": "文档标题",
  "tags": ["tag1", "tag2"],
  "messages": [
    {
      "id": "消息ID",
      "role": "user",
      "content": "用户消息内容",
      "timestamp": 1630000000
    },
    {
      "id": "消息ID",
      "role": "assistant", 
      "content": "助手回复内容",
      "timestamp": 1630000001
    }
  ]
}
```

---

## ⚖️ 优缺点分析

### ✅ 优势

1. **极致轻量**：原生Python GUI，无Electron等框架的臃肿问题
2. **完全本地**：数据处理全程离线，保障隐私安全
3. **高度兼容**：输出标准JSON格式，兼容Open Web UI各版本
4. **教育价值**：代码结构清晰，是GUI开发与数据处理的优质教学案例

### ❌ 局限性与未来规划

1. **界面美观度**：Tkinter原生界面相对简陋
   - **规划**：迁移至CustomTkinter实现现代化UI
   
2. **媒体支持有限**：目前不支持视频和音频
   - **技术难点**：JSON不适合嵌入大型媒体文件
   - **规划**：开发"媒体转文字"插件，提取关键信息

3. **PDF原生支持**：需要用户预先转换为文本
   - **规划**：集成PyPDF2库，实现PDF直接解析

4. **批量处理优化**：大量文件处理时内存管理可优化
   - **规划**：实现流式处理和进度保存功能

---

## 🛠️ 开发与贡献

### 开发环境搭建
```bash
# 1. 克隆仓库
git clone https://github.com/lza6/OpenWebUI-Slicer.git

# 2. 创建虚拟环境
python -m venv venv
source venv/bin/activate  # Linux/macOS
# 或 venv\Scripts\activate  # Windows

# 3. 安装依赖
pip install -r requirements.txt

# 4. 运行开发版
python src/OpenWebUI_Importer_Ultimate.py
```

### 贡献方向

欢迎通过以下方式为项目贡献力量：

1. **功能扩展**：
   - OCR集成：使用Tesseract识别图片文字
   - RAG预处理：调用大模型API生成段落摘要
   - 多语言界面：支持国际化

2. **代码优化**：
   - 重构核心算法提升性能
   - 增强错误处理和日志系统
   - 编写单元测试

3. **文档改进**：
   - 完善API文档
   - 添加使用教程视频
   - 翻译多语言文档

### 提交指南
1. Fork本仓库
2. 创建功能分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 开启Pull Request

---

## ❤️ 开源精神

在开发这个工具的过程中，我深刻体会到**"工具的价值在于解决实际问题"**的理念。我们不需要最复杂的技术栈，不需要最时髦的框架，只要能真正解决用户的痛点，代码就具有价值。

这个切片器虽然小巧，但它代表了一种务实的技术态度：**用简单的方案解决复杂的问题**。

希望这个工具能帮助你构建更高效的知识管理系统，如果你觉得它有用，请为这个仓库点亮⭐**Star**，这是对开源作者最好的鼓励！

> **"代码可以简洁，但解决问题的思路要深刻。"**
> 愿你的每一次知识注入都流畅无阻，愿你的AI助手永远理解完整上下文。

---

## 📞 支持与反馈

- **问题反馈**：[GitHub Issues](https://github.com/lza6/OpenWebUI-Slicer/issues)
- **功能建议**：[Discussions](https://github.com/lza6/OpenWebUI-Slicer/discussions)
- **联系作者**：通过GitHub个人主页联系

## 📄 许可证

本项目基于 Apache License 2.0 许可证开源，详见 [LICENSE](LICENSE) 文件。

---

*最后更新：2025年12月14日 00:58:50*  
*工具版本：v1.2.0*  
*Open Web UI兼容版本：v0.5.0+*

---

## 🌟 星级功能路线图

```mermaid
timeline
    title OpenWebUI-Slicer 开发路线图
    section 2024 Q2
        智能切片算法 : 核心功能完成
        图片支持 : Base64嵌入实现
        多线程导出 : 防界面卡死
    section 2024 Q3
        PDF直接解析 : 集成PyPDF2
        批量处理优化 : 内存管理改进
        UI现代化 : CustomTkinter迁移
    section 2024 Q4
        OCR集成 : 图片文字识别
        RAG预处理 : 自动摘要生成
        插件系统 : 扩展架构设计
    section 2025 Q1
        云同步 : 多设备配置同步
        API服务 : 提供Web接口
        企业功能 : 团队协作支持
```

---

**感谢使用OpenWebUI-Slicer！如果本工具帮助到了你，请考虑：**

1. ⭐ **Star本仓库** - 让更多人看到这个项目
2. 🐛 **报告问题** - 帮助改进工具质量  
3. 💡 **分享创意** - 共同规划功能发展
4. 🔧 **贡献代码** - 一起打造更好的工具

**知识无界，分享无限。**
