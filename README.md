# PromptLens · 图语 AI 识图反推提示词工作台

一个支持 **AI 识别图片并生成中英双语提示词**、**免 API Key 本地免费识图**、以及 **一键复制 / 双语对照 / 原地编辑 / 多种生图引擎风格适配** 的全栈 Web 应用。

## 核心功能

- **多渠道图片输入**：支持本地拖拽上传、点击选择文件、全局 `Ctrl+V` 剪贴板粘贴截图，以及公开图片 URL 安全加载（后端内置 SSRF 防护，前端自动兼容转换 AVIF / BMP / SVG 等格式并压缩超大图）。
- **免 Key 本地免费 AI 引擎（默认）**：内置开源 **Florence-2-base** 视觉理解模型 + **Opus-MT** 本地神经翻译 + 像素主色调提取，无需任何 API Key 即可开箱即用。
- **云端多引擎可选**：在右上角 **「模型设置」** 中可随时切换 **Google Gemini**（`@google/genai` + `gemini-4-hydrogen` 等）或 **OpenAI 兼容视觉接口**（内置智谱 BigModel 免费 `glm-4v-flash`、硅基流动 SiliconFlow、通义 DashScope、OpenAI、OpenRouter、本地 Ollama 预设），支持自动检测 Windows 系统代理或自定义代理地址。
- **中英双语生成与一键复制**：同步产出完整英文提示词、完整中文提示词、一句话精简核心（EN/CN）、反向提示词（EN/CN）、Midjourney 参数（`--ar`）、色板 Hex 与五维画面深度拆解；支持一键复制英文、复制中文、复制双语、复制 MJ 格式、导出 Markdown、AI 润色与中英互译同步。

---

## 本地启动

```bash
npm install
npm run dev     # 开发模式（http://localhost:3000）
```

或生产模式运行：

```bash
npm run build
npm start       # 生产模式（http://localhost:3000）
```

---

## 云容器部署上线

仓库已内置生产级 `Dockerfile`、`render.yaml` 与 `railway.json`，支持以下平台直接上线（完整保留免 Key 本地 AI 识图引擎，建议分配至少 **2GB–4GB 内存**）：

### 方案一：Hugging Face Spaces（免费 16GB 内存 · 最推荐）

1. 登录 [Hugging Face Spaces](https://huggingface.co/new-space)，选择 **Docker (Blank)** 创建一个新 Space。
2. 在 Space 的 **Settings** 或本地终端将本仓库推送至 Space 仓库即可自动构建上线（`Dockerfile` 默认暴露端口 `7860` 并预加载模型）。

### 方案二：Railway（连接 GitHub 一键部署）

1. 打开 [Railway](https://railway.app/new) → **Deploy from GitHub repo** → 选择本仓库。
2. Railway 会自动识别根目录 `railway.json` 与 `Dockerfile` 完成构建与健康检查（`/api/health`），随后点击 **Generate Domain** 即可获得公网 HTTPS 域名。

### 方案三：Render（Blueprint 一键部署）

1. 打开 [Render](https://dashboard.render.com/) → **New +** → **Blueprint** → 选择本仓库。
2. 按根目录 `render.yaml` 配置确认后点击 **Apply**（建议选择 `Standard` 2GB+ 内存规格以流畅运行本地 ONNX 视觉模型；若仅使用 Gemini / 智谱等云端 Key，构建参数可设 `PRELOAD_MODELS=false`）。

### 方案四：自有云服务器（阿里云 / 腾讯云等 Docker）

```bash
docker build -t prompt-lens .
docker run -d --name prompt-lens -p 80:7860 --restart unless-stopped prompt-lens
```

（可选环境变量：`GEMINI_API_KEY`、`GEMINI_MODEL`、`HF_ENDPOINT`、`PORT`）
