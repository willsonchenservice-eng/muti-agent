import asyncio
import base64
import json
import logging
import os
import re
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Optional

from fastapi import Body, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from agent_prompts import augment_user_message
from ceo_dispatch import parse_ceo_dispatch
from ceo_prompts import build_ceo_review_prompt, build_ceo_user_message
from database import db, init_db
from muti_meta import parse_muti_task_meta
from pty_manager import PTYManager
from task_feed import broadcast_tasks_invalidate, register as register_task_feed, unregister as unregister_task_feed

logger = logging.getLogger("uvicorn.error")

pty_manager = PTYManager()

# One lock per task to prevent concurrent generation
_task_locks: dict[str, asyncio.Lock] = {}


def get_lock(tid: str) -> asyncio.Lock:
    if tid not in _task_locks:
        _task_locks[tid] = asyncio.Lock()
    return _task_locks[tid]


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    # Add session_id column if missing (migration)
    try:
        await db._conn.execute("ALTER TABLE tasks ADD COLUMN session_id TEXT")
        await db._conn.commit()
    except Exception:
        pass
    try:
        await db._conn.execute("ALTER TABLE tasks ADD COLUMN last_summary TEXT")
        await db._conn.commit()
    except Exception:
        pass
    try:
        await db._conn.execute("ALTER TABLE tasks ADD COLUMN parent_task_id TEXT")
        await db._conn.commit()
    except Exception:
        pass
    yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"]
)


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _display_agent_text(raw: str) -> str:
    """Strip CEO dispatch block, then MUTI meta, for UI."""
    t, _ = parse_ceo_dispatch(raw)
    return parse_muti_task_meta(t).display_text


def _message_for_client(m: dict) -> dict:
    """Agent messages: expose stripped content + rawContent for optional meta toggle."""
    out = {**m}
    if out.get("role") == "agent" and out.get("content"):
        raw = out["content"]
        out["rawContent"] = raw
        out["content"] = _display_agent_text(raw)
    return out


async def _persist_agent_reply(
    websocket: WebSocket,
    tid: str,
    task: dict,
    agent_msg_id: str,
    full_text: str,
    session_id: Optional[str],
    new_session_id: Optional[str],
) -> None:
    meta = parse_muti_task_meta(full_text)
    display_out = _display_agent_text(full_text)
    await db.execute(
        "INSERT INTO messages (id, task_id, role, content, timestamp) VALUES (?,?,'agent',?,?)",
        agent_msg_id, tid, full_text, now(),
    )
    if new_session_id and new_session_id != session_id:
        task["session_id"] = new_session_id
        await db.execute(
            "UPDATE tasks SET session_id=?, updated_at=? WHERE id=?",
            new_session_id, now(), tid,
        )

    if meta.phase == "completed":
        await db.execute(
            "UPDATE tasks SET status='completed', updated_at=?, last_summary=? WHERE id=?",
            now(), meta.summary, tid,
        )
    elif meta.phase == "needs_user":
        await db.execute(
            "UPDATE tasks SET status='awaiting_user', updated_at=? WHERE id=?",
            now(), tid,
        )
    else:
        await db.execute(
            "UPDATE tasks SET status='ready', updated_at=? WHERE id=?",
            now(), tid,
        )

    await broadcast_tasks_invalidate()

    await websocket.send_json({
        "type": "done",
        "id": agent_msg_id,
        "content": display_out,
        "rawContent": full_text,
    })
    await websocket.send_json({"type": "status", "generating": False})


# ── Agents ────────────────────────────────────────────────────────────────────

@app.get("/api/agents")
async def list_agents():
    rows = await db.fetch_all("SELECT * FROM agents ORDER BY created_at DESC")
    return [dict(r) for r in rows]


@app.post("/api/agents", status_code=201)
async def create_agent(data: dict):
    aid = str(uuid.uuid4())
    await db.execute(
        "INSERT INTO agents (id, name, type, working_dir, extra_args, persona_path, created_at) VALUES (?,?,?,?,?,?,?)",
        aid, data["name"], data["type"],
        data.get("working_dir", "~"),
        json.dumps(data.get("extra_args", [])),
        data.get("persona_path", ""),
        now(),
    )
    return {"id": aid}


