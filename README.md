# 网站解读器 (Website Analyzer)

输入网站 URL，AI 自动分析功能定位、目标用户、技术栈、内容结构、SEO 评估、优缺点总结。

## 一键部署

### 后端 (Render)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Fulloon1020/website-analyzer)

点击上方按钮，选择 `backend/` 作为根目录，然后设置环境变量：
- `DEEPSEEK_API_KEY`: 你的 DeepSeek API Key（[去申请](https://platform.deepseek.com/api_keys)）

部署完成后会得到一个 URL，例如 `https://website-analyzer-api.onrender.com`。

### 前端 (Vercel)

[![Deploy to Vercel](https://vercel.com/button)](https://vercel.com/import/git?url=https://github.com/Fulloon1020/website-analyzer)

点击上方按钮导入仓库，配置：
- **Root Directory**: `frontend`
- **Environment Variables**: 添加 `VITE_API_BASE_URL`，值为后端 URL（如 `https://website-analyzer-api.onrender.com`）

部署完成后即可在线使用。

---

## 技术栈

- **前端**: React + TypeScript + Vite + Ant Design
- **后端**: Python FastAPI + httpx + BeautifulSoup
- **AI**: DeepSeek API (兼容 OpenAI SDK)
- **通信**: SSE (Server-Sent Events) 流式输出

## 项目结构

```
├── frontend/          # React 前端
│   ├── src/
│   │   ├── App.tsx    # 主界面组件
│   │   └── App.css    # 样式
│   ├── vite.config.ts
│   └── package.json
├── backend/           # Python 后端
│   ├── main.py        # FastAPI 应用 (抓取 + AI分析 + SSE)
│   ├── requirements.txt
│   └── .env.example   # API 配置模板
└── README.md
```

## 本地开发

### 0. 前置要求

- Node.js 18+
- Python 3.10+
- DeepSeek API Key（[去申请](https://platform.deepseek.com/api_keys)）

### 1. 配置 API Key

```bash
cd backend
cp .env.example .env
# 编辑 .env，填入你的 DEEPSEEK_API_KEY
```

### 2. 启动后端

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

### 3. 启动前端

```bash
cd frontend
npm install
npm run dev
```

### 4. 打开浏览器

访问 http://localhost:5173

## 使用说明

1. 在输入框粘贴要分析的网站 URL
2. 点击「分析」按钮
3. 等待后端抓取内容并调用 AI 分析
4. 分析结果实时流式展示在页面上

## 功能

- 网页内容智能抓取（过滤无关元素）
- AI 全面分析：功能定位、目标用户、技术栈推测、内容结构、SEO、优缺点
- 流式输出，结果逐字实时展示
- 友好的错误提示
