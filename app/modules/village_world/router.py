from fastapi import APIRouter, HTTPException, BackgroundTasks
from fastapi.responses import HTMLResponse, Response, FileResponse
from pydantic import BaseModel
from pathlib import Path
from typing import Optional, List
import os
import re
import base64
import random
import time

router = APIRouter(prefix="/village_world", tags=["village_world"])

UI_DIR = Path(__file__).parent / "ui"
ASSETS_OBJ_DIR = UI_DIR / "assets" / "objects"
ASSETS_OBJ_DIR.mkdir(parents=True, exist_ok=True)

SUPABASE_CLIENT = None
try:
    from supabase import create_client
    sb_url = os.getenv("SUPABASE_URL", "")
    sb_key = os.getenv("SUPABASE_KEY", "") or os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    if sb_url and sb_key:
        SUPABASE_CLIENT = create_client(sb_url, sb_key)
except Exception:
    SUPABASE_CLIENT = None

DEFAULT_MAPS = {
    "village_plaza": {
        "map_id": "village_plaza",
        "name": "중앙 마을 광장",
        "theme": "plaza",
        "width": 2400,
        "height": 1600,
        "spawn_x": 1200,
        "spawn_y": 850,
        "is_pass_through_all": False,
    },
    "east_forest": {
        "map_id": "east_forest",
        "name": "동쪽 평화의 숲",
        "theme": "forest",
        "width": 2400,
        "height": 1600,
        "spawn_x": 200,
        "spawn_y": 800,
        "is_pass_through_all": False,
    },
    "indoor_smithy": {
        "map_id": "indoor_smithy",
        "name": "대장간 작업실",
        "theme": "indoor_smithy",
        "width": 1200,
        "height": 900,
        "spawn_x": 600,
        "spawn_y": 740,
        "is_pass_through_all": True,
    },
    "indoor_academy": {
        "map_id": "indoor_academy",
        "name": "한국어 학당 교실",
        "theme": "indoor_academy",
        "width": 1200,
        "height": 900,
        "spawn_x": 600,
        "spawn_y": 740,
        "is_pass_through_all": True,
    },
}

DEFAULT_PORTALS = [
    {"id": 1, "from_map_id": "village_plaza", "portal_type": "edge_east", "label": "동쪽 평화의 숲으로", "x": 2360, "y": 800, "radius": 800, "to_map_id": "east_forest", "target_x": 120, "target_y": 800},
    {"id": 2, "from_map_id": "east_forest", "portal_type": "edge_west", "label": "중앙 마을 광장으로", "x": 40, "y": 800, "radius": 800, "to_map_id": "village_plaza", "target_x": 2280, "target_y": 800},
    {"id": 3, "from_map_id": "village_plaza", "portal_type": "portal", "label": "대장간 입구", "x": 960, "y": 715, "radius": 65, "to_map_id": "indoor_smithy", "target_x": 600, "target_y": 720},
    {"id": 4, "from_map_id": "indoor_smithy", "portal_type": "portal", "label": "광장으로 나가기", "x": 600, "y": 810, "radius": 70, "to_map_id": "village_plaza", "target_x": 960, "target_y": 770},
    {"id": 5, "from_map_id": "village_plaza", "portal_type": "portal", "label": "한국어 학당 입구", "x": 1200, "y": 1085, "radius": 65, "to_map_id": "indoor_academy", "target_x": 600, "target_y": 720},
    {"id": 6, "from_map_id": "indoor_academy", "portal_type": "portal", "label": "광장으로 나가기", "x": 600, "y": 810, "radius": 70, "to_map_id": "village_plaza", "target_x": 1200, "target_y": 1140},
]

DEFAULT_ASSETS = {
    "pixel_tree": {
        "asset_id": "pixel_tree",
        "name": "기본 도트 나무",
        "render_mode": "pixel",
        "image_data": None,
        "width": 72,
        "height": 88,
        "has_collision": True,
        "col_w": 22,
        "col_h": 16,
        "col_offset_x": 25,
        "col_offset_y": 62,
    },
    "shop_building": {
        "asset_id": "shop_building",
        "name": "기본 상점 건물",
        "render_mode": "pixel",
        "image_data": None,
        "width": 140,
        "height": 108,
        "has_collision": True,
        "col_w": 96,
        "col_h": 36,
        "col_offset_x": 22,
        "col_offset_y": 54,
    },
    "fountain": {
        "asset_id": "fountain",
        "name": "광장 중앙 분수대",
        "render_mode": "pixel",
        "image_data": None,
        "width": 180,
        "height": 115,
        "has_collision": True,
        "col_w": 136,
        "col_h": 48,
        "col_offset_x": 22,
        "col_offset_y": 42,
    },
}

DEFAULT_MAP_OBJECTS = [
    {"id": 1, "map_id": "village_plaza", "asset_id": "fountain", "label": "", "x": 1200, "y": 780, "scale": 1.0},
    {"id": 2, "map_id": "village_plaza", "asset_id": "shop_building", "label": "대장간", "x": 960, "y": 650, "scale": 1.0},
    {"id": 3, "map_id": "village_plaza", "asset_id": "shop_building", "label": "식량 거래소", "x": 1440, "y": 670, "scale": 1.0},
    {"id": 4, "map_id": "village_plaza", "asset_id": "shop_building", "label": "한국어 학당", "x": 1200, "y": 1020, "scale": 1.0},
    {"id": 5, "map_id": "village_plaza", "asset_id": "pixel_tree", "label": "", "x": 750, "y": 580, "scale": 1.0},
    {"id": 6, "map_id": "village_plaza", "asset_id": "pixel_tree", "label": "", "x": 820, "y": 920, "scale": 1.0},
    {"id": 7, "map_id": "village_plaza", "asset_id": "pixel_tree", "label": "", "x": 1580, "y": 560, "scale": 1.0},
    {"id": 8, "map_id": "village_plaza", "asset_id": "pixel_tree", "label": "", "x": 1620, "y": 940, "scale": 1.0},
    {"id": 9, "map_id": "east_forest", "asset_id": "pixel_tree", "label": "", "x": 420, "y": 360, "scale": 1.0},
    {"id": 10, "map_id": "east_forest", "asset_id": "pixel_tree", "label": "", "x": 680, "y": 520, "scale": 1.0},
]

