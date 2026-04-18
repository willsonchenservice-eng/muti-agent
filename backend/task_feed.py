"""Broadcast task list changes to connected Dashboard clients."""

from __future__ import annotations

from typing import List

from fastapi import WebSocket

_clients: List[WebSocket] = []


def register(ws: WebSocket) -> None:
    _clients.append(ws)


def unregister(ws: WebSocket) -> None:
    if ws in _clients:
        _clients.remove(ws)


async def broadcast_tasks_invalidate() -> None:
    dead: List[WebSocket] = []
    for ws in list(_clients):
        try:
            await ws.send_json({"type": "invalidate"})
        except Exception:
            dead.append(ws)
    for ws in dead:
        unregister(ws)
