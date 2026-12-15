from fastapi import APIRouter
from fastapi.responses import HTMLResponse
from pydantic import BaseModel
from pathlib import Path
import random
import time

router = APIRouter(prefix="/village_world", tags=["village_world"])

UI_DIR = Path(__file__).parent / "ui"

# AI 주민 데이터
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

# 접속 중인 플레이어 목록: { player_id: {"name": str, "x": float, "y": float, "last_seen": float} }
ACTIVE_PLAYERS: dict[str, dict] = {}
LAST_NPC_MOVE = 0.0


class SyncRequest(BaseModel):
    player_id: str
    name: str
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


@router.post("/api/sync")
async def sync_world(req: SyncRequest):
    global LAST_NPC_MOVE
    now = time.time()

    # 1. 내 위치 및 접속 시간 갱신
    ACTIVE_PLAYERS[req.player_id] = {
        "name": req.name,
        "x": req.x,
        "y": req.y,
        "last_seen": now,
    }

    # 2. 5초 이상 응답 없는 접속자 정리
    expired = [pid for pid, info in ACTIVE_PLAYERS.items() if now - info["last_seen"] > 5.0]
    for pid in expired:
        del ACTIVE_PLAYERS[pid]

    # 3. 3초마다 AI 주민 위치 이동
    if now - LAST_NPC_MOVE > 3.0:
        LAST_NPC_MOVE = now
        for npc in AI_RESIDENTS:
            if not npc["occupied_by_user"]:
                npc["x"] = max(100, min(860, npc["x"] + random.randint(-25, 25)))
                npc["y"] = max(100, min(500, npc["y"] + random.randint(-25, 25)))

    players_list = [
        {"id": pid, "name": info["name"], "x": info["x"], "y": info["y"]}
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