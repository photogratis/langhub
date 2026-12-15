from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse
from pydantic import BaseModel
from pathlib import Path
import random
import asyncio
import json
import uuid

router = APIRouter(prefix="/village_world", tags=["village_world"])

UI_DIR = Path(__file__).parent / "ui"

# 초기 AI 주민 데이터
AI_RESIDENTS = [
    {
        "id": "npc_1",
        "name": "AI 대장장이 민수",
        "role": "무기 제작자 (유저 대체 가능)",
        "x": 280,
        "y": 220,
        "item": "수련용 목검",
        "price": 10,
        "occupied_by_user": None,
        "dialogues": [
            "어서 오세요! 아직 인간 대장장이가 없어서 제가 임시로 일하고 있습니다.",
            "포인트가 모이면 제 자리를 인수해서 직접 가게를 운영하실 수 있어요."
        ]
    },
    {
        "id": "npc_2",
        "name": "AI 상인 지영",
        "role": "식량 배급관",
        "x": 620,
        "y": 260,
        "item": "따뜻한 국밥",
        "price": 5,
        "occupied_by_user": None,
        "dialogues": [
            "기본 식사는 언제든 준비되어 있습니다. 오늘도 좋은 하루 보내세요!",
            "마을에 사람이 늘어나면 거래소가 훨씬 활기차질 거예요."
        ]
    },
    {
        "id": "npc_3",
        "name": "AI 안내원 현우",
        "role": "한국어 튜터",
        "x": 450,
        "y": 420,
        "item": "오늘의 한국어 표현 노트",
        "price": 15,
        "occupied_by_user": None,
        "dialogues": [
            "안녕하세요! 마을 광장에서 다른 사람들과 한국어로 대화해 보세요.",
            "학습 도구에서 얻은 포인트를 이곳 마을에서 사용할 수 있습니다."
        ]
    }
]


class ConnectionManager:
    def __init__(self):
        # { player_id: {"ws": WebSocket, "name": str, "x": float, "y": float} }
        self.active_players: dict[str, dict] = {}
        self._npc_task_started = False

    async def connect(self, player_id: str, name: str, ws: WebSocket):
        await ws.accept()
        self.active_players[player_id] = {
            "ws": ws,
            "name": name,
            "x": 480,
            "y": 480,
        }
        # AI 주민 이동 루프가 아직 안 돌고 있으면 시작
        if not self._npc_task_started:
            self._npc_task_started = True
            asyncio.create_task(self._npc_wander_loop())

        await self.broadcast_state()

    def disconnect(self, player_id: str):
        if player_id in self.active_players:
            del self.active_players[player_id]

    def update_player_pos(self, player_id: str, x: float, y: float):
        if player_id in self.active_players:
            self.active_players[player_id]["x"] = x
            self.active_players[player_id]["y"] = y

    async def broadcast_state(self):
        if not self.active_players:
            return

        players_payload = [
            {
                "id": pid,
                "name": info["name"],
                "x": info["x"],
                "y": info["y"],
            }
            for pid, info in self.active_players.items()
        ]

        message = json.dumps({
            "type": "state",
            "players": players_payload,
            "residents": AI_RESIDENTS,
        }, ensure_ascii=False)

        disconnected = []
        for pid, info in list(self.active_players.items()):
            try:
                await info["ws"].send_text(message)
            except Exception:
                disconnected.append(pid)

        for pid in disconnected:
            self.disconnect(pid)

    async def _npc_wander_loop(self):
        while True:
            await asyncio.sleep(3)
            if not self.active_players:
                continue
            for npc in AI_RESIDENTS:
                if not npc["occupied_by_user"]:
                    npc["x"] = max(100, min(860, npc["x"] + random.randint(-25, 25)))
                    npc["y"] = max(100, min(500, npc["y"] + random.randint(-25, 25)))
            await self.broadcast_state()


manager = ConnectionManager()


class InteractRequest(BaseModel):
    npc_id: str
    action: str
    user_name: str = "모험가"


@router.get("/", response_class=HTMLResponse)
async def get_village_widget():
    widget_file = UI_DIR / "widget.html"
    return HTMLResponse(content=widget_file.read_text(encoding="utf-8"))


@router.websocket("/ws")
async def village_websocket(websocket: WebSocket, name: str = ""):
    player_id = str(uuid.uuid4())[:8]
    display_name = name.strip() if name.strip() else f"모험가-{player_id[:4]}"

    await manager.connect(player_id, display_name, websocket)

    # 본인 ID 안내
    await websocket.send_text(json.dumps({
        "type": "welcome",
        "player_id": player_id,
        "name": display_name
    }, ensure_ascii=False))

    try:
        while True:
            raw = await websocket.receive_text()
            data = json.loads(raw)
            if data.get("type") == "move":
                manager.update_player_pos(player_id, data.get("x", 480), data.get("y", 480))
                await manager.broadcast_state()
    except WebSocketDisconnect:
        manager.disconnect(player_id)
        await manager.broadcast_state()
    except Exception:
        manager.disconnect(player_id)
        await manager.broadcast_state()


@router.post("/api/interact")
async def interact_with_resident(req: InteractRequest):
    npc = next((n for n in AI_RESIDENTS if n["id"] == req.npc_id), None)
    if not npc:
        return {"status": "error", "message": "주민을 찾을 수 없습니다."}

    if req.action == "talk":
        msg = random.choice(npc["dialogues"])
        return {"status": "ok", "message": f"[{npc['name']}] {msg}"}

    if req.action == "buy":
        return {
            "status": "ok",
            "message": f"[{npc['name']}] '{npc['item']}'을(를) {npc['price']} 포인트에 건네주었습니다."
        }

    if req.action == "takeover":
        if npc["occupied_by_user"]:
            return {
                "status": "error",
                "message": f"이미 '{npc['occupied_by_user']}' 님이 이 역할을 맡고 있습니다."
            }
        npc["occupied_by_user"] = req.user_name
        npc["name"] = f"{req.user_name} (유저 운영 중)"
        await manager.broadcast_state()
        return {
            "status": "ok",
            "message": f"축하합니다! 이제 '{npc['role']}' 자리를 AI로부터 인수했습니다."
        }

    return {"status": "error", "message": "알 수 없는 요청입니다."}