DEFAULT_ITEMS = {
    "item_gukbap": {"item_id": "item_gukbap", "name": "따뜻한 국밥", "category": "food", "description": "든든하게 배를 채워주는 전통 한식입니다.", "base_price": 5, "hunger_restore": 35, "thirst_restore": 10, "stamina_restore": 10},
    "item_kimbap": {"item_id": "item_kimbap", "name": "참치 김밥", "category": "food", "description": "간편하게 먹기 좋은 한 줄 김밥입니다.", "base_price": 3, "hunger_restore": 22, "thirst_restore": 0, "stamina_restore": 5},
    "item_americano": {"item_id": "item_americano", "name": "아이스 아메리카노", "category": "drink", "description": "시원하게 갈증을 날려주는 카페 인기 메뉴입니다.", "base_price": 4, "hunger_restore": 0, "thirst_restore": 30, "stamina_restore": 5},
    "item_kopi_joss": {"item_id": "item_kopi_joss", "name": "코피 조스 (Kopi Joss)", "category": "drink", "description": "족자카르타 명물 숯불 커피입니다.", "base_price": 6, "hunger_restore": 5, "thirst_restore": 35, "stamina_restore": 15},
    "item_berry_juice": {"item_id": "item_berry_juice", "name": "산딸기 주스", "category": "drink", "description": "숲속 열매로 짠 새콤달콤한 주스입니다.", "base_price": 5, "hunger_restore": 5, "thirst_restore": 28, "stamina_restore": 10},
    "item_herb": {"item_id": "item_herb", "name": "숲의 회복 약초", "category": "material", "description": "동쪽 평화의 숲에서 채집한 신선한 약초입니다.", "base_price": 8, "hunger_restore": 5, "thirst_restore": 5, "stamina_restore": 25},
    "item_wooden_sword": {"item_id": "item_wooden_sword", "name": "수련용 목검", "category": "trade", "description": "대장간에서 만든 튼튼한 목검입니다.", "base_price": 10, "hunger_restore": 0, "thirst_restore": 0, "stamina_restore": 0},
    "item_wood_shield": {"item_id": "item_wood_shield", "name": "튼튼한 참나무 방패", "category": "trade", "description": "초보 모험가용 기본 방패입니다.", "base_price": 12, "hunger_restore": 0, "thirst_restore": 0, "stamina_restore": 0},
    "item_iron_ore": {"item_id": "item_iron_ore", "name": "단단한 철광석", "category": "material", "description": "대장간 화로에서 제련할 수 있는 원석입니다.", "base_price": 20, "hunger_restore": 0, "thirst_restore": 0, "stamina_restore": 0},
    "item_korean_note": {"item_id": "item_korean_note", "name": "오늘의 한국어 노트", "category": "trade", "description": "한국어 핵심 표현이 정리된 학습 노트입니다.", "base_price": 15, "hunger_restore": 0, "thirst_restore": 0, "stamina_restore": 5},
    "item_grammar_book": {"item_id": "item_grammar_book", "name": "한국어 문법 요약집", "category": "trade", "description": "자주 쓰는 연결어미와 문법을 담은 책자입니다.", "base_price": 18, "hunger_restore": 0, "thirst_restore": 0, "stamina_restore": 5},
}

