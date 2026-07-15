"""三种运行模式 = 三条 pipeline。见 TECH_PROPOSAL.md §5A。

M0 阶段：dev 模式完整实现（Builder 生成 single_page）。
team / research 模式的节点已定义，编排逐步在后续里程碑接入。
"""
from dataclasses import dataclass, field
from typing import List, Union


@dataclass
class Node:
    agent: str
    output: str
    input_from: Union[str, List[str]] = "user"
    kind: str = "run"          # run | triage
    gate: bool = False          # True = 完成后暂停等用户确认
    parallel_group: str = ""


PIPELINES = {
    # 开发模式：单 agent，一步生成
    "dev": [
        Node("builder", output="code", input_from="user"),
    ],
    # 团队模式：Coordinator 先分流，后续节点由编排器动态展开
    "team": [
        Node("coordinator", output="route", kind="triage"),
    ],
    # 深度研究模式：先出报告，gate 处确认是否转网站
    "research": [
        Node("researcher", output="report", input_from="user"),
        Node("builder", output="code", input_from="report", gate=True),
    ],
}


def team_nodes_after_triage(complexity: str) -> list:
    """团队模式分流后按复杂度展开节点。"""
    if complexity == "simple":
        return [Node("builder", output="code"), Node("reviewer", output="review")]
    # complex：需求规划与调研并行 → 架构 → 构建 → 验收
    return [
        Node("planner", output="brief", parallel_group="discovery"),
        Node("researcher", output="report", parallel_group="discovery"),
        Node("architect", output="blueprint", input_from=["brief", "report"]),
        Node("builder", output="code"),
        Node("reviewer", output="review"),
    ]


MODES = [
    {"id": "dev", "name": "开发模式", "icon": "⚙️",
     "agents": ["builder"], "desc": "单 agent 快速生成，适合简单页 / 原型"},
    {"id": "team", "name": "团队模式", "icon": "👥",
     "agents": ["coordinator", "planner", "researcher", "architect", "builder", "reviewer"],
     "desc": "多 agent 协同：分流 → 规划/调研 → 架构 → 构建 → 验收"},
    {"id": "research", "name": "深度研究模式", "icon": "🔬",
     "agents": ["researcher", "builder"], "desc": "联网调研出报告，可一键转网站"},
]


def get_modes() -> list:
    """返回模式列表，每个模式带上其 agent 的完整信息（角色/描述/图标）。"""
    from app.agents import AGENTS
    out = []
    for m in MODES:
        item = dict(m)
        item["agent_details"] = [
            AGENTS[aid].to_dict() for aid in m["agents"] if aid in AGENTS
        ]
        out.append(item)
    return out


def node_to_dict(n: Node, status: str = "pending") -> dict:
    return {
        "agent": n.agent, "output": n.output, "input_from": n.input_from,
        "kind": n.kind, "gate": n.gate, "parallel_group": n.parallel_group,
        "status": status,
    }


def dict_to_node(d: dict) -> Node:
    return Node(
        agent=d["agent"], output=d["output"], input_from=d.get("input_from", "user"),
        kind=d.get("kind", "run"), gate=d.get("gate", False),
        parallel_group=d.get("parallel_group", ""),
    )
