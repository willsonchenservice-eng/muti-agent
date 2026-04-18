# muti-agent — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the approved spec (`docs/superpowers/specs/2026-04-18-muti-agent-design.md`): `MUTI_TASK_META` parsing, task status transitions (including `awaiting_user` / `completed`), list feed over WebSocket, Claude-style light UI across shell + task views, shared agent instructions for Claude Code + Hermes, optional PTY panel on task page with matching xterm theme, and pytest coverage for the meta parser plus one integration path per agent type (mocked runners where needed).

**Architecture:** Add a pure `muti_meta` module for parse + strip (TDD first). Centralize `MUTI_INSTRUCTIONS` text in `agent_prompts.py` and prepend/append to every user payload sent to `run_claude_code` / `run_hermes`. After each agent round-trip, parse `full_text`, persist **full** agent text in `messages.content`, compute stripped display text for WebSocket `done` payloads, update `tasks.status` + optional `tasks.last_summary`, call `broadcast_tasks_feed()`, and extend task WebSocket protocol. Add `/ws/tasks-feed` for Dashboard live refresh. Frontend: shared layout tokens (Tailwind classes + `index.css`), map internal statuses to four list labels, connect feed WebSocket, TaskPage message model carries optional `rawContent` for the “show meta” toggle. Integrate `PTYManager` from `pty_manager.py` with a new WebSocket route and a bottom panel on `TaskPage` if not already wired (current repo: **PTY backend exists but is not imported in `main.py`; TaskPage has no terminal** — this plan adds them).

**Tech Stack:** Python 3.11+, FastAPI, aiosqlite, uvicorn; React 18, Vite, Tailwind, xterm.js (already in `package.json`). Tests: `pytest` + `pytest-asyncio` (add to dev requirements).

---

## File map (create / modify)

| Path | Role |
|------|------|
| `backend/muti_meta.py` | Parse/strip `<<<MUTI_TASK_META` … `>>>` |
| `backend/agent_prompts.py` | Shared instruction block for both runners |
| `backend/task_feed.py` | Connected `WebSocket` clients + `broadcast_tasks_invalidate()` |
| `backend/tests/test_muti_meta.py` | Unit tests for parser |
| `backend/database.py` | Schema + migration: `tasks.last_summary`, ensure `session_id` migration pattern |
| `backend/main.py` | Meta integration, statuses, list WS, PTY WS, prompt injection, failed handling |
| `backend/requirements.txt` | Add `pytest`, `pytest-asyncio` (optional line comment for dev) |
| `frontend/src/types.ts` | Extended statuses, WS payload types |
| `frontend/src/api.ts` | If needed: base URL for WS from `import.meta.env` |
| `frontend/src/App.tsx` | Light shell: sidebar, main bg |
| `frontend/src/pages/Dashboard.tsx` | Light theme, four labels, tasks-feed WS |
| `frontend/src/pages/TaskPage.tsx` | Light chat, raw toggle, optional PTY split + xterm theme |
| `frontend/src/pages/AgentsPage.tsx` | Light theme pass |
| `frontend/src/index.css` | Global tokens, xterm scrollbar (adjust for light) |
| `docs/superpowers/specs/2026-04-18-muti-agent-design.md` | Reference only |

---

### Task 1: Meta parser module + failing tests

**Files:**
- Create: `backend/muti_meta.py`
- Create: `backend/tests/test_muti_meta.py`
- Modify: `backend/requirements.txt`

Add to `requirements.txt`:

```
pytest==8.3.0
pytest-asyncio==0.24.0
```

**`backend/muti_meta.py`** (initial API):

```python
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any, Literal

Phase = Literal["running", "needs_user", "completed"]

META_START = "<<<MUTI_TASK_META"
META_END = ">>>"


@dataclass
class MutiMetaResult:
    display_text: str
    raw_text: str
    phase: Phase | None
    summary: str | None
    questions: str | None
    meta_json: dict[str, Any] | None


def parse_muti_task_meta(raw_text: str) -> MutiMetaResult:
    """Extract last META block; strip from display_text. Invalid JSON => phase None."""
    ...
```

Implement `parse_muti_task_meta` with regex or rfind: last `META_START` through line containing `META_END`; JSON between newlines; `display_text` = raw with that whole block removed (strip trailing whitespace).