# 상인별로 2~4가지 품목(shop_items)을 동시에 판매합니다
DEFAULT_NPCS = [
    {
        "id": "npc_1",
        "map_id": "village_plaza",
        "name": "AI 대장장이 민수",
        "role": "무기 · 방어구 상인",
        "x": 1020,
        "y": 730,
        "item_id": "item_wooden_sword",
        "item": "수련용 목검",
        "price": 10,
        "shop_items": [
            {"item_id": "item_wooden_sword", "name": "수련용 목검", "price": 10},
            {"item_id": "item_wood_shield", "name": "튼튼한 참나무 방패", "price": 12},
            {"item_id": "item_iron_ore", "name": "단단한 철광석", "price": 20},
        ],
        "occupied_by_user": None,
        "dialogues": ["무기와 방패, 철광석까지 여러 개를 한 번에 골라 담아 보세요!", "포인트가 모이면 제 자리를 인수해 직접 운영할 수도 있습니다."],
    },
    {
        "id": "npc_2",
        "map_id": "village_plaza",
        "name": "AI 상인 지영",
        "role": "식량 · 카페 상인",
        "x": 1380,
        "y": 750,
        "item_id": "item_gukbap",
        "item": "따뜻한 국밥",
        "price": 5,
        "shop_items": [
            {"item_id": "item_gukbap", "name": "따뜻한 국밥", "price": 5},
            {"item_id": "item_kimbap", "name": "참치 김밥", "price": 3},
            {"item_id": "item_americano", "name": "아이스 아메리카노", "price": 4},
            {"item_id": "item_kopi_joss", "name": "코피 조스 (Kopi Joss)", "price": 6},
        ],
        "occupied_by_user": None,
        "dialogues": ["국밥과 김밥, 시원한 아메리카노와 코피 조스를 한 번에 담아 가세요!", "가방에 있는 물건도 한꺼번에 팔 수 있습니다."],
    },
    {
        "id": "npc_3",
        "map_id": "village_plaza",
        "name": "AI 안내원 현우",
        "role": "학당 서점 · 튜터",
        "x": 1200,
        "y": 930,
        "item_id": "item_korean_note",
        "item": "오늘의 한국어 노트",
        "price": 15,
        "shop_items": [
            {"item_id": "item_korean_note", "name": "오늘의 한국어 노트", "price": 15},
            {"item_id": "item_grammar_book", "name": "한국어 문법 요약집", "price": 18},
            {"item_id": "item_americano", "name": "아이스 아메리카노", "price": 4},
        ],
        "occupied_by_user": None,
        "dialogues": ["한국어 학습 노트와 문법 요약집, 음료까지 한 번에 준비하세요!", "뒤쪽 학당 입구로 들어가면 조용한 교실이 나옵니다."],
    },
    {
        "id": "npc_4",
        "map_id": "east_forest",
        "name": "AI 숲지기 수진",
        "role": "약초 · 채집 상인",
        "x": 950,
        "y": 760,
        "item_id": "item_herb",
        "item": "숲의 회복 약초",
        "price": 8,
        "shop_items": [
            {"item_id": "item_herb", "name": "숲의 회복 약초", "price": 8},
            {"item_id": "item_berry_juice", "name": "산딸기 주스", "price": 5},
            {"item_id": "item_iron_ore", "name": "단단한 철광석", "price": 20},
        ],
        "occupied_by_user": None,
        "dialogues": ["숲에서 갓 딴 약초와 산딸기 주스를 여러 개 챙겨 두세요!"],
    },
    {
        "id": "npc_5",
        "map_id": "indoor_smithy",
        "name": "AI 견습생 철수",
        "role": "화로 자재 상인",
        "x": 600,
        "y": 420,
        "item_id": "item_iron_ore",
        "item": "단단한 철광석",
        "price": 20,
        "shop_items": [
            {"item_id": "item_iron_ore", "name": "단단한 철광석", "price": 20},
            {"item_id": "item_wooden_sword", "name": "수련용 목검", "price": 10},
        ],
        "occupied_by_user": None,
        "dialogues": ["대장간 작업실에 오신 것을 환영합니다! 철광석과 수련용 목검을 취급합니다."],
    },
    {
        "id": "npc_6",
        "map_id": "indoor_academy",
        "name": "AI 선생님 은지",
        "role": "학당 매점 · 강사",
        "x": 600,
        "y": 400,
        "item_id": "item_americano",
        "item": "아이스 아메리카노",
        "price": 4,
        "shop_items": [
            {"item_id": "item_americano", "name": "아이스 아메리카노", "price": 4},
            {"item_id": "item_kimbap", "name": "참치 김밥", "price": 3},
            {"item_id": "item_korean_note", "name": "오늘의 한국어 노트", "price": 15},
        ],
        "occupied_by_user": None,
        "dialogues": ["공부하면서 시원한 음료와 김밥, 학습 노트를 한꺼번에 챙겨 보세요!"],
    },
]

WORLD_CACHE = {
    "loaded": False,
    "maps": dict(DEFAULT_MAPS),
    "portals": list(DEFAULT_PORTALS),
    "assets": dict(DEFAULT_ASSETS),
    "map_objects": list(DEFAULT_MAP_OBJECTS),
    "items": dict(DEFAULT_ITEMS),
    "npcs": {n["id"]: dict(n) for n in DEFAULT_NPCS},
    "last_db_sync": 0.0,
}

USER_STATE_CACHE: dict[str, dict] = {}
ACTIVE_PLAYERS: dict[str, dict] = {}
LAST_NPC_MOVE = 0.0


def ensure_world_loaded(force: bool = False):
    now = time.time()
    if not force and WORLD_CACHE["loaded"] and (now - WORLD_CACHE["last_db_sync"] < 300.0):
        return
    WORLD_CACHE["loaded"] = True
    WORLD_CACHE["last_db_sync"] = now

    if not SUPABASE_CLIENT:
        return

    try:
        maps_res = SUPABASE_CLIENT.table("game_maps").select("*").execute()
        if maps_res.data:
            WORLD_CACHE["maps"] = {m["map_id"]: m for m in maps_res.data}

        portals_res = SUPABASE_CLIENT.table("game_portals").select("*").order("id").execute()
        if portals_res.data is not None:
            WORLD_CACHE["portals"] = portals_res.data

        assets_res = SUPABASE_CLIENT.table("game_asset_types").select("*").execute()
        if assets_res.data:
            WORLD_CACHE["assets"] = {a["asset_id"]: a for a in assets_res.data}

        objs_res = SUPABASE_CLIENT.table("game_map_objects").select("*").order("id").execute()
        if objs_res.data is not None:
            WORLD_CACHE["map_objects"] = objs_res.data

        items_res = SUPABASE_CLIENT.table("game_items").select("*").execute()
        if items_res.data:
            for it in items_res.data:
                WORLD_CACHE["items"][it["item_id"]] = it

        npcs_res = SUPABASE_CLIENT.table("game_npcs").select("*").execute()
        if npcs_res.data:
            for n in npcs_res.data:
                if n["id"] in WORLD_CACHE["npcs"]:
                    WORLD_CACHE["npcs"][n["id"]]["occupied_by_user"] = n.get("occupied_by_user")
                    WORLD_CACHE["npcs"][n["id"]]["name"] = n.get("name")
                else:
                    if not n.get("shop_items"):
                        n["shop_items"] = [{
                            "item_id": n.get("item_id") or "item_gukbap",
                            "name": n.get("item") or "상품",
                            "price": n.get("price") or 10
                        }]
                    WORLD_CACHE["npcs"][n["id"]] = n
    except Exception:
        pass


def format_inventory_list(inv_dict: dict[str, int]) -> list[dict]:
    result = []
    for item_id, qty in inv_dict.items():
        if qty <= 0:
            continue
        item_meta = WORLD_CACHE["items"].get(item_id, {
            "item_id": item_id,
            "name": item_id,
            "category": "trade",
            "description": "",
            "base_price": 10,
            "hunger_restore": 0,
            "thirst_restore": 0,
            "stamina_restore": 0,
        })
        result.append({**item_meta, "quantity": qty})
    return result


