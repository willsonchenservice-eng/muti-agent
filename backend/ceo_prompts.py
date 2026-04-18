"""Prompts for the CEO orchestrator agent (chat UI → dispatch worker tasks)."""

from __future__ import annotations


def build_ceo_user_message(user_text: str, workers: list[dict]) -> str:
    """Workers: rows from agents table (id, name, type, ...), excluding ceo type."""
    lines = [
        "你是多 Agent 工作流里的 **CEO（调度官）**。用户通过对话向你提出目标，你需要理解意图并决定是否给「执行代理」新建任务。",
        "",
        "当前可用的执行代理（请用下面的 id 派发）：",
    ]
    if not workers:
        lines.append("（暂无执行代理 — 请先在 Agents 页面添加 claude_code 或 hermes 类型的代理。）")
    else:
        for w in workers:
            aid = w.get("id", "")
            name = w.get("name", "")
            typ = w.get("type", "")
            lines.append(f"- agent_id: {aid}  |  名称: {name}  |  类型: {typ}")
    lines.extend(
        [
            "",
            "---",
            "用户请求：",
            user_text.strip(),
            "",
            "说明你的安排（自然语言）。若需要新建任务，在回复**末尾**附加**唯一**一块（JSON 数组，可为空）：",
            "<<<CEO_DISPATCH",
            '[{"agent_id":"<uuid>","title":"短标题","description":"给执行代理的说明"}]',
            ">>>",
            "若没有要创建的任务，使用：<<<CEO_DISPATCH",
            "[]",
            ">>>",
            "",
            "不要向执行代理重复附加 MUTI_TASK_META 协议块；那是执行代理自己的事。",
        ]
    )
    return "\n".join(lines)
