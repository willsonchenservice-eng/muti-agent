from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any, Literal

Phase = Literal["running", "needs_user", "completed"]

META_START = "<<<MUTI_TASK_META"
META_END = ">>>"

_VALID_PHASES = frozenset({"running", "needs_user", "completed"})

# Last block wins; inner content is JSON between delimiters.
_META_BLOCK = re.compile(
    r"<<<MUTI_TASK_META\s*\r?\n([\s\S]*?)\r?\n>>>",
    re.MULTILINE,
)


@dataclass
class MutiMetaResult:
    display_text: str
    raw_text: str
    phase: Phase | None
    summary: str | None
    questions: str | None
    meta_json: dict[str, Any] | None


def parse_muti_task_meta(raw_text: str) -> MutiMetaResult:
    """Extract last META block; strip from display_text. Invalid JSON or phase => phase None."""
    matches = list(_META_BLOCK.finditer(raw_text))
    if not matches:
        return MutiMetaResult(
            display_text=raw_text.rstrip(),
            raw_text=raw_text,
            phase=None,
            summary=None,
            questions=None,
            meta_json=None,
        )

    m = matches[-1]
    inner = m.group(1).strip()
    before = raw_text[: m.start()]
    after = raw_text[m.end() :]
    display_text = (before + after).rstrip()

    meta_json: dict[str, Any] | None = None
    phase: Phase | None = None
    summary: str | None = None
    questions: str | None = None

    try:
        data = json.loads(inner)
        if isinstance(data, dict):
            meta_json = data
            p = data.get("phase")
            if isinstance(p, str) and p in _VALID_PHASES:
                phase = p  # type: ignore[assignment]
            if "summary" in data and data["summary"] is not None:
                summary = str(data["summary"])
            if "questions" in data and data["questions"] is not None:
                questions = str(data["questions"])
    except (json.JSONDecodeError, TypeError, ValueError):
        pass

    return MutiMetaResult(
        display_text=display_text,
        raw_text=raw_text,
        phase=phase,
        summary=summary,
        questions=questions,
        meta_json=meta_json,
    )
