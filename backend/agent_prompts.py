from persona_loader import inject_persona

MUTI_INSTRUCTIONS = """
## Task protocol (required)
At the END of every assistant reply, append exactly one block:

<<<MUTI_TASK_META
{"phase": "needs_user" | "completed" | "running", "summary": "...", "questions": "..."}
>>>

Rules:
- Use phase "needs_user" when you must ask the user for information before continuing.
- Use phase "completed" when the assigned task goal is fully done; set "summary" to one short sentence.
- Use phase "running" only if you must continue in the same turn without user input (rare).
- The JSON must be valid. Do not omit the delimiters.
""".strip()


def augment_user_message(user_text: str, agent: dict = None) -> str:
    """Augment user message with task protocol and agent persona."""
    base_msg = user_text.strip() + "\n\n" + MUTI_INSTRUCTIONS
    if agent:
        return inject_persona(base_msg, agent)
    return base_msg
