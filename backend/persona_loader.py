"""Load persona markdown files for agents."""
import os


def load_persona(agent: dict) -> str:
    """
    Load persona content from an agent's configured persona_path.
    Returns empty string if no persona configured.
    """
    persona_path = agent.get("persona_path", "") or ""
    persona_path = persona_path.strip()

    if not persona_path:
        return ""

    # Expand ~ to home directory
    full_path = os.path.expanduser(persona_path)

    try:
        if os.path.exists(full_path):
            with open(full_path, "r", encoding="utf-8") as f:
                content = f.read().strip()
                if content:
                    return content
    except Exception as e:
        return f"[加载人设文件失败: {e}]"

    return ""


def inject_persona(base_prompt: str, agent: dict) -> str:
    """
    Inject persona content at the BEGINNING of the base prompt.
    Returns the combined prompt.
    """
    persona = load_persona(agent)
    if not persona:
        return base_prompt

    # Persona first, then a separator, then the original prompt
    return f"{persona}\n\n---\n\n{base_prompt}"