@app.put("/api/agents/{aid}")
async def update_agent(aid: str, data: dict):
    await db.execute(
        "UPDATE agents SET name=?, type=?, working_dir=?, extra_args=?, persona_path=? WHERE id=?",
        data["name"], data["type"],
        data.get("working_dir", "~"),
        json.dumps(data.get("extra_args", [])),
        data.get("persona_path", ""),
        aid,
    )
    return {"ok": True}


@app.delete("/api/agents/{aid}")
async def delete_agent(aid: str):
    await db.execute("DELETE FROM agents WHERE id=?", aid)
    return {"ok": True}


# ── Tasks ─────────────────────────────────────────────────────────────────────

@app.get("/api/tasks")
async def list_tasks():
    rows = await db.fetch_all("""
        SELECT t.id, t.title, t.description, t.status, t.created_at, t.updated_at,
               t.last_summary,
               a.name AS agent_name, a.type AS agent_type
        FROM tasks t LEFT JOIN agents a ON t.agent_id = a.id
        ORDER BY t.created_at DESC
    """)
    return [dict(r) for r in rows]


@app.post("/api/tasks", status_code=201)
async def create_task(data: dict):
    tid = str(uuid.uuid4())
    t = now()
    await db.execute(
        "INSERT INTO tasks (id, title, description, agent_id, status, output_log, created_at, updated_at)"
        " VALUES (?,?,?,?,'pending','',?,?)",
        tid, data["title"], data.get("description", ""), data["agent_id"], t, t,
    )
    await broadcast_tasks_invalidate()
    return {"id": tid}


@app.get("/api/tasks/{tid}")
async def get_task(tid: str):
    row = await db.fetch_one("""
        SELECT t.*, a.name AS agent_name, a.type AS agent_type, a.working_dir, a.extra_args
        FROM tasks t LEFT JOIN agents a ON t.agent_id = a.id
        WHERE t.id = ?
    """, tid)
    if not row:
        raise HTTPException(404)
    result = dict(row)
    msgs = await db.fetch_all(
        "SELECT * FROM messages WHERE task_id=? ORDER BY timestamp", tid
    )
    result["messages"] = [_message_for_client(dict(m)) for m in msgs]
    if result.get("agent_type") == "ceo":
        result["orchestration_children"] = await _orchestration_children(tid)
    return result


async def _orchestration_children(parent_tid: str) -> list[dict]:
    """Child tasks dispatched from a CEO task, with result excerpts."""
    rows = await db.fetch_all(
        """
        SELECT t.id, t.title, t.description, t.status, t.last_summary, t.updated_at, t.created_at,
               a.name AS agent_name, a.type AS agent_type
        FROM tasks t LEFT JOIN agents a ON t.agent_id = a.id
        WHERE t.parent_task_id = ?
        ORDER BY t.created_at ASC
        """,
        parent_tid,
    )
    out: list[dict] = []
    for r in rows:
        d = dict(r)
        last_agent = await db.fetch_one(
            """
            SELECT content FROM messages
            WHERE task_id=? AND role='agent'
            ORDER BY timestamp DESC LIMIT 1
            """,
            d["id"],
        )
        excerpt = ""
        if last_agent:
            excerpt = _display_agent_text(dict(last_agent)["content"])
            if len(excerpt) > 1200:
                excerpt = excerpt[:1200] + "…"
        d["result_excerpt"] = excerpt or None
        out.append(d)
    return out


@app.get("/api/tasks/{tid}/orchestration")
async def get_orchestration(tid: str):
    """Lightweight poll for CEO child task statuses (same shape as get_task.orchestration_children)."""
    row = await db.fetch_one(
        "SELECT t.id, a.type AS agent_type FROM tasks t LEFT JOIN agents a ON t.agent_id = a.id WHERE t.id=?",
        tid,
    )
    if not row:
        raise HTTPException(404)
    if dict(row).get("agent_type") != "ceo":
        raise HTTPException(400, "仅 CEO 任务有编排视图")
    return {"children": await _orchestration_children(tid)}


