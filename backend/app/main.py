"""Loom 后端入口：FastAPI + SSE。"""
import logging

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, Response, StreamingResponse
from pydantic import BaseModel

from app import config, files, skills, store
from app.agents import list_agents
from app.orchestrator import run, run_iteration
from app.pipelines import get_modes

logging.basicConfig(level=logging.INFO)

config.ensure_dirs()

app = FastAPI(title="Loom")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],          # 单机 demo，放开
    allow_methods=["*"],
    allow_headers=["*"],
)


class CreateSessionReq(BaseModel):
    mode: str = "dev"
    idea: str


class AnswerReq(BaseModel):
    answer: dict


class IterateReq(BaseModel):
    instruction: str


class SkillUploadReq(BaseModel):
    content: str  # YAML 文本


class SkillToggleReq(BaseModel):
    enabled: bool


@app.get("/health")
def health() -> dict:
    return {"ok": True, "mock_llm": config.USE_MOCK_LLM, "model": config.LLM_MODEL}


@app.get("/api/modes")
def modes() -> dict:
    return {"modes": get_modes()}


# ---------------------------------------------------------------- Skill 市场

@app.get("/api/skills")
def skills_list() -> dict:
    return {"skills": skills.list_skills()}


@app.post("/api/skills")
def skills_upload(req: SkillUploadReq) -> dict:
    try:
        skill = skills.install_user_skill(req.content)
    except skills.SkillError as e:
        raise HTTPException(400, str(e))
    return {"ok": True, "skill": skill}


@app.post("/api/skills/{skill_id}/toggle")
def skills_toggle(skill_id: str, req: SkillToggleReq) -> dict:
    if not skills.set_enabled(skill_id, req.enabled):
        raise HTTPException(404, "skill 不存在")
    return {"ok": True}


@app.delete("/api/skills/{skill_id}")
def skills_delete(skill_id: str) -> dict:
    if not skills.delete_user_skill(skill_id):
        raise HTTPException(404, "用户 skill 不存在（内置不可删）")
    return {"ok": True}


@app.get("/api/agents")
def agents() -> dict:
    return {"agents": list_agents()}


@app.get("/api/sessions")
def sessions() -> dict:
    return {"sessions": store.list_sessions()}


@app.post("/api/sessions")
def create_session(req: CreateSessionReq) -> dict:
    if not req.idea.strip():
        raise HTTPException(400, "需求不能为空")
    if req.mode not in {"dev", "team", "research"}:
        raise HTTPException(400, f"未知模式: {req.mode}")
    meta = store.create_session(req.mode, req.idea.strip())
    store.append_message(meta["id"], "user", req.idea.strip())
    return meta


@app.get("/api/sessions/{session_id}")
def get_session(session_id: str) -> dict:
    meta = store.load_meta(session_id)
    if not meta:
        raise HTTPException(404, "会话不存在")
    paths = store.list_workspace_files(session_id)
    return {
        "meta": meta,
        "messages": store.load_messages(session_id),
        "pipeline": [
            {"agent": n["agent"], "node": n["output"], "status": n.get("status", "pending")}
            for n in store.load_pipeline(session_id)
        ],
        "files": [
            {"path": p, "content": store.read_workspace_file(session_id, p) or ""}
            for p in paths
        ],
    }


