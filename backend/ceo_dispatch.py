"""Parse <<<CEO_DISPATCH ... >>> blocks from CEO agent replies."""

from __future__ import annotations

import json
import re
from typing import Any

CEO_START = "<<<CEO_DISPATCH"
CEO_END = ">>>"

_BLOCK = re.compile(
    r"<<<CEO_DISPATCH\s*\r?\n([\s\S]*?)\r?\n>>>",
    re.MULTILINE,
)


def parse_ceo_dispatch(raw_text: str) -> tuple[str, list[dict[str, Any]]]:
    """Return (display_text_with_block_removed, dispatch_items). Invalid JSON => []."""
    matches = list(_BLOCK.finditer(raw_text))
    if not matches:
        return raw_text.rstrip(), []

    m = matches[-1]
    inner = m.group(1).strip()
    before = raw_text[: m.start()]
    after = raw_text[m.end() :]
    display_text = (before + after).rstrip()

    items: list[dict[str, Any]] = []
    try:
        data = json.loads(inner)
        if isinstance(data, list):
            for el in data:
                if isinstance(el, dict) and "agent_id" in el and "title" in el:
                    items.append(
                        {
                            "agent_id": str(el["agent_id"]),
                            "title": str(el.get("title", "")),
                            "description": str(el.get("description", "")),
                        }
                    )
    except (json.JSONDecodeError, TypeError, ValueError):
        pass

    return display_text, items