def get_user_state_fast(user_key: str, display_name: str, force_db: bool = False) -> dict:
    clean_key = (user_key or "guest").strip()[:80]
    clean_name = (display_name or "모험가").strip()[:40]
    now = time.time()

    cached = USER_STATE_CACHE.get(clean_key)
    if cached and not force_db and (now - cached.get("loaded_at", 0) < 180.0):
        cached["wallet"]["display_name"] = clean_name
        return cached

    wallet = {
        "user_key": clean_key,
        "display_name": clean_name,
        "points": 100,
        "hunger": 80,
        "thirst": 80,
        "stamina": 100,
    }
    inv_dict: dict[str, int] = {}

    if SUPABASE_CLIENT:
        try:
            w_res = SUPABASE_CLIENT.table("game_user_wallets").select("*").eq("user_key", clean_key).execute()
            if w_res.data:
                wallet = w_res.data[0]
            else:
                SUPABASE_CLIENT.table("game_user_wallets").insert(wallet).execute()

            inv_res = SUPABASE_CLIENT.table("game_user_inventories").select("item_id, quantity").eq("user_key", clean_key).execute()
            for row in (inv_res.data or []):
                if row.get("quantity", 0) > 0:
                    inv_dict[row["item_id"]] = row["quantity"]
        except Exception:
            pass

    state_entry = {
        "wallet": wallet,
        "inv": inv_dict,
        "loaded_at": now,
    }
    USER_STATE_CACHE[clean_key] = state_entry
    return state_entry


def persist_wallet_and_items_batch(user_key: str, wallet_snapshot: dict, changed_items: dict[str, int]):
    """백그라운드에서 지갑과 변경된 여러 아이템 수량을 한꺼번에 DB에 반영합니다."""
    if not SUPABASE_CLIENT:
        return
    try:
        SUPABASE_CLIENT.table("game_user_wallets").upsert({
            "user_key": user_key,
            "display_name": wallet_snapshot["display_name"],
            "points": wallet_snapshot["points"],
            "hunger": wallet_snapshot["hunger"],
            "thirst": wallet_snapshot["thirst"],
            "stamina": wallet_snapshot["stamina"],
        }).execute()

        to_upsert = []
        to_delete_ids = []
        for item_id, final_qty in changed_items.items():
            if final_qty <= 0:
                to_delete_ids.append(item_id)
            else:
                to_upsert.append({"user_key": user_key, "item_id": item_id, "quantity": final_qty})

        if to_delete_ids:
            SUPABASE_CLIENT.table("game_user_inventories").delete().eq("user_key", user_key).in_("item_id", to_delete_ids).execute()
        if to_upsert:
            SUPABASE_CLIENT.table("game_user_inventories").upsert(
                to_upsert,
                on_conflict="user_key,item_id"
            ).execute()
    except Exception:
        pass


class CartItem(BaseModel):
    item_id: str
    quantity: int


class SyncRequest(BaseModel):
    player_id: str
    name: str
    avatar_id: str = "knight_m"
    map_id: str = "village_plaza"
    x: float
    y: float
    is_moving: bool = False
    view_radius: float = 850.0


class InteractRequest(BaseModel):
    npc_id: str
    action: str  # 'talk', 'buy', 'buy_cart', 'sell_cart', 'takeover'
    quantity: int = 1
    cart: Optional[List[CartItem]] = None
    user_key: str = "guest"
    user_name: str = "모험가"


class InventoryActionRequest(BaseModel):
    user_key: str
    user_name: str = "모험가"
    item_id: str
    action: str  # 'use' 또는 'sell'
    quantity: int = 1


class InventoryBatchSellRequest(BaseModel):
    user_key: str
    user_name: str = "모험가"
    cart: List[CartItem]


class ItemSaveRequest(BaseModel):
    item_id: str
    name: str
    category: str = "food"
    description: str = ""
    base_price: int = 10
    hunger_restore: int = 0
    thirst_restore: int = 0
    stamina_restore: int = 0


class MapSaveRequest(BaseModel):
    map_id: str
    name: str
    theme: str = "plaza"
    width: int = 2400
    height: int = 1600
    spawn_x: int = 1200
    spawn_y: int = 850
    is_pass_through_all: bool = False


class PortalSaveRequest(BaseModel):
    id: Optional[int] = None
    from_map_id: str
    portal_type: str = "portal"
    label: str
    x: int
    y: int
    radius: int = 65
    to_map_id: str
    target_x: int
    target_y: int


class AssetSaveRequest(BaseModel):
    asset_id: str
    name: str
    render_mode: str = "pixel"
    image_data: Optional[str] = None
    width: int = 72
    height: int = 88
    has_collision: bool = True
    col_w: int = 24
    col_h: int = 16
    col_offset_x: int = 24
    col_offset_y: int = 62


class MapObjectSaveRequest(BaseModel):
    id: Optional[int] = None
    map_id: str
    asset_id: str
    label: str = ""
    x: int
    y: int
    scale: float = 1.0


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


@router.get("/assets/objects/{filename}")
async def get_uploaded_object_image(filename: str):
    safe_name = Path(filename).name
    target = ASSETS_OBJ_DIR / safe_name
    if not target.exists():
        raise HTTPException(status_code=404, detail="Image not found")
    return FileResponse(target)


@router.get("/api/map/{map_id}")
async def get_map_info(map_id: str):
    ensure_world_loaded()
    map_data = WORLD_CACHE["maps"].get(map_id) or WORLD_CACHE["maps"].get("village_plaza")
    portals = [p for p in WORLD_CACHE["portals"] if p["from_map_id"] == map_data["map_id"]]
    objects = [o for o in WORLD_CACHE["map_objects"] if o["map_id"] == map_data["map_id"]]
    return {
        "map": map_data,
        "portals": portals,
        "assets": list(WORLD_CACHE["assets"].values()),
        "objects": objects,
    }