**`backend/tests/test_muti_meta.py`:**

```python
from muti_meta import parse_muti_task_meta, META_START

def test_completed_with_strip():
    raw = "Done.\n" + META_START + "\n" + '{"phase":"completed","summary":"ok"}\n' + META_END
    r = parse_muti_task_meta(raw)
    assert "MUTI_TASK_META" not in r.display_text
    assert r.phase == "completed"
    assert r.summary == "ok"

def test_needs_user():
    raw = "Need path.\n<<<MUTI_TASK_META\n{\"phase\":\"needs_user\",\"questions\":\"which dir?\"}\n>>>"
    r = parse_muti_task_meta(raw)
    assert r.phase == "needs_user"

def test_invalid_json_keeps_phase_none():
    raw = "x\n<<<MUTI_TASK_META\n{bad\n>>>"
    r = parse_muti_task_meta(raw)
    assert r.phase is None

def test_last_meta_wins():
    raw = 'a\n<<<MUTI_TASK_META\n{"phase":"needs_user"}\n>>>\nb\n<<<MUTI_TASK_META\n{"phase":"completed","summary":"z"}\n>>>'
    r = parse_muti_task_meta(raw)
    assert r.phase == "completed"
```

- [ ] **Step 1:** Add files with `test_completed_with_strip` only (implementation stub raising `NotImplementedError`).
- [ ] **Step 2:** Run `cd backend && python -m pytest tests/test_muti_meta.py::test_completed_with_strip -v` — expect FAIL.
- [ ] **Step 3:** Implement parser until that test passes.
- [ ] **Step 4:** Add remaining tests; run full file — expect PASS.
- [ ] **Step 5:** Commit: `git add backend/muti_meta.py backend/tests/test_muti_meta.py backend/requirements.txt && git commit -m "feat: MUTI_TASK_META parser with tests"`

---

### Task 2: Agent instruction block

**Files:**
- Create: `backend/agent_prompts.py`

```python
MUTI_INSTRUCTIONS = '''
## Task protocol (required)
At the END of every assistant reply, append exactly one block:

<<<MUTI_TASK_META
{"phase":"needs_user"|"completed"|"running", "summary":"...", "questions":"..."}
>>>

Rules:
- Use phase "needs_user" when you must ask the user for information before continuing.
- Use phase "completed" when the assigned task goal is fully done; set "summary" to one short sentence.
- Use phase "running" only if you must continue in the same turn without user input (rare).
- The JSON must be valid. Do not omit the delimiters.
'''

def augment_user_message(user_text: str) -> str:
    return user_text.strip() + "\n\n" + MUTI_INSTRUCTIONS.strip()
```

Wire **later** in `run_claude_code` / `run_hermes` callers — not in this task’s commit if you prefer atomicity; minimum is file exists and unit test optional: `assert "MUTI_TASK_META" in augment_user_message("hi")`.

- [ ] **Step 1:** Add file.
- [ ] **Step 2:** Commit: `git commit -m "feat: shared MUTI instructions for agents"`

---

### Task 3: Database — `last_summary` + migration

**Files:**
- Modify: `backend/database.py`
- Modify: `backend/main.py` (lifespan migration only)

In `init_db` after existing script, run `ALTER TABLE tasks ADD COLUMN last_summary TEXT` in a try/except (same pattern as `session_id` in `main.py` lifespan).

Expose helper `async def migrate()` if cleaner.

- [ ] **Step 1:** Add migration in lifespan or `init_db`.
- [ ] **Step 2:** Run app once: `cd backend && uvicorn main:app` — expect no crash (Ctrl+C).
- [ ] **Step 3:** Commit: `git commit -m "feat: tasks.last_summary column"`

---

### Task 4: Integrate parser + prompts + status updates in `main.py`

**Files:**
- Modify: `backend/main.py`
- Modify: `backend/agent_prompts.py` (import augment)

**Behavior:**

1. Import `parse_muti_task_meta`, `augment_user_message`.
2. Replace every `user_message` / `content` / `desc` passed into `run_claude_code` / `run_hermes` with `augment_user_message(...)` (both `send_message` and `_trigger_first_message`).
3. After `full_text` is assembled, `meta = parse_muti_task_meta(full_text)`. Save to DB **full** `full_text` in `messages` (agent role) as today.
4. Map `meta.phase`:
   - `needs_user` → `UPDATE tasks SET status='awaiting_user', ...`
   - `completed` → `status='completed'`, `last_summary=meta.summary`
   - `running` or `None` → after success without error, use `status='ready'` (keep existing idle semantics) **unless** you prefer `running` only during subprocess; spec’s list mapping uses four **labels** — map `ready`+generating=false as “进行中/空闲” vs `awaiting_user` clearly.
