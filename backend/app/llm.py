"""LLM 客户端：OpenAI 兼容流式接口。

默认接 DeepSeek，base_url/model 由环境变量控制，可切换通义等。
未配置 API key 时降级为 mock，保证骨架在无 key 环境也能跑通。
"""
import asyncio
import json
from typing import AsyncGenerator

import httpx

from app import config


class LLMError(Exception):
    """可重试的临时错误。"""


class LLMFatalError(Exception):
    """永久错误（鉴权/余额），不重试。"""


async def stream(system: str, user: str, temperature: float = 0.7) -> AsyncGenerator[str, None]:
    """流式返回文本增量。"""
    if config.USE_MOCK_LLM:
        async for chunk in _mock_stream(system, user):
            yield chunk
        return

    messages = [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]
    payload = {
        "model": config.LLM_MODEL,
        "messages": messages,
        "temperature": temperature,
        "stream": True,
    }
    headers = {"Authorization": f"Bearer {config.LLM_API_KEY}"}
    url = f"{config.LLM_BASE_URL}/chat/completions"

    last_err: Exception | None = None
    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(120.0)) as client:
                async with client.stream("POST", url, json=payload, headers=headers) as resp:
                    if resp.status_code in (401, 403):
                        raise LLMFatalError("LLM 鉴权失败，请检查 LLM_API_KEY")
                    if resp.status_code == 402:
                        raise LLMFatalError("LLM 余额不足")
                    if resp.status_code >= 400:
                        body = await resp.aread()
                        raise LLMError(f"LLM 返回 {resp.status_code}: {body.decode('utf-8', 'ignore')[:200]}")
                    async for line in resp.aiter_lines():
                        text = _parse_sse_line(line)
                        if text:
                            yield text
            return
        except LLMFatalError:
            raise
        except (httpx.HTTPError, LLMError) as e:
            last_err = e
            await asyncio.sleep(1.5 * (attempt + 1))  # 指数退避
    raise LLMError(f"LLM 多次重试失败: {last_err}")


def _parse_sse_line(line: str) -> str:
    """解析一行 OpenAI 流式响应，返回文本增量。"""
    if not line or not line.startswith("data:"):
        return ""
    data = line[len("data:"):].strip()
    if data == "[DONE]" or not data:
        return ""
    try:
        obj = json.loads(data)
        return obj["choices"][0]["delta"].get("content") or ""
    except (json.JSONDecodeError, KeyError, IndexError):
        return ""


async def _mock_stream(system: str, user: str) -> AsyncGenerator[str, None]:
    """无 key 时的假返回：生成一个能预览的最小单页 HTML。"""
    html = (
        "<!doctype html>\n<html lang=\"zh\">\n<head>\n<meta charset=\"utf-8\">\n"
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
        "<title>Loom Mock 预览</title>\n<style>\n"
        "body{font-family:system-ui;margin:0;display:grid;place-items:center;"
        "min-height:100vh;background:#0f172a;color:#e2e8f0}\n"
        ".card{padding:40px;border-radius:16px;background:#1e293b;box-shadow:0 8px 30px rgba(0,0,0,.4)}\n"
        "h1{margin:0 0 8px}\np{margin:0;color:#94a3b8}\n</style>\n</head>\n<body>\n"
        "<div class=\"card\">\n<h1>Loom 已就绪 ✨</h1>\n"
        "<p>这是 mock 模式的预览页。配置 LLM_API_KEY 后即可生成真实应用。</p>\n"
        f"<p style=\"margin-top:12px;font-size:13px\">你的需求：{user[:80]}</p>\n"
        "</div>\n</body>\n</html>"
    )
    for i in range(0, len(html), 40):
        await asyncio.sleep(0.02)
        yield html[i:i + 40]
