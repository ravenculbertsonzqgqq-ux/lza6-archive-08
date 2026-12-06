import json
import uuid
import time
import os
import threading
import tkinter as tk
from tkinter import ttk, filedialog, messagebox, scrolledtext
import base64
import mimetypes

# --- 尝试导入拖拽库 ---
try:
    from tkinterdnd2 import DND_FILES, TkinterDnD
    HAS_DND = True
    BaseClass = TkinterDnD.Tk
except ImportError:
    HAS_DND = False
    BaseClass = tk.Tk
    print("警告: 未检测到 tkinterdnd2 库。建议运行 'pip install tkinterdnd2' 以获得最佳拖拽体验。")

class OpenWebUIImporterUltimate(BaseClass):
    def __init__(self):
        super().__init__()
        
        self.title("Open Web UI 完美导入生成器 (支持切片/图片/无损)")
        self.geometry("1200x850")
        self.configure(bg="#f5f5f7") # 类似 Mac 的浅灰色背景
        
        # --- 核心数据存储 ---
        self.conversation_turns = []  # 存储对话轮次
        self.current_images = []      # 当前轮次待发送的图片 (Base64 list)
        
        # 初始化界面
        self.init_ui()
        
    def init_ui(self):
        # 样式配置
        style = ttk.Style()
        style.theme_use('clam')
        style.configure("TLabel", background="#f5f5f7", font=("Microsoft YaHei UI", 10))
        style.configure("TButton", font=("Microsoft YaHei UI", 10, "bold"))
        style.configure("TFrame", background="#f5f5f7")
        style.configure("Header.TLabel", font=("Microsoft YaHei UI", 12, "bold"), foreground="#333")
        style.configure("Info.TLabel", font=("Microsoft YaHei UI", 9), foreground="#666")

        # 主布局：左右分栏
        main_paned = ttk.PanedWindow(self, orient=tk.HORIZONTAL)
        main_paned.pack(fill=tk.BOTH, expand=True, padx=15, pady=15)

        # 左侧：编辑与输入区
        left_frame = ttk.Frame(main_paned)
        main_paned.add(left_frame, weight=3)

        # 右侧：预览与导出区
        right_frame = ttk.Frame(main_paned)
        main_paned.add(right_frame, weight=2)

        # ==================== 左侧：输入控制 ====================

        # 1. 基础设置与防卡死策略
        settings_frame = ttk.LabelFrame(left_frame, text="1. 基础设置 & 防卡死策略", padding=10)
        settings_frame.pack(fill=tk.X, pady=(0, 10))

        # 标题
        ttk.Label(settings_frame, text="对话标题:").grid(row=0, column=0, sticky="w")
        self.entry_title = ttk.Entry(settings_frame, width=30)
        self.entry_title.insert(0, "大型文档分析存档")
        self.entry_title.grid(row=0, column=1, sticky="ew", padx=5)

        # 标签
        ttk.Label(settings_frame, text="标签分类:").grid(row=0, column=2, sticky="w", padx=(10,0))
        self.entry_tags = ttk.Entry(settings_frame, width=30)
        self.entry_tags.insert(0, "import, big-data")
        self.entry_tags.grid(row=0, column=3, sticky="ew", padx=5)

        # 切片设置 (关键)
        ttk.Separator(settings_frame, orient='horizontal').grid(row=1, column=0, columnspan=4, sticky="ew", pady=10)
        
        ttk.Label(settings_frame, text="🚫 防卡死切片阈值:", foreground="red").grid(row=2, column=0, sticky="w")
        self.entry_chunk_size = ttk.Entry(settings_frame, width=15)
        self.entry_chunk_size.insert(0, "15000") # 默认1.5万字一切片
        self.entry_chunk_size.grid(row=2, column=1, sticky="w", padx=5)
        
        ttk.Label(settings_frame, text="字符/条 (建议 10000-20000，超过5万会导致浏览器卡顿)", style="Info.TLabel").grid(row=2, column=2, columnspan=2, sticky="w")

        settings_frame.columnconfigure(1, weight=1)
        settings_frame.columnconfigure(3, weight=1)

        # 2. 内容输入区 (支持多媒体)
        input_frame = ttk.LabelFrame(left_frame, text="2. 内容录入 (文本/文件/图片)", padding=10)
        input_frame.pack(fill=tk.BOTH, expand=True, pady=(0, 10))

        # 拖拽区域
        self.drop_area = tk.Label(input_frame, 
                                text="📥 拖拽区域\n支持 .txt, 无后缀文件, 图片 (.png/.jpg)\n\n(大文件会自动读取内容)", 
                                bg="#e1e4e8", fg="#555", font=("Microsoft YaHei UI", 11), relief="groove", height=6)
        self.drop_area.pack(fill=tk.X, pady=5)
        
        self.drop_area.bind("<Button-1>", lambda e: self.browse_files())
        if HAS_DND:
            self.drop_target_register(DND_FILES)
            self.dnd_bind('<<Drop>>', self.on_drop_files)
            self.drop_area.config(text="📥 拖拽文件到这里 (支持批量)\n支持 .txt, 无后缀文件, 图片 (.png/.jpg)\n视频不支持嵌入(建议转文本)")

        # 附件显示区 (图片预览提示)
        self.lbl_attachments = ttk.Label(input_frame, text="未选择图片附件", foreground="blue")
        self.lbl_attachments.pack(anchor="w", pady=2)

        # 文本编辑区
        ttk.Label(input_frame, text="文本内容 (可手动输入/粘贴，文件内容会自动填充到这里):").pack(anchor="w", pady=(5,0))
        self.txt_user_input = scrolledtext.ScrolledText(input_frame, height=10, font=("Consolas", 10), undo=True)
        self.txt_user_input.pack(fill=tk.BOTH, expand=True)
        self.txt_user_input.bind('<KeyRelease>', self.update_stats)

        # 统计信息
        self.lbl_stats = ttk.Label(input_frame, text="字符数: 0 | 预估切片数: 1 | 预估 Token: 0", foreground="#d9534f")
        self.lbl_stats.pack(anchor="e", pady=2)

        # 3. AI 回复设定与添加
        action_frame = ttk.Frame(left_frame)
        action_frame.pack(fill=tk.X)

        ttk.Label(action_frame, text="AI 默认回复:").pack(side=tk.LEFT)
        self.entry_ai_response = ttk.Entry(action_frame, width=40)
        self.entry_ai_response.insert(0, "收到，已读取该部分内容。")
        self.entry_ai_response.pack(side=tk.LEFT, padx=5, fill=tk.X, expand=True)

        self.btn_add = ttk.Button(action_frame, text="⬇️ 添加对话 (自动切片) ⬇️", command=self.process_and_add_turn)
        self.btn_add.pack(side=tk.RIGHT, padx=5)

        # ==================== 右侧：列表与导出 ====================

        # 4. 预览列表
        list_frame = ttk.LabelFrame(right_frame, text="3. 待导出对话队列", padding=10)
        list_frame.pack(fill=tk.BOTH, expand=True, pady=(0, 10))

        self.list_turns = tk.Listbox(list_frame, font=("Microsoft YaHei UI", 9), selectmode=tk.EXTENDED, bg="white")
        self.list_turns.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        
        sb = ttk.Scrollbar(list_frame, orient="vertical", command=self.list_turns.yview)
        sb.pack(side=tk.RIGHT, fill=tk.Y)
        self.list_turns.config(yscrollcommand=sb.set)

        btn_del = ttk.Button(right_frame, text="删除选中行", command=self.delete_selected_turns)
        btn_del.pack(fill=tk.X, pady=(0, 10))

        # 5. 导出与日志
        export_frame = ttk.LabelFrame(right_frame, text="4. 导出 JSON", padding=10)
        export_frame.pack(fill=tk.X)

        ttk.Label(export_frame, text="模型 ID (Model):").grid(row=0, column=0, sticky="w")
        self.entry_model = ttk.Entry(export_frame)
        self.entry_model.insert(0, "gpt-4o")
        self.entry_model.grid(row=0, column=1, sticky="ew")

        self.btn_export = ttk.Button(export_frame, text="🚀 开始转换并保存", command=self.start_export_thread)
        self.btn_export.grid(row=1, column=0, columnspan=2, sticky="ew", pady=10)
        
        export_frame.columnconfigure(1, weight=1)

        # 进度条
        self.progress = ttk.Progressbar(right_frame, orient="horizontal", mode="determinate")
        self.progress.pack(fill=tk.X, pady=(10, 0))

        # 日志窗
        self.txt_log = scrolledtext.ScrolledText(right_frame, height=8, font=("Consolas", 8), state='disabled', bg="#f0f0f0")
        self.txt_log.pack(fill=tk.X, pady=5)

    # ==================== 逻辑处理核心 ====================

    def log(self, msg):
        """记录日志"""
        timestamp = time.strftime('%H:%M:%S')
        self.txt_log.config(state='normal')
        self.txt_log.insert(tk.END, f"[{timestamp}] {msg}\n")
        self.txt_log.see(tk.END)
        self.txt_log.config(state='disabled')

    def browse_files(self):
        """手动选择文件"""
        filenames = filedialog.askopenfilenames(title="选择文件 (文本或图片)")
        if filenames:
            self.handle_files(filenames)

    def on_drop_files(self, event):
        """处理拖拽文件"""
        raw_files = event.data
        # 简单清洗拖拽路径 (tkinterdnd2 在 Windows 下可能会用 {} 包裹带空格的路径)
        if hasattr(event, 'data'):
            # 这里做一个简易的路径解析，处理多个文件的情况有点复杂，这里简化处理
            # 实际上 tkinterdnd2 返回的格式比较 tricky，这里假设用户一次拖拽一个或规范的列表
            files = self.parse_dnd_files(raw_files)
            self.handle_files(files)

    def parse_dnd_files(self, data_str):
        """解析拖拽返回的文件路径字符串"""
        # 这是一个简化的解析器，主要为了去除 {}
        paths = []
        if data_str.startswith('{') and '}' in data_str:
            # 包含带空格的路径，被 {} 包裹
            import re
            parts = re.findall(r'\{(.+?)\}|([^ ]+)', data_str)
            for part in parts:
                p = part[0] if part[0] else part[1]
                if p: paths.append(p)
        else:
            paths = data_str.split()
        return paths

    def handle_files(self, file_paths):
        """核心文件处理逻辑：区分文本和图片"""
        text_content_accumulator = []
        
        for fpath in file_paths:
            if not os.path.exists(fpath): continue
            
            # 检测类型
            mime_type, _ = mimetypes.guess_type(fpath)
            if mime_type and mime_type.startswith('image'):
                # 是图片
                self.process_image(fpath)
            elif mime_type and mime_type.startswith('video'):
                # 是视频 - 警告
                self.log(f"⚠️ 跳过视频文件: {os.path.basename(fpath)} (不支持直接嵌入JSON，请转录为文本)")
                messagebox.showwarning("不支持视频", f"文件 '{os.path.basename(fpath)}' 是视频。\n\nJSON 无法直接承载视频文件。请提取字幕或文字内容后导入。")
            else:
                # 尝试作为文本读取 (包括无后缀文件)
                text = self.read_text_safely(fpath)
                if text:
                    text_content_accumulator.append(f"--- 文件: {os.path.basename(fpath)} ---\n{text}\n")
                else:
                    self.log(f"❌ 无法读取文件: {os.path.basename(fpath)}")

        # 将读取到的文本追加到输入框
        if text_content_accumulator:
            current_text = self.txt_user_input.get("1.0", tk.END)
            # 如果输入框只有空行，清空先
            if not current_text.strip():
                self.txt_user_input.delete("1.0", tk.END)
            
            self.txt_user_input.insert(tk.END, "\n".join(text_content_accumulator))
            self.log(f"已追加 {len(text_content_accumulator)} 个文件的文本内容")
        
        self.update_stats()

    def read_text_safely(self, path):
        """尝试多种编码读取文本"""
        encodings = ['utf-8', 'gbk', 'utf-16', 'latin-1']
        for enc in encodings:
            try:
                with open(path, 'r', encoding=enc) as f:
                    return f.read()
            except:
                continue
        return None

    def process_image(self, path):
        """处理图片转 Base64"""
        try:
            with open(path, "rb") as image_file:
                encoded_string = base64.b64encode(image_file.read()).decode('utf-8')
                mime_type, _ = mimetypes.guess_type(path)
                if not mime_type: mime_type = "image/png"
                
                # Open Web UI 标准格式 URI
                image_uri = f"data:{mime_type};base64,{encoded_string}"
                self.current_images.append(image_uri)
                self.log(f"✅ 图片已添加: {os.path.basename(path)}")
                
            self.lbl_attachments.config(text=f"已添加 {len(self.current_images)} 张图片 (将随下一次文本一起添加到对话)")
        except Exception as e:
            self.log(f"图片处理失败: {e}")

    def update_stats(self, event=None):
        """更新Token计数和切片预估"""
        text = self.txt_user_input.get("1.0", tk.END)
        char_count = len(text)
        
        try:
            chunk_limit = int(self.entry_chunk_size.get())
        except:
            chunk_limit = 15000
            
        chunks = (char_count // chunk_limit) + 1 if char_count > 0 else 0
        tokens = int(char_count * 0.65) # 粗略估算
        
        token_str = f"{tokens/1000:.1f}K" if tokens > 1000 else str(tokens)
        if tokens > 1000000: token_str = f"{tokens/1000000:.2f}M"
        
        self.lbl_stats.config(text=f"字符数: {char_count} | 预估切片: {chunks} 份 | 预估 Token: {token_str}")

    def process_and_add_turn(self):
        """核心：自动切片并添加到列表"""
        raw_text = self.txt_user_input.get("1.0", tk.END).rstrip() # 保留前面的空行，去除末尾
        if not raw_text and not self.current_images:
            messagebox.showwarning("空内容", "没有文本或图片，无法添加。")
            return

        try:
            chunk_size = int(self.entry_chunk_size.get())
        except ValueError:
            messagebox.showerror("错误", "切片阈值必须是数字！")
            return

        ai_response_template = self.entry_ai_response.get()
        
        # 1. 只有图片没有文本的情况
        if not raw_text and self.current_images:
            self.add_single_turn_to_list("[图片消息]", self.current_images, "收到了图片。")
            self.current_images = [] # 清空图片缓存
            self.clear_input()
            return

        # 2. 文本切片逻辑
        total_length = len(raw_text)
        
        # 如果文本很短，不需要切片
        if total_length <= chunk_size:
            self.add_single_turn_to_list(raw_text, self.current_images, ai_response_template)
            self.current_images = []
        else:
            # 需要切片
            self.log(f"⚠️ 内容过长 ({total_length}字)，正在执行自动切片 (阈值: {chunk_size})...")
            
            parts = []
            for i in range(0, total_length, chunk_size):
                parts.append(raw_text[i:i+chunk_size])
            
            total_parts = len(parts)
            for idx, part_content in enumerate(parts):
                # 只有第一片携带图片（如果有），避免每片都带重复图片
                imgs = self.current_images if idx == 0 else []
                
                # 构造提示词，让 AI 知道这是分段发送的
                is_last = (idx == total_parts - 1)
                
                if total_parts > 1:
                    prefix = f"【系统提示：正在分段发送长文档，这是第 {idx+1}/{total_parts} 部分】\n\n"
                    # 用户内容
                    user_msg = prefix + part_content
                    # AI 回复
                    if is_last:
                        ai_msg = "所有分段已接收完毕。请指示。"
                    else:
                        ai_msg = f"收到第 {idx+1} 部分。请继续发送下一部分。"
                else:
                    user_msg = part_content
                    ai_msg = ai_response_template

                self.add_single_turn_to_list(user_msg, imgs, ai_msg)
            
            self.current_images = [] # 清空

        self.clear_input()
        self.log(f"✅ 添加成功！原文本已自动切割处理。")

    def add_single_turn_to_list(self, user_text, images, ai_text):
        """将单个对话对加入内存和UI列表"""
        turn_data = {
            "user": user_text,
            "images": images, # 列表
            "assistant": ai_text
        }
        self.conversation_turns.append(turn_data)
        
        # UI 显示
        preview = f"User: {user_text[:30]}..."
        if images:
            preview += f" [含{len(images)}张图]"
        preview += f" | AI: {ai_text[:20]}..."
        self.list_turns.insert(tk.END, preview)
        self.list_turns.see(tk.END)

    def clear_input(self):
        """清空输入框"""
        self.txt_user_input.delete("1.0", tk.END)
        self.lbl_attachments.config(text="未选择图片附件")
        self.update_stats()

    def delete_selected_turns(self):
        """删除列表选中项"""
        selected = self.list_turns.curselection()
        # 倒序删除防止索引错乱
        for i in reversed(selected):
            self.list_turns.delete(i)
            del self.conversation_turns[i]
        self.log("已删除选中行。")

    def start_export_thread(self):
        """线程导出"""
        if not self.conversation_turns:
            messagebox.showwarning("为空", "请先添加对话内容！")
            return
            
        save_path = filedialog.asksaveasfilename(
            defaultextension=".json",
            filetypes=[("JSON Files", "*.json")],
            initialfile=f"openwebui_export_{int(time.time())}.json"
        )
        if not save_path: return

        self.btn_export.config(state="disabled")
        t = threading.Thread(target=self.generate_json, args=(save_path,))
        t.start()

    def generate_json(self, file_path):
        try:
            self.log("开始生成 JSON...")
            self.progress['value'] = 0
            
            title = self.entry_title.get()
            model = self.entry_model.get()
            tags = [t.strip() for t in self.entry_tags.get().replace('，',',').split(',') if t.strip()]
            
            messages = []
            current_timestamp = int(time.time())
            
            total = len(self.conversation_turns)
            
            for i, turn in enumerate(self.conversation_turns):
                # 进度更新
                self.progress['value'] = (i / total) * 100
                
                # 1. User Message
                user_msg = {
                    "id": str(uuid.uuid4()),
                    "role": "user",
                    "content": turn['user'],
                    "timestamp": current_timestamp
                }
                
                # 关键：如果有图片，Open Web UI 新版通常在 message.data.images 或者 message.images
                # 这里采用最兼容的方式：data.images 列表
                if turn['images']:
                    # 某些版本的 Open Web UI 只需要 content 里有 markdown 图片语法
                    # 但为了保险，我们构造标准的 data 字段
                    # 同时为了确保 markdown 渲染，我们在 content 后面追加图片语法
                    img_mds = []
                    for img_url in turn['images']:
                        img_mds.append(f"\n![image]({img_url})")
                    
                    # 这一步是为了兼容性：既加在内容里，也加在元数据里（可选）
                    # 注意：Open Web UI 导入时会自动识别 content 里的 base64 图片
                    user_msg['content'] += "".join(img_mds)
                
                messages.append(user_msg)
                current_timestamp += 1 # 稍微错开时间
                
                # 2. Assistant Message
                ai_msg = {
                    "id": str(uuid.uuid4()),
                    "role": "assistant",
                    "content": turn['assistant'],
                    "timestamp": current_timestamp
                }
                messages.append(ai_msg)
                current_timestamp += 1

            chat_obj = {
                "id": str(uuid.uuid4()),
                "title": title,
                "timestamp": current_timestamp,
                "models": [model],
                "tags": tags,
                "messages": messages,
                "params": {} 
            }
            
            # 导出列表数组
            final_data = [chat_obj]
            
            with open(file_path, 'w', encoding='utf-8') as f:
                json.dump(final_data, f, ensure_ascii=False, indent=2)
                
            self.progress['value'] = 100
            self.log(f"✅ 成功导出到: {file_path}")
            messagebox.showinfo("成功", f"文件生成成功！\n\n共导出 {len(messages)} 条消息。\n由于使用了切片技术，导入 Open Web UI 后应该非常流畅。")
            
        except Exception as e:
            self.log(f"❌ 导出错误: {e}")
            messagebox.showerror("导出失败", str(e))
        finally:
            self.btn_export.config(state="normal")

if __name__ == "__main__":
    app = OpenWebUIImporterUltimate()
    app.mainloop()