@router.get("/api/inventory")
async def get_user_inventory(user_key: str, user_name: str = "모험가"):
    ensure_world_loaded()
    st = get_user_state_fast(user_key, user_name)
    return {
        "wallet": st["wallet"],
        "inventory": format_inventory_list(st["inv"]),
        "items_catalog": list(WORLD_CACHE["items"].values()),
    }


@router.post("/api/inventory/action")
async def handle_inventory_action(req: InventoryActionRequest, background_tasks: BackgroundTasks):
    ensure_world_loaded()
    st = get_user_state_fast(req.user_key, req.user_name)
    wallet = st["wallet"]
    inv = st["inv"]

    cur_qty = inv.get(req.item_id, 0)
    if cur_qty <= 0:
        return {"status": "error", "message": "가방에 해당 아이템이 없습니다."}

    qty = max(1, min(cur_qty, int(req.quantity or 1)))
    item_meta = WORLD_CACHE["items"].get(req.item_id, {
        "item_id": req.item_id,
        "name": req.item_id,
        "base_price": 10,
        "hunger_restore": 0,
        "thirst_restore": 0,
        "stamina_restore": 0,
    })

    if req.action == "use":
        h_add = item_meta.get("hunger_restore", 0) * qty
        t_add = item_meta.get("thirst_restore", 0) * qty
        s_add = item_meta.get("stamina_restore", 0) * qty
        if h_add == 0 and t_add == 0 and s_add == 0:
            return {"status": "error", "message": f"'{item_meta['name']}'은(는) 먹거나 사용할 수 없는 물품입니다."}

        wallet["hunger"] = max(0, min(100, wallet["hunger"] + h_add))
        wallet["thirst"] = max(0, min(100, wallet["thirst"] + t_add))
        wallet["stamina"] = max(0, min(100, wallet["stamina"] + s_add))

        next_qty = cur_qty - qty
        if next_qty <= 0:
            inv.pop(req.item_id, None)
        else:
            inv[req.item_id] = next_qty

        background_tasks.add_task(
            persist_wallet_and_items_batch,
            wallet["user_key"], dict(wallet), {req.item_id: next_qty}
        )

        effects = []
        if h_add: effects.append(f"포만감 +{h_add}")
        if t_add: effects.append(f"갈증해소 +{t_add}")
        if s_add: effects.append(f"체력 +{s_add}")
        return {
            "status": "ok",
            "message": f"'{item_meta['name']}' {qty}개를 사용했습니다! ({', '.join(effects)})",
            "wallet": wallet,
            "inventory": format_inventory_list(inv),
        }

    if req.action == "sell":
        unit_sell = max(1, int(round(item_meta.get("base_price", 10) * 0.7)))
        total_gain = unit_sell * qty
        wallet["points"] = max(0, wallet["points"] + total_gain)

        next_qty = cur_qty - qty
        if next_qty <= 0:
            inv.pop(req.item_id, None)
        else:
            inv[req.item_id] = next_qty

        background_tasks.add_task(
            persist_wallet_and_items_batch,
            wallet["user_key"], dict(wallet), {req.item_id: next_qty}
        )

        return {
            "status": "ok",
            "message": f"'{item_meta['name']}' {qty}개를 판매해 {total_gain} P를 받았습니다.",
            "wallet": wallet,
            "inventory": format_inventory_list(inv),
        }

    return {"status": "error", "message": "알 수 없는 행동입니다."}


@router.post("/api/inventory/batch_sell")
async def handle_inventory_batch_sell(req: InventoryBatchSellRequest, background_tasks: BackgroundTasks):
    ensure_world_loaded()
    st = get_user_state_fast(req.user_key, req.user_name)
    wallet = st["wallet"]
    inv = st["inv"]

    valid_lines = []
    for entry in (req.cart or []):
        q = int(entry.quantity or 0)
        if q <= 0:
            continue
        cur_qty = inv.get(entry.item_id, 0)
        if cur_qty < q:
            meta = WORLD_CACHE["items"].get(entry.item_id, {"name": entry.item_id})
            return {"status": "error", "message": f"'{meta['name']}' 보유 수량이 부족합니다. (보유: {cur_qty}개)"}
        valid_lines.append((entry.item_id, q))

    if not valid_lines:
        return {"status": "error", "message": "판매할 수량을 1개 이상 선택해 주세요."}

    total_gain = 0
    total_count = 0
    changed_items: dict[str, int] = {}

    for item_id, q in valid_lines:
        meta = WORLD_CACHE["items"].get(item_id, {"base_price": 10})
        unit_sell = max(1, int(round(meta.get("base_price", 10) * 0.7)))
        total_gain += unit_sell * q
        total_count += q
        next_qty = inv.get(item_id, 0) - q
        if next_qty <= 0:
            inv.pop(item_id, None)
            changed_items[item_id] = 0
        else:
            inv[item_id] = next_qty
            changed_items[item_id] = next_qty

    wallet["points"] = max(0, wallet["points"] + total_gain)
    background_tasks.add_task(
        persist_wallet_and_items_batch,
        wallet["user_key"], dict(wallet), changed_items
    )

    return {
        "status": "ok",
        "message": f"총 {len(valid_lines)}종 ({total_count}개)을 일괄 판매해 +{total_gain} P를 받았습니다!",
        "wallet": wallet,
        "inventory": format_inventory_list(inv),
    }


@router.get("/api/admin/world")
async def get_admin_world():
    ensure_world_loaded(force=True)
    return {
        "maps": list(WORLD_CACHE["maps"].values()),
        "portals": WORLD_CACHE["portals"],
        "assets": list(WORLD_CACHE["assets"].values()),
        "objects": WORLD_CACHE["map_objects"],
        "items": list(WORLD_CACHE["items"].values()),
    }


