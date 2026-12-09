import json
from collections import defaultdict
from typing import Any, Dict, Set
from fastapi import WebSocket


class ShopWebSocketManager:
    """Manages real-time shop-scoped WebSocket connections with anti-flood caps."""

    MAX_CONNECTIONS_PER_IP = 60
    MAX_CONNECTIONS_PER_SHOP = 250

    def __init__(self) -> None:
        self._rooms: Dict[str, Set[WebSocket]] = defaultdict(set)
        self._ip_counts: Dict[str, int] = defaultdict(int)
        self._ws_ip: Dict[WebSocket, str] = {}

    async def connect(
        self, shop_slug: str, websocket: WebSocket, client_ip: str = "unknown"
    ) -> bool:
        if (
            self._ip_counts[client_ip] >= self.MAX_CONNECTIONS_PER_IP
            or len(self._rooms[shop_slug]) >= self.MAX_CONNECTIONS_PER_SHOP
        ):
            await websocket.close(code=1008, reason="Too many active connections")
            return False
        await websocket.accept()
        self._rooms[shop_slug].add(websocket)
        self._ip_counts[client_ip] += 1
        self._ws_ip[websocket] = client_ip
        return True

    def disconnect(self, shop_slug: str, websocket: WebSocket) -> None:
        room = self._rooms.get(shop_slug)
        if room and websocket in room:
            room.remove(websocket)
            if not room:
                self._rooms.pop(shop_slug, None)
        ip = self._ws_ip.pop(websocket, None)
        if ip:
            self._ip_counts[ip] = max(0, self._ip_counts[ip] - 1)
            if self._ip_counts[ip] == 0:
                self._ip_counts.pop(ip, None)

    async def broadcast(self, shop_slug: str, event_type: str, payload: Any) -> None:
        room = list(self._rooms.get(shop_slug, set()))
        if not room:
            return
        message = json.dumps({"type": event_type, "payload": payload}, default=str)
        stale: list[WebSocket] = []
        for ws in room:
            try:
                await ws.send_text(message)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(shop_slug, ws)

    def connection_count(self, shop_slug: str) -> int:
        return len(self._rooms.get(shop_slug, set()))


ws_manager = ShopWebSocketManager()