@app.delete("/api/tasks/{tid}")
async def delete_task(tid: str):
    await db.execute("DELETE FROM messages WHERE task_id=?", tid)
    await db.execute("DELETE FROM tasks WHERE id=?", tid)
    await broadcast_tasks_invalidate()
    return {"ok": True}


@app.post("/api/tasks/{tid}/manual-complete")
async def manual_complete_task(tid: str, data: dict = Body(default_factory=dict)):
    """Human override: mark task completed without MUTI meta."""
    row = await db.fetch_one("SELECT id FROM tasks WHERE id=?", tid)
    if not row:
        raise HTTPException(404)
    summary = (data.get("summary") or "").strip()
    if summary:
        await db.execute(
            "UPDATE tasks SET status='completed', updated_at=?, last_summary=? WHERE id=?",
            now(), summary, tid,
        )
    else:
        await db.execute(
            "UPDATE tasks SET status='completed', updated_at=? WHERE id=?",
            now(), tid,
        )
    await broadcast_tasks_invalidate()
    return {"ok": True}


@app.post("/api/tasks/{tid}/ceo-review")
async def ceo_review_task(tid: str):
    """Run CEO checklist over child tasks; appends user line + agent review to the CEO task."""
    row = await db.fetch_one(
        """
        SELECT t.*, a.type AS agent_type, a.working_dir, a.extra_args
        FROM tasks t LEFT JOIN agents a ON t.agent_id = a.id
        WHERE t.id = ?
        """,
        tid,
    )
    if not row:
        raise HTTPException(404)
    task = dict(row)
    if task.get("agent_type") != "ceo":
        raise HTTPException(400, "仅 CEO 任务可执行检查")

    lock = get_lock(tid)
    async with lock:
        children = await _orchestration_children(tid)
        if not children:
            raise HTTPException(400, "暂无子任务，无法检查")

        cwd = os.path.expanduser(task.get("working_dir") or "~")
        extra_args = json.loads(task.get("extra_args") or "[]")
        session_id = task.get("session_id")

        blocks = _format_children_for_ceo_review(children)
        prompt = build_ceo_review_prompt(blocks, dict(task))

        uid = str(uuid.uuid4())
        await db.execute(
            "INSERT INTO messages (id, task_id, role, content, timestamp) VALUES (?,?,'user',?,?)",
            uid,
            tid,
            "（系统）请根据当前子任务列表与执行摘录，输出 CEO 检查结论。",
            now(),
        )
        await db.execute(
            "UPDATE tasks SET status='running', updated_at=? WHERE id=?",
            now(),
            tid,
        )

        agent_msg_id = str(uuid.uuid4())
        full_text = ""

        async def on_chunk(text: str):
            nonlocal full_text
            full_text += text

        try:
            full_text, new_sid = await run_claude_code(
                prompt, cwd, extra_args, session_id, on_chunk
            )
        except Exception as e:
            logger.error(f"CEO review error: {e}")
            await db.execute(
                "UPDATE tasks SET status='failed', updated_at=? WHERE id=?",
                now(),
                tid,
            )
            await broadcast_tasks_invalidate()
            raise HTTPException(500, detail=str(e)) from e

        await db.execute(
            "INSERT INTO messages (id, task_id, role, content, timestamp) VALUES (?,?,'agent',?,?)",
            agent_msg_id,
            tid,
            full_text,
            now(),
        )
        if new_sid and new_sid != session_id:
            await db.execute(
                "UPDATE tasks SET session_id=?, updated_at=? WHERE id=?",
                new_sid,
                now(),
                tid,
            )
        await db.execute(
            "UPDATE tasks SET status='ready', updated_at=? WHERE id=?",
            now(),
            tid,
        )
        await broadcast_tasks_invalidate()

    return {"ok": True}