@app.get("/api/sessions/{session_id}/run")
async def run_session(session_id: str) -> StreamingResponse:
    """SSE：驱动会话 pipeline，实时推送事件。"""
    if not store.load_meta(session_id):
        raise HTTPException(404, "会话不存在")
    return StreamingResponse(
        run(session_id),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/sessions/{session_id}/iterate")
async def iterate(session_id: str, req: IterateReq) -> StreamingResponse:
    """迭代修改：基于现有代码 + 用户指令，走补丁优先流程。SSE 推送过程。"""
    meta = store.load_meta(session_id)
    if not meta:
        raise HTTPException(404, "会话不存在")
    if not store.list_workspace_files(session_id):
        raise HTTPException(400, "尚无可迭代的项目")
    store.append_message(session_id, "user", req.instruction.strip())
    return StreamingResponse(
        run_iteration(session_id, req.instruction.strip()),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/sessions/{session_id}/snapshots")
def snapshots(session_id: str) -> dict:
    return {"snapshots": files.list_snapshots(session_id)}


@app.get("/api/sessions/{session_id}/export")
def export_project(session_id: str):
    """把工作区打包成 zip 下载。"""
    import io
    import zipfile

    ws = store.workspace_dir(session_id)
    if not ws.exists() or not any(ws.rglob("*")):
        raise HTTPException(404, "尚无可导出的文件")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for p in ws.rglob("*"):
            if p.is_file():
                zf.write(p, p.relative_to(ws))
    buf.seek(0)
    meta = store.load_meta(session_id) or {}
    name = (meta.get("title") or session_id)[:30].replace("/", "_")
    return Response(
        buf.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{session_id}.zip"'},
    )


@app.post("/api/sessions/{session_id}/rollback/{rev}")
def rollback(session_id: str, rev: str) -> dict:
    if not files.rollback(session_id, rev):
        raise HTTPException(404, "快照不存在")
    return {"ok": True, "files": store.list_workspace_files(session_id)}


@app.post("/api/sessions/{session_id}/answer")
def answer(session_id: str, req: AnswerReq) -> dict:
    """提交确认点回答。存盘后前端应重连 /run 从暂停点恢复。

    若用户在 gate 处选择“到此为止”，直接标记完成，不再恢复。
    """
    meta = store.load_meta(session_id)
    if not meta:
        raise HTTPException(404, "会话不存在")
    pending = store.load_pending(session_id)
    store.save_answer(session_id, req.answer)
    store.save_pending(session_id, None)

    # gate 处选择停止
    if pending and pending.get("kind") == "gate" and req.answer.get("choice") == "stop":
        meta["stage"] = "done"
        store.save_meta(meta)
        return {"ok": True, "resume": False}

    # 澄清回答：把补充需求并入 idea，并清空 route 让 Coordinator 重新分流
    if pending and pending.get("kind") == "clarify":
        extra = req.answer.get("text") or _format_answer(req.answer)
        if extra:
            meta["idea"] = f"{meta['idea']}\n补充：{extra}"
        # 回退 cursor 到 triage 节点重跑（此时已有 answer，不会再次澄清）
        meta["cursor"] = 0
        store.save_meta(meta)
        # 清掉旧 pipeline 让 triage 重新展开
        store.save_pipeline(session_id, [])

    return {"ok": True, "resume": True}


def _format_answer(answer: dict) -> str:
    """把结构化答案转成可读文本并入 idea。"""
    parts = []
    for k, v in answer.items():
        if k in ("text", "choice"):
            continue
        parts.append(f"{k}={v}")
    if answer.get("choice"):
        parts.append(str(answer["choice"]))
    return "；".join(parts)


@app.get("/api/preview/{session_id}", response_class=HTMLResponse)
def preview(session_id: str) -> HTMLResponse:
    """single_page 预览：直出工作区 index.html。"""
    html = store.read_workspace_file(session_id, "index.html")
    if html is None:
        raise HTTPException(404, "尚无预览内容")
    return HTMLResponse(html)


# 多文件预览：静态服务工作区，让 style.css / app.js 等相对资源正确加载
_MIME = {
    ".html": "text/html", ".css": "text/css", ".js": "application/javascript",
    ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
    ".jpg": "image/jpeg", ".ico": "image/x-icon",
}


@app.get("/api/preview/{session_id}/{path:path}")
def preview_asset(session_id: str, path: str):
    """预览工作区内的任意文件（相对资源）。"""
    rel = path or "index.html"
    content = store.read_workspace_file(session_id, rel)
    if content is None:
        raise HTTPException(404, "文件不存在")
    ext = "." + rel.rsplit(".", 1)[-1] if "." in rel else ""
    return Response(content, media_type=_MIME.get(ext, "text/plain; charset=utf-8"))


@app.get("/api/sessions/{session_id}/files/{path:path}", response_class=HTMLResponse)
def get_file(session_id: str, path: str) -> HTMLResponse:
    content = store.read_workspace_file(session_id, path)
    if content is None:
        raise HTTPException(404, "文件不存在")
    return HTMLResponse(content, media_type="text/plain")
