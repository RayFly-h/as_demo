// 后端 API + SSE 事件类型
// 子路径部署（BASE_PATH=/atoms_demo）时，API 与预览走同源的 /atoms_demo/api，
// 由 nginx 反代到后端。独立域名部署可用 NEXT_PUBLIC_API_BASE 指定绝对地址。

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ||
  process.env.NEXT_PUBLIC_BASE_PATH ||
  "http://localhost:8000";

export interface AgentDetail {
  id: string;
  name: string;
  role: string;
  icon: string;
  desc?: string;
}

export interface Mode {
  id: string;
  name: string;
  icon: string;
  agents: string[];
  desc: string;
  agent_details?: AgentDetail[];
}

export interface PipelineNode {
  agent: string;
  node: string;
}

export type AgentStatus = "pending" | "running" | "done" | "done_with_warnings" | "skipped" | "failed";

export interface LoomEvent {
  v: number;
  seq: number;
  session: string;
  type: string;
  payload: any;
}

export async function fetchModes(): Promise<Mode[]> {
  const r = await fetch(`${API_BASE}/api/modes`);
  const j = await r.json();
  return j.modes;
}

export async function createSession(mode: string, idea: string): Promise<{ id: string }> {
  const r = await fetch(`${API_BASE}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, idea }),
  });
  if (!r.ok) throw new Error((await r.json()).detail || "创建会话失败");
  return r.json();
}

// 用 fetch 流式读取 SSE（比 EventSource 更可控，支持自定义 header/取消）
export async function runSession(
  sessionId: string,
  onEvent: (e: LoomEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const resp = await fetch(`${API_BASE}/api/sessions/${sessionId}/run`, { signal });
  if (!resp.body) throw new Error("无响应流");
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() || "";
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith("data:")) continue;
      try {
        onEvent(JSON.parse(line.slice(5).trim()));
      } catch {
        /* 忽略半包 */
      }
    }
  }
}

export function previewUrl(sessionId: string): string {
  return `${API_BASE}/api/preview/${sessionId}`;
}

export async function submitAnswer(
  sessionId: string,
  answer: any
): Promise<{ ok: boolean; resume: boolean }> {
  const r = await fetch(`${API_BASE}/api/sessions/${sessionId}/answer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answer }),
  });
  if (!r.ok) throw new Error((await r.json()).detail || "提交失败");
  return r.json();
}

// 迭代修改：流式返回过程事件（补丁优先）
export async function iterateSession(
  sessionId: string,
  instruction: string,
  onEvent: (e: LoomEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const resp = await fetch(`${API_BASE}/api/sessions/${sessionId}/iterate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ instruction }),
    signal,
  });
  if (!resp.body) throw new Error("无响应流");
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() || "";
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith("data:")) continue;
      try {
        onEvent(JSON.parse(line.slice(5).trim()));
      } catch {
        /* 忽略半包 */
      }
    }
  }
}

export async function fetchSnapshots(sessionId: string): Promise<string[]> {
  const r = await fetch(`${API_BASE}/api/sessions/${sessionId}/snapshots`);
  return (await r.json()).snapshots || [];
}

export interface SessionSummary {
  id: string;
  title: string;
  mode: string;
  stage: string;
  updated_at: number;
  has_app?: boolean;
}

export async function listSessions(): Promise<SessionSummary[]> {
  const r = await fetch(`${API_BASE}/api/sessions`);
  return (await r.json()).sessions || [];
}

export async function loadSession(sessionId: string): Promise<any> {
  const r = await fetch(`${API_BASE}/api/sessions/${sessionId}`);
  if (!r.ok) throw new Error("加载会话失败");
  return r.json();
}

export function exportUrl(sessionId: string): string {
  return `${API_BASE}/api/sessions/${sessionId}/export`;
}

// ---------------- Skill 市场 ----------------

export interface Skill {
  id: string;
  name: string;
  description: string;
  agent: string;
  keywords: string[];
  instructions: string;
  builtin: boolean;
  enabled: boolean;
}

export async function listSkills(): Promise<Skill[]> {
  const r = await fetch(`${API_BASE}/api/skills`);
  return (await r.json()).skills || [];
}

export async function uploadSkill(content: string): Promise<Skill> {
  const r = await fetch(`${API_BASE}/api/skills`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.detail || "上传失败");
  return j.skill;
}

export async function toggleSkill(id: string, enabled: boolean): Promise<void> {
  const r = await fetch(`${API_BASE}/api/skills/${id}/toggle`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled }),
  });
  if (!r.ok) throw new Error("操作失败");
}

export async function deleteSkill(id: string): Promise<void> {
  const r = await fetch(`${API_BASE}/api/skills/${id}`, { method: "DELETE" });
  if (!r.ok) throw new Error("删除失败");
}

export async function rollbackSnapshot(
  sessionId: string,
  rev: string
): Promise<void> {
  const r = await fetch(`${API_BASE}/api/sessions/${sessionId}/rollback/${rev}`, {
    method: "POST",
  });
  if (!r.ok) throw new Error("回滚失败");
}