@app.websocket("/ws/tasks-feed")
async def tasks_feed_ws(websocket: WebSocket):
    await websocket.accept()
    register_task_feed(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        unregister_task_feed(websocket)


@app.websocket("/ws/pty/{tid}")
async def pty_ws(websocket: WebSocket, tid: str):
    await websocket.accept()
    row = await db.fetch_one(
        """
        SELECT t.id, a.working_dir FROM tasks t
        LEFT JOIN agents a ON t.agent_id = a.id WHERE t.id = ?
        """,
        tid,
    )
    if not row:
        await websocket.close(code=4004)
        return
    cwd = os.path.expanduser(dict(row).get("working_dir") or "~")
    shell = os.environ.get("SHELL", "/bin/bash")
    session = pty_manager.create_session(tid, [shell], cwd)
    session.start()
    read_task = asyncio.create_task(session.read_loop())
    queue = session.subscribe()

    async def pump_out() -> None:
        try:
            while True:
                data = await queue.get()
                if not data:
                    break
                await websocket.send_json(
                    {"type": "bytes", "data": base64.b64encode(data).decode("ascii")}
                )
        except Exception:
            pass

    pump_task = asyncio.create_task(pump_out())
    try:
        while True:
            msg = await websocket.receive_json()
            mtype = msg.get("type")
            if mtype == "input" and isinstance(msg.get("text"), str):
                session.write(msg["text"])
            elif mtype == "resize":
                rows = int(msg.get("rows") or 24)
                cols = int(msg.get("cols") or 80)
                session.resize(rows, cols)
    except WebSocketDisconnect:
        pass
    finally:
        pty_manager.remove_session(tid)
        read_task.cancel()
        pump_task.cancel()


# ── Agent runner ──────────────────────────────────────────────────────────────

async def run_claude_code(
    user_message: str,
    working_dir: str,
    extra_args: list,
    session_id: Optional[str],
    on_chunk,
) -> tuple[str, Optional[str]]:
    """Run claude -p, stream text chunks via on_chunk, return (full_text, new_session_id)."""
    cmd = [
        "claude", "-p", user_message,
        "--output-format", "stream-json",
        "--verbose",
    ] + extra_args
    if session_id:
        cmd += ["--resume", session_id]

    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        cwd=working_dir,
    )

    full_text = ""
    new_session_id = session_id

    assert proc.stdout is not None
    async for raw_line in proc.stdout:
        line = raw_line.decode("utf-8", errors="replace").strip()
        if not line:
            continue
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue

        etype = event.get("type")
        if etype == "assistant":
            for block in event.get("message", {}).get("content", []):
                if block.get("type") == "text":
                    text = block["text"]
                    full_text += text
                    await on_chunk(text)
        elif etype == "result":
            new_session_id = event.get("session_id") or new_session_id

    await proc.wait()
    return full_text, new_session_id


async def run_hermes(
    user_message: str,
    working_dir: str,
    extra_args: list,
    session_id: Optional[str],
    on_chunk,
) -> tuple[str, Optional[str]]:
    """Run `hermes chat -q` (single-shot), stream merged stdout/stderr, parse session_id for resume.

    Note: Hermes v2+ requires the `chat` subcommand. Root-level `hermes -q` is invalid and exits
    without assistant output. `-Q` is programmatic quiet (less banner noise); for chain-of-thought /
    tool previews add `-v` via agent extra_args (may be very verbose).
    """
    cmd = ["hermes", "chat", "-q", user_message, "-Q"] + list(extra_args)
    if session_id:
        cmd += ["--resume", session_id]

    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
        cwd=working_dir,
    )

    full_text = ""
    assert proc.stdout is not None
    while True:
        chunk = await proc.stdout.read(4096)
        if not chunk:
            break
        text = chunk.decode("utf-8", errors="replace")
        full_text += text
        await on_chunk(text)

    rc = await proc.wait()
    if rc != 0:
        raise RuntimeError(
            f"hermes exited with code {rc}: {full_text[-2000:]!r}"
        )

    new_sid: Optional[str] = session_id
    m = re.search(r"session_id:\s*(\S+)", full_text, re.MULTILINE)
    if m:
        new_sid = m.group(1).strip()

    return full_text, new_sid


async def run_ceo_agent(
    user_message: str,
    working_dir: str,
    extra_args: list,
    session_id: Optional[str],
    on_chunk,
    ceo_agent: dict = None,
) -> tuple[str, Optional[str]]:
    """CEO uses Claude CLI to plan and emit <<<CEO_DISPATCH>>>; requires `claude` on PATH."""
    rows = await db.fetch_all(
        "SELECT id, name, type FROM agents WHERE type != 'ceo' ORDER BY created_at"
    )
    workers = [dict(r) for r in rows]
    prompt = build_ceo_user_message(user_message, workers, ceo_agent)
    return await run_claude_code(prompt, working_dir, extra_args, session_id, on_chunk)


