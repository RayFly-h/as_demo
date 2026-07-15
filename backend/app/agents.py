"""Agent 注册表：功能化命名，6 个专职 agent。

编排器（Orchestrator）本身是代码，不在此列。
"""
from dataclasses import dataclass


@dataclass
class Agent:
    id: str
    name: str
    role: str
    icon: str
    desc: str = ""

    def to_dict(self) -> dict:
        return {"id": self.id, "name": self.name, "role": self.role,
                "icon": self.icon, "desc": self.desc}


AGENTS = {
    "coordinator": Agent("coordinator", "Coordinator", "需求分流与协调", "🧭",
                         "澄清需求、评估复杂度、决定执行路线"),
    "planner":     Agent("planner",     "Planner",     "需求规划",     "📋",
                         "把需求整理成结构化功能规格"),
    "researcher":  Agent("researcher",  "Researcher",  "调研",         "🔬",
                         "联网调研、收集资料与竞品要点"),
    "architect":   Agent("architect",   "Architect",   "架构设计",     "🏗",
                         "定数据模型、接口与页面结构"),
    "builder":     Agent("builder",     "Builder",     "构建",         "⚙️",
                         "根据规格生成与迭代应用代码"),
    "reviewer":    Agent("reviewer",    "Reviewer",    "验收",         "✅",
                         "独立验收，发现问题并驱动修复"),
}


def list_agents() -> list:
    return [a.to_dict() for a in AGENTS.values()]