5. On exception path: `status='failed'` (already partial — add).
6. WebSocket `done` payload: send `content: meta.display_text`, `rawContent: full_text` (new fields for frontend).

**Status enum values** — extend frontend to include `awaiting_user`; keep `ready` for “idle, not waiting on clarification”.

Pseudo-diff for agent insert (conceptual):

```python
meta = parse_muti_task_meta(full_text)
new_status = "ready"
if meta.phase == "needs_user":
    new_status = "awaiting_user"
elif meta.phase == "completed":
    new_status = "completed"
# elif meta.phase == "running": leave ready or running — pick one consistent rule
await db.execute(
    "UPDATE tasks SET status=?, updated_at=?, last_summary=? WHERE id=?",
    new_status, now(), meta.summary if meta.phase == "completed" else None, tid,
)
```

7. When user sends a new message, set status to `running` at start (already).

- [ ] **Step 1:** Implement integration in `send_message` only; manual test with real `claude` if available.
- [ ] **Step 2:** Duplicate for `_trigger_first_message`.
- [ ] **Step 3:** Commit: `git commit -m "feat: apply MUTI meta to task status and WS done payload"`

---

### Task 5: Task list WebSocket feed

**Files:**
- Create: `backend/task_feed.py`
- Modify: `backend/main.py`

`task_feed.py`:

```python
from fastapi import WebSocket
from typing import List

_clients: List[WebSocket] = []

def register(ws: WebSocket):
    _clients.append(ws)

def unregister(ws: WebSocket):
    if ws in _clients:
        _clients.remove(ws)

async def broadcast_tasks_invalidate():
    import json
    dead = []
    for ws in list(_clients):
        try:
            await ws.send_json({"type": "invalidate"})
        except Exception:
            dead.append(ws)
    for ws in dead:
        unregister(ws)
```

Add `@app.websocket("/ws/tasks-feed")`: accept, register, on disconnect unregister; optional ping loop not required for MVP.

Call `await broadcast_tasks_invalidate()` after any `UPDATE tasks` that affects list (create/delete/status/meta) — from `create_task`, `delete_task`, and agent completion paths.

- [ ] **Step 1:** Add feed + hooks.
- [ ] **Step 2:** Manual test: two browser tabs on Dashboard, complete a task in another tab — after WS message, second tab refetches (`invalidate` → `getTasks()`).
- [ ] **Step 3:** Commit: `git commit -m "feat: WebSocket tasks-feed invalidate"`

---

### Task 6: Frontend — types, feed, list labels

**Files:**
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/pages/Dashboard.tsx`

1. Extend `TaskStatus` with `awaiting_user` (and keep others).
2. `listDisplayLabel(status: TaskStatus): string` mapping spec four labels:
   - `running` → 进行中
   - `awaiting_user` → 待你回复
   - `completed` → 已完成
   - `failed` → 失败
   - `pending`, `ready`, `stopped` → map into closest (e.g. `ready` → 进行中 or 空闲 — **document choice in code comment**; recommend `ready` → 进行中 for “alive” feel)

3. `useEffect` in Dashboard: `const ws = new WebSocket("ws://localhost:8000/ws/tasks-feed")`, on `invalidate` call `load()`.

- [ ] **Step 1:** Types + Dashboard WS.
- [ ] **Step 2:** Commit: `git commit -m "feat: task list feed + status labels"`

---

### Task 7: Claude light theme (App, Dashboard, Agents, TaskPage shell)

**Files:**
- Modify: `frontend/src/App.tsx`, `Dashboard.tsx`, `AgentsPage.tsx`, `TaskPage.tsx`, `frontend/src/index.css`

Palette suggestion (Tailwind arbitrary OK): background `#fafafa`, sidebar `#f4f4f5`, border `#e4e4e7`, primary text `#18181b`, accent orange `#c15f3c` or Claude-like burnt orange for primary buttons (replace indigo).

