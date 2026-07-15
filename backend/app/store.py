"""文件式会话存储：一会话一目录，替代数据库。

目录布局见 TECH_PROPOSAL.md §3。本模块负责会话目录的创建与读写，
所有路径由 session_id 派生，会话之间天然隔离。
"""
import json
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from app import config


def _now() -> float:
    return time.time()


def new_session_id() -> str:
    return uuid.uuid4().hex[:12]


def session_dir(session_id: str) -> Path:
    return config.SESSIONS_DIR / session_id


def workspace_dir(session_id: str) -> Path:
    return session_dir(session_id) / "workspace"


def _read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return default


def _write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def create_session(mode: str, idea: str, title: str = "") -> dict:
    """创建会话目录及初始元数据，返回 meta。"""
    sid = new_session_id()
    sdir = session_dir(sid)
    workspace_dir(sid).mkdir(parents=True, exist_ok=True)
    (sdir / "artifacts").mkdir(parents=True, exist_ok=True)

    meta = {
        "id": sid,
        "title": title or idea[:40] or "未命名",
        "mode": mode,
        "idea": idea,
        "stage": "created",       # created | running | waiting_input | done | error
        "cursor": 0,              # DAG 游标
        "seq": 0,                 # 事件序号
        "created_at": _now(),
        "updated_at": _now(),
    }
    _write_json(sdir / "meta.json", meta)
    _write_json(sdir / "messages.json", [])
    return meta


def load_meta(session_id: str) -> Optional[dict]:
    path = session_dir(session_id) / "meta.json"
    if not path.exists():
        return None
    return _read_json(path, None)


def save_meta(meta: dict) -> None:
    meta["updated_at"] = _now()
    _write_json(session_dir(meta["id"]) / "meta.json", meta)


def next_seq(meta: dict) -> int:
    """自增事件序号并持久化，保证跨请求连续。"""
    meta["seq"] = int(meta.get("seq", 0)) + 1
    save_meta(meta)
    return meta["seq"]


def append_message(session_id: str, role: str, content: str, agent: str = "") -> None:
    path = session_dir(session_id) / "messages.json"
    msgs = _read_json(path, [])
    msgs.append({"role": role, "agent": agent, "content": content, "at": _now()})
    _write_json(path, msgs)


def load_messages(session_id: str) -> list:
    return _read_json(session_dir(session_id) / "messages.json", [])


def save_artifact(session_id: str, name: str, data: Any) -> None:
    """结构化产物存 artifacts/{name}.json。"""
    path = session_dir(session_id) / "artifacts" / f"{name}.json"
    _write_json(path, data)


def load_artifact(session_id: str, name: str) -> Any:
    path = session_dir(session_id) / "artifacts" / f"{name}.json"
    return _read_json(path, None)


def write_workspace_file(session_id: str, rel_path: str, content: str) -> None:
    """写入工作区文件（路径受限在 workspace/ 内）。"""
    base = workspace_dir(session_id).resolve()
    target = (base / rel_path).resolve()
    if not str(target).startswith(str(base)):
        raise ValueError(f"非法路径: {rel_path}")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")


def read_workspace_file(session_id: str, rel_path: str) -> Optional[str]:
    base = workspace_dir(session_id).resolve()
    target = (base / rel_path).resolve()
    if not str(target).startswith(str(base)) or not target.exists():
        return None
    return target.read_text(encoding="utf-8")


def list_workspace_files(session_id: str) -> list:
    """返回工作区所有文件的相对路径。"""
    base = workspace_dir(session_id)
    if not base.exists():
        return []
    files = []
    for p in sorted(base.rglob("*")):
        if p.is_file():
            files.append(str(p.relative_to(base)))
    return files


def list_sessions() -> list:
    """列出所有会话的精简元数据（供历史列表）。"""
    if not config.SESSIONS_DIR.exists():
        return []
    out = []
    for sdir in config.SESSIONS_DIR.iterdir():
        meta = _read_json(sdir / "meta.json", None)
        if meta:
            item = {k: meta[k] for k in ("id", "title", "mode", "stage", "updated_at") if k in meta}
            # 是否有可预览的产物（index.html 存在）
            item["has_app"] = (sdir / "workspace" / "index.html").exists()
            out.append(item)
    return sorted(out, key=lambda m: m.get("updated_at", 0), reverse=True)


# ---------------------------------------------------------------- 运行态（pipeline）

def save_pipeline(session_id: str, nodes: list) -> None:
    """持久化动态节点列表 + 每节点状态，支持暂停后恢复。

    nodes: [{"agent","output","kind","gate","parallel_group","input_from","status"}]
    """
    _write_json(session_dir(session_id) / "pipeline.json", nodes)


def load_pipeline(session_id: str) -> list:
    return _read_json(session_dir(session_id) / "pipeline.json", [])


def save_pending(session_id: str, pending: Optional[dict]) -> None:
    """暂存待用户回答的确认点（None 表示清除）。"""
    path = session_dir(session_id) / "pending.json"
    if pending is None:
        if path.exists():
            path.unlink()
        return
    _write_json(path, pending)


def load_pending(session_id: str) -> Optional[dict]:
    return _read_json(session_dir(session_id) / "pending.json", None)


def save_answer(session_id: str, answer: dict) -> None:
    """存用户对确认点的回答，供恢复时读取。"""
    path = session_dir(session_id) / "answers.json"
    answers = _read_json(path, [])
    answers.append({"answer": answer, "at": _now()})
    _write_json(path, answers)


def latest_answer(session_id: str) -> Optional[dict]:
    answers = _read_json(session_dir(session_id) / "answers.json", [])
    return answers[-1]["answer"] if answers else None