def _format_children_for_ceo_review(children: list[dict]) -> str:
    parts: list[str] = []
    for i, c in enumerate(children, 1):
        tid = c.get("id") or ""
        short = f"{tid[:8]}…" if len(tid) > 8 else tid
        parts.append(
            f"### 子任务 {i}（{short}）\n"
            f"- 标题: {c.get('title') or ''}\n"
            f"- 执行代理: {c.get('agent_name') or ''} ({c.get('agent_type') or ''})\n"
            f"- 状态: {c.get('status') or ''}\n"
            f"- 交办说明（description）:\n{(c.get('description') or '').strip() or '（无）'}\n"
            f"- last_summary: {c.get('last_summary') or '（无）'}\n"
            f"- 末条 agent 回复摘录:\n{(c.get('result_excerpt') or '').strip() or '（尚无）'}\n"
        )
    return "\n".join(parts)


async def _append_ceo_dispatch_tasks(full_text: str, parent_tid: str) -> str:
    """Create child tasks from CEO block; append human-readable footer to stored message."""
    _, items = parse_ceo_dispatch(full_text)
    if not items:
        return full_text
    notes: list[str] = []
    for it in items:
        aid = it.get("agent_id", "")
        row = await db.fetch_one("SELECT id, type FROM agents WHERE id=?", aid)
        if not row:
            notes.append(f"[跳过] 找不到代理 {aid}")
            continue
        if dict(row).get("type") == "ceo":
            notes.append(f"[跳过] 不能向 CEO 再派 CEO 任务: {aid}")
            continue
        cid = str(uuid.uuid4())
        tn = now()
        title = (it.get("title") or "子任务").strip() or "子任务"
        desc = (it.get("description") or "").strip()
        await db.execute(
            "INSERT INTO tasks (id, title, description, agent_id, status, output_log, created_at, updated_at, parent_task_id)"
            " VALUES (?,?,?,?,'pending','',?,?,?)",
            cid, title[:500], desc[:20000], aid, tn, tn, parent_tid,
        )
        notes.append(f"已创建任务 `{title}` → {cid}")
        await broadcast_tasks_invalidate()
    if not notes:
        return full_text
    return full_text + "\n\n---\n**派发结果**\n" + "\n".join(notes)


# ── WebSocket ─────────────────────────────────────────────────────────────────

