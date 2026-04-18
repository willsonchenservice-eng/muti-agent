import asyncio
import os
from typing import Optional

import ptyprocess


class PTYSession:
    def __init__(self, session_id: str, cmd: list, cwd: str):
        self.session_id = session_id
        self.cmd = cmd
        self.cwd = cwd
        self.proc: Optional[ptyprocess.PtyProcess] = None
        self.running = False
        self._subscribers: set[asyncio.Queue] = set()
        self._output_buffer = bytearray()
        self.description_sent = False
        # Set when first real output (not pure ANSI init) arrives
        self._ready_event = asyncio.Event()

    def start(self):
        env = os.environ.copy()
        env["TERM"] = "xterm-256color"
        self.proc = ptyprocess.PtyProcess.spawn(
            self.cmd, cwd=self.cwd, env=env, dimensions=(40, 220)
        )
        self.running = True

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue()
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue):
        self._subscribers.discard(q)

    async def _broadcast(self, data: bytes):
        for q in list(self._subscribers):
            try:
                await q.put(data)
            except Exception:
                pass

    def _respond_to_da_queries(self, data: bytes):
        """Reply to terminal device-attribute queries so the agent doesn't stall."""
        text = data.decode("latin-1", errors="replace")
        responses = b""
        if "\x1b[c" in text or "\x1b[0c" in text:
            # Primary DA: report as VT220-compatible
            responses += b"\x1b[?62;22c"
        if "\x1b[>0q" in text or "\x1b[>q" in text:
            # Secondary DA / XTVERSION: minimal response
            responses += b"\x1bP>|PTY\x1b\\"
        if "\x1b[>0c" in text or "\x1b[>c" in text:
            # Secondary DA
            responses += b"\x1b[>0;0;0c"
        if responses and self.proc and self.running:
            try:
                self.proc.write(responses)
            except Exception:
                pass

    async def read_loop(self):
        loop = asyncio.get_event_loop()
        while self.running and self.proc:
            try:
                data = await loop.run_in_executor(None, self._read_blocking)
                if data is None:
                    self.running = False
                    await self._broadcast(b"")
                    break
                self._output_buffer.extend(data)
                # Answer terminal capability queries inline so agent doesn't stall
                self._respond_to_da_queries(data)
                await self._broadcast(data)
                # Signal ready once banner is largely rendered (not just ANSI init)
                if not self._ready_event.is_set() and len(self._output_buffer) > 300:
                    self._ready_event.set()
            except Exception:
                self.running = False
                await self._broadcast(b"")
                break

    def _read_blocking(self) -> Optional[bytes]:
        try:
            return self.proc.read(4096)
        except EOFError:
            return None

    def write(self, data: str):
        if self.proc and self.running:
            try:
                self.proc.write(data.encode())
            except Exception:
                pass

    def resize(self, rows: int, cols: int):
        if self.proc and self.running:
            try:
                self.proc.setwinsize(rows, cols)
            except Exception:
                pass

    def terminate(self):
        self.running = False
        if self.proc:
            try:
                self.proc.terminate(force=True)
            except Exception:
                pass

    def get_output_bytes(self) -> bytes:
        return bytes(self._output_buffer)


class PTYManager:
    def __init__(self):
        self._sessions: dict[str, PTYSession] = {}

    def create_session(self, task_id: str, cmd: list, cwd: str) -> PTYSession:
        if task_id in self._sessions:
            self._sessions[task_id].terminate()
        session = PTYSession(task_id, cmd, cwd)
        self._sessions[task_id] = session
        return session

    def get_session(self, task_id: str) -> Optional[PTYSession]:
        return self._sessions.get(task_id)

    def remove_session(self, task_id: str):
        if task_id in self._sessions:
            self._sessions[task_id].terminate()
            del self._sessions[task_id]
