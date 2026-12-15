from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse, Response
from pydantic import BaseModel
from pathlib import Path
import random
import time

router = APIRouter(prefix="/village_world", tags=["village_world"])

UI_DIR = Path(__file__).parent / "ui"

AI_RESIDENTS = [
    {
        "id": "npc_1",
        "name": "AI 대장장이 민수",
        "role": "무기 제작자 (유저 대체 가능)",
        "x": 1020,
        "y": 720,
        "item": "수련용 목검",
        "price": 10,
        "occupied_by_user": None,
        "dialogues": [
            "어서 오세요! 2.5D 광장이 넓어져서 대장간을 차리기에 딱 좋습니다.",
            "포인트가 모이면 제 자리를 인수해서 직접 무기를 만들어 파실 수 있어요."
        ]
    },
    {
        "id": "npc_2",
        "name": "AI 상인 지영",
        "role": "식량 배급관",
        "x": 1380,
        "y": 750,
        "item": "따뜻한 국밥",
        "price": 5,
        "occupied_by_user": None,
        "dialogues": [
            "광장 동쪽 상점가에 오신 걸 환영합니다! 든든하게 드시고 탐험하세요.",
            "마을에 사람이 늘어나면 거래소가 훨씬 활기차질 거예요."
        ]
    },
    {
        "id": "npc_3",
        "name": "AI 안내원 현우",
        "role": "한국어 튜터",
        "x": 1200,
        "y": 930,
        "item": "오늘의 한국어 표현 노트",
        "price": 15,
        "occupied_by_user": None,
        "dialogues": [
            "중앙 분수대 남쪽 광장입니다! 다른 유저들과 한국어로 인사해 보세요.",
            "학습 도구에서 얻은 포인트를 이곳 마을에서 사용할 수 있습니다."
        ]
    }
]

ACTIVE_PLAYERS: dict[str, dict] = {}
LAST_NPC_MOVE = 0.0


class SyncRequest(BaseModel):
    player_id: str
    name: str
    avatar_id: str = "knight"
    x: float
    y: float


class InteractRequest(BaseModel):
    npc_id: str
    action: str
    user_name: str = "모험가"


@router.get("/", response_class=HTMLResponse)
async def get_village_widget():
    widget_file = UI_DIR / "widget.html"
    return HTMLResponse(content=widget_file.read_text(encoding="utf-8"))


@router.get("/ui/{filename}")
async def get_village_ui_script(filename: str):
    allowed_files = {"world_core.js", "pc.js", "mobile.js", "widget.js"}
    if filename not in allowed_files:
        raise HTTPException(status_code=404, detail="File not found")

    target_file = UI_DIR / filename
    if not target_file.exists():
        raise HTTPException(status_code=404, detail="File not found")

    return Response(
        content=target_file.read_text(encoding="utf-8"),
        media_type="application/javascript; charset=utf-8"
    )


@router.post("/api/sync")
async def sync_world(req: SyncRequest):
    global LAST_NPC_MOVE
    now = time.time()

    ACTIVE_PLAYERS[req.player_id] = {
        "name": req.name,
        "avatar_id": req.avatar_id,
        "x": req.x,
        "y": req.y,
        "last_seen": now,
    }

    expired = [pid for pid, info in ACTIVE_PLAYERS.items() if now - info["last_seen"] > 5.0]
    for pid in expired:
        del ACTIVE_PLAYERS[pid]

    if now - LAST_NPC_MOVE > 3.0:
        LAST_NPC_MOVE = now
        for npc in AI_RESIDENTS:
            if not npc["occupied_by_user"]:
                npc["x"] = max(300, min(2100, npc["x"] + random.randint(-30, 30)))
                npc["y"] = max(250, min(1350, npc["y"] + random.randint(-30, 30)))

    players_list = [
        {
            "id": pid,
            "name": info["name"],
            "avatar_id": info.get("avatar_id", "knight"),
            "x": info["x"],
            "y": info["y"]
        }
        for pid, info in ACTIVE_PLAYERS.items()
    ]

    return {
        "players": players_list,
        "residents": AI_RESIDENTS,
    }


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
        return {
            "status": "ok",
            "message": f"축하합니다! 이제 '{npc['role']}' 자리를 AI로부터 인수했습니다."
        }

    return {"status": "error", "message": "알 수 없는 요청입니다."}