- Sidebar: light bg, dark text, active item subtle highlight (`bg-zinc-200`).
- Main: white / off-white.
- Cards: white with `border border-zinc-200 shadow-sm`.

- [ ] **Step 1:** Update `App.tsx` sidebar + main classes.
- [ ] **Step 2:** Dashboard + modal form light styling.
- [ ] **Step 3:** AgentsPage + TaskPage header/chat/input.
- [ ] **Step 4:** Commit: `git commit -m "style: Claude-like light theme shell"`

---

### Task 8: TaskPage — display text, raw meta toggle

**Files:**
- Modify: `frontend/src/pages/TaskPage.tsx`

1. Extend handling of `msg.type === "done"` to read `rawContent` if present; store in message map: `{ ..., rawContent?: string }`.
2. Default render uses `content` (already stripped server-side).
3. Checkbox or toggle: “显示协议 meta”，`localStorage.setItem("muti_show_meta", "1"|"0")`. When on, render `rawContent ?? content`.

- [ ] **Step 1:** Implement toggle + persistence.
- [ ] **Step 2:** Commit: `git commit -m "feat: optional raw meta display toggle"`

---

### Task 9: PTY WebSocket + TaskPage terminal panel

**Files:**
- Modify: `backend/main.py`
- Modify: `frontend/src/pages/TaskPage.tsx`
- Modify: `frontend/package.json` (already has xterm — verify)

1. `from pty_manager import PTYManager` — module-level `pty_manager = PTYManager()`.
2. `@app.websocket("/ws/pty/{tid}")`: on connect, load task → `cwd`, spawn default shell `["/bin/zsh"]` or `["/bin/bash"]` with `os.environ.get("SHELL","/bin/bash")`; subscribe to PTYSession queue, forward bytes as JSON `{type:"bytes", "data": "<base64>"}` or binary frame — **prefer** base64 JSON for simplicity in browser.
3. Receive JSON `{type:"input", "data":"..."}` for user typing; `{type:"resize", "rows", "cols"}`.

4. TaskPage: bottom `div` 40% height with `Terminal` from `@xterm/xterm` + `FitAddon`, light theme options (`theme: { background: "#fafafa", foreground: "#3f3f46", ... }`).

5. `useEffect` opens second WebSocket to `ws://localhost:8000/ws/pty/${id}` when `id` set.

- [ ] **Step 1:** Backend route + minimal echo test with `websocat` or browser.
- [ ] **Step 2:** Frontend xterm wired.
- [ ] **Step 3:** Commit: `git commit -m "feat: task PTY panel with light xterm theme"`

---

### Task 10: Hermes + Claude parity check

**Files:**
- Modify: `backend/main.py` (ensure both branches call `augment_user_message`)

Add a short **manual checklist** in commit message or `README` snippet: run one task with `claude_code` and one with `hermes`, confirm meta block appears in raw and statuses update.

Optional automated: mock `run_claude_code` to return fixed string with meta — integration test (out of scope if timeboxed; note in plan follow-up).

- [ ] **Step 1:** Grep both code paths use `augment_user_message`.
- [ ] **Step 2:** Commit: `git commit -m "chore: verify hermes/claude instruction parity"`

---

## Plan self-review

| Spec section | Covered by |
|--------------|------------|
| 3.1 Meta format | Task 1, 4 |
| 3.4 Agent parity | Task 2, 4, 10 |
| 4.1 States + B follow-up | Task 4, 6 |
| 4.2 List WS | Task 5, 6 |
| 5.1 Light UI | Task 7 |
| 5.3 PTY | Task 9 |
| 3 meta display C | Task 8 |
| §7 Tests | Task 1 (parser); integration manual Task 10 |

**Placeholder scan:** No TBD tasks; file paths concrete.

**Consistency:** `awaiting_user` used in DB and TypeScript; WS `done` fields `content` / `rawContent` documented.

---

## Execution handoff

Plan complete and saved to `docs/superpowers/plans/2026-04-18-muti-agent.md`.

**Two execution options:**

1. **Subagent-Driven (recommended)** — Fresh subagent per task, review between tasks, fast iteration. **REQUIRED SUB-SKILL:** `superpowers:subagent-driven-development`.

2. **Inline Execution** — Same session, `superpowers:executing-plans`, batched steps with checkpoints.

Which approach do you want?