@app.websocket("/ws/tasks/{tid}")
async def task_ws(websocket: WebSocket, tid: str):
    await websocket.accept()

    row = await db.fetch_one("""
        SELECT t.*, a.type AS agent_type, a.working_dir, a.extra_args
        FROM tasks t LEFT JOIN agents a ON t.agent_id = a.id
        WHERE t.id = ?
    """, tid)
    if not row:
        await websocket.close(code=4004)
        return

    task = dict(row)
    cwd = os.path.expanduser(task.get("working_dir") or "~")
    extra_args = json.loads(task.get("extra_args") or "[]")
    agent_type = task["agent_type"]

    # Send message history
    msgs = await db.fetch_all(
        "SELECT id, role, content, timestamp FROM messages WHERE task_id=? ORDER BY timestamp", tid
    )
    await websocket.send_json({
        "type": "history",
        "messages": [_message_for_client(dict(m)) for m in msgs],
    })
    await websocket.send_json({"type": "status", "generating": False})

    # If no history yet and task has a description, auto-kick it off
    if not msgs and task.get("description", "").strip():
        asyncio.create_task(_trigger_first_message(websocket, tid, task, cwd, extra_args, agent_type))

    lock = get_lock(tid)

    async def send_message(content: str):
        """Process one user message and stream agent response."""
        async with lock:
            # Save user message
            msg_id = str(uuid.uuid4())
            await db.execute(
                "INSERT INTO messages (id, task_id, role, content, timestamp) VALUES (?,?,'user',?,?)",
                msg_id, tid, content, now(),
            )
            await websocket.send_json({
                "type": "message",
                "id": msg_id,
                "role": "user",
                "content": content,
            })

            await db.execute(
                "UPDATE tasks SET status='running', updated_at=? WHERE id=?", now(), tid
            )
            await websocket.send_json({"type": "status", "generating": True})

            agent_msg_id = str(uuid.uuid4())
            full_text = ""

            async def on_chunk(text: str):
                nonlocal full_text
                full_text += text
                try:
                    await websocket.send_json({"type": "chunk", "id": agent_msg_id, "data": text})
                except Exception:
                    pass

            session_id = task.get("session_id")
            new_session_id: Optional[str] = session_id
            try:
                if agent_type == "ceo":
                    full_text, new_session_id = await run_ceo_agent(
                        content, cwd, extra_args, session_id, on_chunk, dict(task)
                    )
                    full_text = await _append_ceo_dispatch_tasks(full_text, tid)
                else:
                    augmented = augment_user_message(content, dict(task))
                    if agent_type == "claude_code":
                        full_text, new_session_id = await run_claude_code(
                            augmented, cwd, extra_args, session_id, on_chunk
                        )
                    else:
                        full_text, new_session_id = await run_hermes(
                            augmented, cwd, extra_args, session_id, on_chunk
                        )
            except Exception as e:
                logger.error(f"Agent error: {e}")
                await db.execute(
                    "UPDATE tasks SET status='failed', updated_at=? WHERE id=?",
                    now(), tid,
                )
                await broadcast_tasks_invalidate()
                await websocket.send_json({"type": "error", "message": str(e)})
                await websocket.send_json({"type": "status", "generating": False})
                return

            await _persist_agent_reply(
                websocket, tid, task, agent_msg_id, full_text, session_id, new_session_id
            )

    try:
        while True:
            msg = await websocket.receive_json()
            if msg.get("type") == "send":
                content = msg.get("content", "").strip()
                if content:
                    asyncio.create_task(send_message(content))
    except (WebSocketDisconnect, Exception):
        pass


async def _trigger_first_message(websocket, tid, task, cwd, extra_args, agent_type):
    """Auto-send task description as first message after a brief delay."""
    await asyncio.sleep(0.5)
    desc = task.get("description", "").strip()
    if not desc:
        return
    lock = get_lock(tid)
    async with lock:
        # Save user message
        msg_id = str(uuid.uuid4())
        await db.execute(
            "INSERT INTO messages (id, task_id, role, content, timestamp) VALUES (?,?,'user',?,?)",
            msg_id, tid, desc, now(),
        )
        try:
            await websocket.send_json({"type": "message", "id": msg_id, "role": "user", "content": desc})
            await websocket.send_json({"type": "status", "generating": True})
        except Exception:
            return

        agent_msg_id = str(uuid.uuid4())
        full_text = ""

        async def on_chunk(text: str):
            nonlocal full_text
            full_text += text
            try:
                await websocket.send_json({"type": "chunk", "id": agent_msg_id, "data": text})
            except Exception:
                pass

        session_id = task.get("session_id")
        new_session_id: Optional[str] = session_id
        try:
            if agent_type == "ceo":
                full_text, new_session_id = await run_ceo_agent(
                    desc, cwd, extra_args, session_id, on_chunk, dict(task)
                )
                full_text = await _append_ceo_dispatch_tasks(full_text, tid)
            else:
                augmented = augment_user_message(desc, dict(task))
                if agent_type == "claude_code":
                    full_text, new_session_id = await run_claude_code(
                        augmented, cwd, extra_args, session_id, on_chunk
                    )
                else:
                    full_text, new_session_id = await run_hermes(
                        augmented, cwd, extra_args, session_id, on_chunk
                    )
        except Exception as e:
            logger.error(f"Auto-send error: {e}")
            await db.execute(
                "UPDATE tasks SET status='failed', updated_at=? WHERE id=?",
                now(), tid,
            )
            await broadcast_tasks_invalidate()
            try:
                await websocket.send_json({"type": "error", "message": str(e)})
                await websocket.send_json({"type": "status", "generating": False})
            except Exception:
                pass
            return

        try:
            await _persist_agent_reply(
                websocket, tid, task, agent_msg_id, full_text, session_id, new_session_id
            )
        except Exception:
            pass