@router.post("/api/admin/items")
async def save_admin_item(req: ItemSaveRequest):
    clean_id = re.sub(r"[^a-zA-Z0-9_-]", "_", req.item_id.strip())
    if not clean_id:
        return {"status": "error", "message": "아이템 ID를 입력해 주세요."}

    payload = {
        "item_id": clean_id,
        "name": req.name.strip() or clean_id,
        "category": req.category,
        "description": req.description.strip(),
        "base_price": max(1, req.base_price),
        "hunger_restore": req.hunger_restore,
        "thirst_restore": req.thirst_restore,
        "stamina_restore": req.stamina_restore,
    }

    if SUPABASE_CLIENT:
        try:
            SUPABASE_CLIENT.table("game_items").upsert(payload).execute()
            ensure_world_loaded(force=True)
            return {"status": "ok", "message": f"아이템 '{payload['name']}' 저장 완료"}
        except Exception as e:
            return {"status": "error", "message": f"DB 저장 오류: {str(e)}"}

    WORLD_CACHE["items"][clean_id] = payload
    return {"status": "ok", "message": f"아이템 '{payload['name']}' 저장 완료"}


@router.post("/api/admin/maps")
async def save_admin_map(req: MapSaveRequest):
    clean_id = req.map_id.strip()
    if not clean_id:
        return {"status": "error", "message": "맵 ID를 입력해 주세요."}

    payload = {
        "map_id": clean_id,
        "name": req.name.strip() or clean_id,
        "theme": req.theme,
        "width": max(800, min(6000, req.width)),
        "height": max(600, min(6000, req.height)),
        "spawn_x": req.spawn_x,
        "spawn_y": req.spawn_y,
        "is_pass_through_all": req.is_pass_through_all,
    }

    if SUPABASE_CLIENT:
        try:
            SUPABASE_CLIENT.table("game_maps").upsert(payload).execute()
        except Exception as e:
            return {"status": "error", "message": f"DB 저장 오류: {str(e)}"}

    WORLD_CACHE["maps"][clean_id] = payload
    return {"status": "ok", "message": f"맵 '{payload['name']}' 저장 완료", "map": payload}


@router.delete("/api/admin/maps/{map_id}")
async def delete_admin_map(map_id: str):
    if map_id == "village_plaza":
        return {"status": "error", "message": "기본 시작 맵(village_plaza)은 삭제할 수 없습니다."}

    if SUPABASE_CLIENT:
        try:
            SUPABASE_CLIENT.table("game_maps").delete().eq("map_id", map_id).execute()
        except Exception as e:
            return {"status": "error", "message": f"DB 삭제 오류: {str(e)}"}

    WORLD_CACHE["maps"].pop(map_id, None)
    WORLD_CACHE["portals"] = [
        p for p in WORLD_CACHE["portals"]
        if p["from_map_id"] != map_id and p["to_map_id"] != map_id
    ]
    WORLD_CACHE["map_objects"] = [o for o in WORLD_CACHE["map_objects"] if o["map_id"] != map_id]
    return {"status": "ok", "message": "맵이 삭제되었습니다."}


@router.post("/api/admin/portals")
async def save_admin_portal(req: PortalSaveRequest):
    payload = {
        "from_map_id": req.from_map_id,
        "portal_type": req.portal_type,
        "label": req.label.strip() or "이동 입구",
        "x": req.x,
        "y": req.y,
        "radius": max(20, min(2000, req.radius)),
        "to_map_id": req.to_map_id,
        "target_x": req.target_x,
        "target_y": req.target_y,
    }

    if SUPABASE_CLIENT:
        try:
            if req.id:
                SUPABASE_CLIENT.table("game_portals").update(payload).eq("id", req.id).execute()
            else:
                SUPABASE_CLIENT.table("game_portals").insert(payload).execute()
            ensure_world_loaded(force=True)
            return {"status": "ok", "message": "연결(입구/포털) 정보가 저장되었습니다."}
        except Exception as e:
            return {"status": "error", "message": f"DB 저장 오류: {str(e)}"}

    if req.id:
        for idx, p in enumerate(WORLD_CACHE["portals"]):
            if p.get("id") == req.id:
                WORLD_CACHE["portals"][idx] = {"id": req.id, **payload}
                break
    else:
        new_id = max([p.get("id", 0) for p in WORLD_CACHE["portals"]] + [0]) + 1
        WORLD_CACHE["portals"].append({"id": new_id, **payload})

    return {"status": "ok", "message": "연결(입구/포털) 정보가 저장되었습니다."}


@router.delete("/api/admin/portals/{portal_id}")
async def delete_admin_portal(portal_id: int):
    if SUPABASE_CLIENT:
        try:
            SUPABASE_CLIENT.table("game_portals").delete().eq("id", portal_id).execute()
            ensure_world_loaded(force=True)
            return {"status": "ok", "message": "연결이 삭제되었습니다."}
        except Exception as e:
            return {"status": "error", "message": f"DB 삭제 오류: {str(e)}"}

    WORLD_CACHE["portals"] = [p for p in WORLD_CACHE["portals"] if p.get("id") != portal_id]
    return {"status": "ok", "message": "연결이 삭제되었습니다."}


