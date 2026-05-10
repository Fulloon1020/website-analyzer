import os
import json
import asyncio
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, HttpUrl
import httpx
from bs4 import BeautifulSoup
from openai import AsyncOpenAI

load_dotenv()

app = FastAPI(title="Website Analyzer API")

# CORS: 支持本地开发和生产环境
# 可通过 CORS_ORIGINS 环境变量配置（逗号分隔），默认允许所有来源
_cors_origins = os.getenv("CORS_ORIGINS", "*")
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins.split(",") if _cors_origins != "*" else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DEEPSEEK_API_KEY = os.getenv("DEEPSEEK_API_KEY", "")
DEEPSEEK_BASE_URL = os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
REQUEST_TIMEOUT = 15

client = AsyncOpenAI(api_key=DEEPSEEK_API_KEY, base_url=DEEPSEEK_BASE_URL)

SYSTEM_PROMPT = """你是一个专业的网站分析师。根据用户提供的网站抓取内容，进行全面分析并输出以下维度的分析结果。请用中文回答。

请严格按照以下 JSON 格式输出分析结果（不要包含 markdown 代码块标记，直接输出纯 JSON）：

{
  "function": "网站的功能定位说明",
  "targetUsers": "目标用户群体描述",
  "techStack": [
    {"name": "技术名", "confidence": "高/中/低"}
  ],
  "contentStructure": "内容结构分析",
  "seo": "SEO 评估",
  "pros": ["优点1", "优点2", "优点3"],
  "cons": ["缺点1", "缺点2", "缺点3"],
  "summary": "总结"
}

每个字段都要有实质内容，不要空着。"""


class AnalyzeRequest(BaseModel):
    url: str


async def fetch_website_content(url: str) -> str:
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/125.0.0.0 Safari/537.36"
        ),
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    }

    async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT, follow_redirects=True) as c:
        resp = await c.get(url, headers=headers)
        resp.raise_for_status()
        content_type = resp.headers.get("content-type", "")
        encoding = "utf-8"
        if "charset=" in content_type:
            encoding = content_type.split("charset=")[-1].split(";")[0].strip()

        soup = BeautifulSoup(resp.content, "lxml", from_encoding=encoding)

        for tag in soup(["script", "style", "nav", "footer", "header", "aside"]):
            tag.decompose()

        title = soup.title.get_text(strip=True) if soup.title else ""
        meta_desc = ""
        meta_tag = soup.find("meta", attrs={"name": "description"})
        if meta_tag:
            meta_desc = meta_tag.get("content", "")

        headings = []
        for h in soup.find_all(["h1", "h2", "h3"]):
            text = h.get_text(strip=True)
            if text:
                headings.append(f"{h.name}: {text}")

        texts = soup.find_all(["p", "li", "a", "span"])
        body_texts = []
        for t in texts[:200]:
            text = t.get_text(strip=True)
            if len(text) > 15:
                body_texts.append(text)

        links = []
        for a in soup.find_all("a", href=True)[:30]:
            href = a["href"]
            text = a.get_text(strip=True)
            if text and href and not href.startswith("#") and not href.startswith("javascript"):
                links.append(f"{text}: {href}")

        return json.dumps({
            "title": title,
            "meta_description": meta_desc,
            "headings": headings[:30],
            "texts": body_texts[:80],
            "links": links[:20],
        }, ensure_ascii=False)


async def analyze_with_deepseek(content: str):
    user_prompt = f"请分析以下网站内容，输出完整的 JSON 分析结果：\n\n{content}"

    stream = await client.chat.completions.create(
        model="deepseek-chat",
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
        stream=True,
        temperature=0.7,
        max_tokens=4096,
    )

    async for chunk in stream:
        if chunk.choices and chunk.choices[0].delta.content:
            yield chunk.choices[0].delta.content


def validate_url(url: str) -> str:
    url = url.strip()
    if not url.startswith(("http://", "https://")):
        url = "https://" + url
    import re
    pattern = re.compile(
        r"^https?://"
        r"(?:(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?\.)+[A-Z]{2,6}\.?|"
        r"localhost|"
        r"\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})"
        r"(?::\d+)?"
        r"(?:/?|[/?]\S+)$", re.IGNORECASE
    )
    if not pattern.match(url):
        raise ValueError("URL 格式无效，请输入正确的网址（如 https://example.com）")
    return url


@app.post("/api/analyze")
async def analyze_website(req: AnalyzeRequest):
    try:
        url = validate_url(req.url)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    async def event_stream():
        try:
            yield f"data: {json.dumps({'type': 'status', 'content': '正在抓取网站内容...'})}\n\n"

            content = await fetch_website_content(url)

            parsed = json.loads(content)
            site_title = parsed.get("title", "未知")
            yield f"data: {json.dumps({'type': 'status', 'content': f'成功抓取站点：{site_title}，正在调用 AI 分析...'})}\n\n"

            yield f"data: {json.dumps({'type': 'result_start'})}\n\n"

            full_text = ""
            async for text in analyze_with_deepseek(content):
                full_text += text
                yield f"data: {json.dumps({'type': 'chunk', 'content': text})}\n\n"

            yield f"data: {json.dumps({'type': 'result_end'})}\n\n"
            yield f"data: {json.dumps({'type': 'done'})}\n\n"

        except httpx.TimeoutException:
            yield f"data: {json.dumps({'type': 'error', 'content': '网站请求超时，请检查 URL 是否正确或稍后重试'})}\n\n"
        except httpx.HTTPStatusError as e:
            yield f"data: {json.dumps({'type': 'error', 'content': f'网站返回错误状态码：{e.response.status_code}'})}\n\n"
        except httpx.RequestError as e:
            yield f"data: {json.dumps({'type': 'error', 'content': f'无法连接到网站：{str(e)}'})}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'content': f'分析过程出错：{str(e)}'})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/health")
async def health():
    return {"status": "ok"}