@router.post("/api/admin/assets")
async def save_admin_asset(req: AssetSaveRequest):
    clean_id = re.sub(r"[^a-zA-Z0-9_-]", "_", req.asset_id.strip())
    if not clean_id:
        return {"status": "error", "message": "사물 ID를 입력해 주세요."}

    stored_image_data = req.image_data
    if stored_image_data and stored_image_data.startswith("data:image/"):
        try:
            header, b64_body = stored_image_data.split(",", 1)
            ext = "svg" if "svg" in header else ("webp" if "webp" in header else "png")
            file_path = ASSETS_OBJ_DIR / f"{clean_id}.{ext}"
            file_path.write_bytes(base64.b64decode(b64_body))
        except Exception:
            pass

    existing = WORLD_CACHE["assets"].get(clean_id, {})
    if not stored_image_data and existing.get("image_data"):
        stored_image_data = existing.get("image_data")

    payload = {
        "asset_id": clean_id,
        "name": req.name.strip() or clean_id,
        "render_mode": req.render_mode,
        "image_data": stored_image_data,
        "width": max(16, min(1024, req.width)),
        "height": max(16, min(1024, req.height)),
        "has_collision": req.has_collision,
        "col_w": max(8, req.col_w),
        "col_h": max(8, req.col_h),
        "col_offset_x": max(0, req.col_offset_x),
        "col_offset_y": max(0, req.col_offset_y),
    }

    if SUPABASE_CLIENT:
        try:
            SUPABASE_CLIENT.table("game_asset_types").upsert(payload).execute()
            ensure_world_loaded(force=True)
            return {"status": "ok", "message": f"사물 '{payload['name']}' 저장 완료"}
        except Exception as e:
            return {"status": "error", "message": f"DB 저장 오류: {str(e)}"}

    WORLD_CACHE["assets"][clean_id] = payload
    return {"status": "ok", "message": f"사물 '{payload['name']}' 저장 완료"}


@router.delete("/api/admin/assets/{asset_id}")
async def delete_admin_asset(asset_id: str):
    if asset_id in ("pixel_tree", "shop_building", "fountain"):
        return {"status": "error", "message": "기본 제공 사물은 삭제할 수 없습니다."}

    if SUPABASE_CLIENT:
        try:
            SUPABASE_CLIENT.table("game_asset_types").delete().eq("asset_id", asset_id).execute()
            ensure_world_loaded(force=True)
            return {"status": "ok", "message": "사물이 삭제되었습니다."}
        except Exception as e:
            return {"status": "error", "message": f"DB 삭제 오류: {str(e)}"}

    WORLD_CACHE["assets"].pop(asset_id, None)
    WORLD_CACHE["map_objects"] = [o for o in WORLD_CACHE["map_objects"] if o["asset_id"] != asset_id]
    return {"status": "ok", "message": "사물이 삭제되었습니다."}


@router.post("/api/admin/objects")
async def save_admin_object(req: MapObjectSaveRequest):
    payload = {
        "map_id": req.map_id,
        "asset_id": req.asset_id,
        "label": req.label.strip(),
        "x": req.x,
        "y": req.y,
        "scale": max(0.2, min(5.0, req.scale)),
    }

    if SUPABASE_CLIENT:
        try:
            if req.id:
                SUPABASE_CLIENT.table("game_map_objects").update(payload).eq("id", req.id).execute()
            else:
                SUPABASE_CLIENT.table("game_map_objects").insert(payload).execute()
            ensure_world_loaded(force=True)
            return {"status": "ok", "message": "맵 위에 사물이 배치되었습니다."}
        except Exception as e:
            return {"status": "error", "message": f"DB 저장 오류: {str(e)}"}

    if req.id:
        for idx, o in enumerate(WORLD_CACHE["map_objects"]):
            if o.get("id") == req.id:
                WORLD_CACHE["map_objects"][idx] = {"id": req.id, **payload}
                break
    else:
        new_id = max([o.get("id", 0) for o in WORLD_CACHE["map_objects"]] + [0]) + 1
        WORLD_CACHE["map_objects"].append({"id": new_id, **payload})

    return {"status": "ok", "message": "맵 위에 사물이 배치되었습니다."}


@router.delete("/api/admin/objects/{object_id}")
async def delete_admin_object(object_id: int):
    if SUPABASE_CLIENT:
        try:
            SUPABASE_CLIENT.table("game_map_objects").delete().eq("id", object_id).execute()
            ensure_world_loaded(force=True)
            return {"status": "ok", "message": "배치된 사물이 제거되었습니다."}
        except Exception as e:
            return {"status": "error", "message": f"DB 삭제 오류: {str(e)}"}

    WORLD_CACHE["map_objects"] = [o for o in WORLD_CACHE["map_objects"] if o.get("id") != object_id]
    return {"status": "ok", "message": "배치된 사물이 제거되었습니다."}


@router.post("/api/sync")
async def sync_world(req: SyncRequest):
    global LAST_NPC_MOVE
    ensure_world_loaded()
    now = time.time()

    ACTIVE_PLAYERS[req.player_id] = {
        "name": req.name,
        "avatar_id": req.avatar_id,
        "map_id": req.map_id,
        "x": req.x,
        "y": req.y,
        "is_moving": req.is_moving,
        "last_seen": now,
    }

    expired = [pid for pid, info in ACTIVE_PLAYERS.items() if now - info["last_seen"] > 5.0]
    for pid in expired:
        del ACTIVE_PLAYERS[pid]

    if now - LAST_NPC_MOVE > 3.0:
        LAST_NPC_MOVE = now
        for npc in WORLD_CACHE["npcs"].values():
            if not npc.get("occupied_by_user"):
                m_info = WORLD_CACHE["maps"].get(npc["map_id"], {"width": 2400, "height": 1600})
                max_x = max(250, m_info["width"] - 250)
                max_y = max(220, m_info["height"] - 220)
                npc["x"] = max(200, min(max_x, npc["x"] + random.randint(-28, 28)))
                npc["y"] = max(200, min(max_y, npc["y"] + random.randint(-28, 28)))

    max_dist_sq = req.view_radius * req.view_radius
    same_map_count = 0
    visible_players = []

    for pid, info in ACTIVE_PLAYERS.items():
        if info["map_id"] != req.map_id:
            continue
        same_map_count += 1
        if pid == req.player_id:
            continue
        dx = info["x"] - req.x
        dy = info["y"] - req.y
        if (dx * dx + dy * dy) <= max_dist_sq:
            visible_players.append({
                "id": pid,
                "name": info["name"],
                "avatar_id": info["avatar_id"],
                "x": info["x"],
                "y": info["y"],
                "is_moving": info["is_moving"],
            })

    visible_npcs = []
    for npc in WORLD_CACHE["npcs"].values():
        if npc["map_id"] != req.map_id:
            continue
        dx = npc["x"] - req.x
        dy = npc["y"] - req.y
        if (dx * dx + dy * dy) <= max_dist_sq:
            visible_npcs.append(npc)

    return {
        "total_online": len(ACTIVE_PLAYERS),
        "map_online": same_map_count,
        "players": visible_players,
        "residents": visible_npcs,
    }


@router.post("/api/interact")
async def interact_with_resident(req: InteractRequest, background_tasks: BackgroundTasks):
    ensure_world_loaded()
    npc = WORLD_CACHE["npcs"].get(req.npc_id)
    if not npc:
        return {"status": "error", "message": "주민을 찾을 수 없습니다."}

    if req.action == "talk":
        dialogues = npc.get("dialogues") or ["안녕하세요!"]
        msg = random.choice(dialogues)
        return {"status": "ok", "message": f"[{npc['name']}] {msg}"}

    if req.action in ("buy_cart", "buy"):
        st = get_user_state_fast(req.user_key, req.user_name)
        wallet = st["wallet"]
        inv = st["inv"]

        shop_catalog = {
            s["item_id"]: s for s in (npc.get("shop_items") or [
                {"item_id": npc.get("item_id") or "item_gukbap", "name": npc.get("item") or "상품", "price": npc.get("price", 10)}
            ])
        }

        raw_cart = req.cart or []
        if not raw_cart and req.action == "buy":
            default_id = npc.get("item_id") or "item_gukbap"
            raw_cart = [CartItem(item_id=default_id, quantity=max(1, int(req.quantity or 1)))]

        valid_lines = []
        total_cost = 0
        total_qty = 0

        for entry in raw_cart:
            q = int(entry.quantity or 0)
            if q <= 0:
                continue
            shop_item = shop_catalog.get(entry.item_id)
            if not shop_item:
                return {"status": "error", "message": f"이 상인은 해당 상품({entry.item_id})을 판매하지 않습니다."}
            unit_price = int(shop_item.get("price", 10))
            total_cost += unit_price * q
            total_qty += q
            valid_lines.append((entry.item_id, shop_item["name"], q))

        if not valid_lines:
            return {"status": "error", "message": "구매할 품목의 수량을 1개 이상 선택해 주세요."}

        if wallet["points"] < total_cost:
            return {
                "status": "error",
                "message": f"포인트가 부족합니다! (보유: {wallet['points']} P / 필요: {total_cost} P)"
            }

        wallet["points"] -= total_cost
        changed_items: dict[str, int] = {}
        for item_id, _, q in valid_lines:
            next_qty = inv.get(item_id, 0) + q
            inv[item_id] = next_qty
            changed_items[item_id] = next_qty

        background_tasks.add_task(
            persist_wallet_and_items_batch,
            wallet["user_key"], dict(wallet), changed_items
        )

        summary_str = ", ".join([f"{name} {q}개" for _, name, q in valid_lines])
        return {
            "status": "ok",
            "message": f"[{npc['name']}] {summary_str} (총 {total_cost} P) 구매 완료!",
            "wallet": wallet,
            "inventory": format_inventory_list(inv),
        }

    if req.action == "sell_cart":
        st = get_user_state_fast(req.user_key, req.user_name)
        wallet = st["wallet"]
        inv = st["inv"]

        valid_lines = []
        for entry in (req.cart or []):
            q = int(entry.quantity or 0)
            if q <= 0:
                continue
            cur_qty = inv.get(entry.item_id, 0)
            if cur_qty < q:
                meta = WORLD_CACHE["items"].get(entry.item_id, {"name": entry.item_id})
                return {"status": "error", "message": f"'{meta['name']}' 보유 수량이 부족합니다. (보유: {cur_qty}개)"}
            valid_lines.append((entry.item_id, q))

        if not valid_lines:
            return {"status": "error", "message": "판매할 수량을 1개 이상 선택해 주세요."}

        total_gain = 0
        total_qty = 0
        changed_items: dict[str, int] = {}
        names_summary = []

        for item_id, q in valid_lines:
            meta = WORLD_CACHE["items"].get(item_id, {"name": item_id, "base_price": 10})
            unit_sell = max(1, int(round(meta.get("base_price", 10) * 0.7)))
            total_gain += unit_sell * q
            total_qty += q
            names_summary.append(f"{meta['name']} {q}개")
            next_qty = inv.get(item_id, 0) - q
            if next_qty <= 0:
                inv.pop(item_id, None)
                changed_items[item_id] = 0
            else:
                inv[item_id] = next_qty
                changed_items[item_id] = next_qty

        wallet["points"] = max(0, wallet["points"] + total_gain)
        background_tasks.add_task(
            persist_wallet_and_items_batch,
            wallet["user_key"], dict(wallet), changed_items
        )

        return {
            "status": "ok",
            "message": f"[{npc['name']}] {', '.join(names_summary)} 판매 완료! (+{total_gain} P)",
            "wallet": wallet,
            "inventory": format_inventory_list(inv),
        }

    if req.action == "takeover":
        if npc.get("occupied_by_user"):
            return {
                "status": "error",
                "message": f"이미 '{npc['occupied_by_user']}' 님이 이 역할을 맡고 있습니다."
            }
        npc["occupied_by_user"] = req.user_name
        npc["name"] = f"{req.user_name} (유저 운영 중)"

        if SUPABASE_CLIENT:
            try:
                SUPABASE_CLIENT.table("game_npcs").update({
                    "occupied_by_user": req.user_name,
                    "name": npc["name"]
                }).eq("id", npc["id"]).execute()
            except Exception:
                pass

        return {
            "status": "ok",
            "message": f"축하합니다! 이제 '{npc['role']}' 자리를 AI로부터 인수했습니다."
        }

    return {"status": "error", "message": "알 수 없는 요청입니다."}