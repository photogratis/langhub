from fastapi import APIRouter, HTTPException, BackgroundTasks
from fastapi.responses import HTMLResponse, Response, FileResponse
from pydantic import BaseModel
from pathlib import Path
from typing import Optional, List, Dict
import os
import re
import base64
import random
import time

router = APIRouter(prefix="/village_world", tags=["village_world"])

UI_DIR = Path(__file__).parent / "ui"
ASSETS_OBJ_DIR = UI_DIR / "assets" / "objects"
ASSETS_ITEM_DIR = UI_DIR / "assets" / "items"
ASSETS_OBJ_DIR.mkdir(parents=True, exist_ok=True)
ASSETS_ITEM_DIR.mkdir(parents=True, exist_ok=True)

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

# 아이템 자체에는 금액(base_price)을 두지 않고 무게, 이미지, 무게한도 보너스, 리니지식 인챈트 설정을 가집니다.
DEFAULT_ITEMS = {
    "item_gukbap": {
        "item_id": "item_gukbap",
        "name": "따뜻한 국밥",
        "category": "food",
        "description": "든든하게 배를 채워주는 전통 한식입니다.",
        "image_data": None,
        "weight": 2.5,
        "max_weight_bonus": 0.0,
        "hunger_restore": 35,
        "thirst_restore": 10,
        "stamina_restore": 10,
        "enchantable": False,
        "safe_enchant": 0,
        "enchant_rates": {},
        "luck_bonus_rate": 0.0,
    },
    "item_kimbap": {
        "item_id": "item_kimbap",
        "name": "참치 김밥",
        "category": "food",
        "description": "간편하게 먹기 좋은 한 줄 김밥입니다.",
        "image_data": None,
        "weight": 1.0,
        "max_weight_bonus": 0.0,
        "hunger_restore": 22,
        "thirst_restore": 0,
        "stamina_restore": 5,
        "enchantable": False,
        "safe_enchant": 0,
        "enchant_rates": {},
        "luck_bonus_rate": 0.0,
    },
    "item_americano": {
        "item_id": "item_americano",
        "name": "아이스 아메리카노",
        "category": "drink",
        "description": "시원하게 갈증을 날려주는 카페 인기 메뉴입니다.",
        "image_data": None,
        "weight": 1.2,
        "max_weight_bonus": 0.0,
        "hunger_restore": 0,
        "thirst_restore": 30,
        "stamina_restore": 5,
        "enchantable": False,
        "safe_enchant": 0,
        "enchant_rates": {},
        "luck_bonus_rate": 0.0,
    },
    "item_kopi_joss": {
        "item_id": "item_kopi_joss",
        "name": "코피 조스 (Kopi Joss)",
        "category": "drink",
        "description": "족자카르타 명물 숯불 커피입니다.",
        "image_data": None,
        "weight": 1.5,
        "max_weight_bonus": 0.0,
        "hunger_restore": 5,
        "thirst_restore": 35,
        "stamina_restore": 15,
        "enchantable": False,
        "safe_enchant": 0,
        "enchant_rates": {},
        "luck_bonus_rate": 0.0,
    },
    "item_berry_juice": {
        "item_id": "item_berry_juice",
        "name": "산딸기 주스",
        "category": "drink",
        "description": "숲속 열매로 짠 새콤달콤한 주스입니다.",
        "image_data": None,
        "weight": 1.0,
        "max_weight_bonus": 0.0,
        "hunger_restore": 5,
        "thirst_restore": 28,
        "stamina_restore": 10,
        "enchantable": False,
        "safe_enchant": 0,
        "enchant_rates": {},
        "luck_bonus_rate": 0.0,
    },
    "item_herb": {
        "item_id": "item_herb",
        "name": "숲의 회복 약초",
        "category": "material",
        "description": "동쪽 평화의 숲에서 채집한 신선한 약초입니다.",
        "image_data": None,
        "weight": 0.5,
        "max_weight_bonus": 0.0,
        "hunger_restore": 5,
        "thirst_restore": 5,
        "stamina_restore": 25,
        "enchantable": False,
        "safe_enchant": 0,
        "enchant_rates": {},
        "luck_bonus_rate": 0.0,
    },
    "item_wooden_sword": {
        "item_id": "item_wooden_sword",
        "name": "수련용 목검",
        "category": "equip",
        "description": "안전 +6까지 100% 강화되는 기본 수련용 검입니다. (+7부터 파괴 위험)",
        "image_data": None,
        "weight": 12.0,
        "max_weight_bonus": 0.0,
        "hunger_restore": 0,
        "thirst_restore": 0,
        "stamina_restore": 0,
        "enchantable": True,
        "safe_enchant": 6,
        "enchant_rates": {"6": 50, "7": 33, "8": 20, "9": 10, "default": 5},
        "luck_bonus_rate": 0.0,
    },
    "item_wood_shield": {
        "item_id": "item_wood_shield",
        "name": "튼튼한 참나무 방패",
        "category": "equip",
        "description": "안전 +4까지 100% 강화되는 방패입니다. (+5부터 파괴 위험)",
        "image_data": None,
        "weight": 15.0,
        "max_weight_bonus": 0.0,
        "hunger_restore": 0,
        "thirst_restore": 0,
        "stamina_restore": 0,
        "enchantable": True,
        "safe_enchant": 4,
        "enchant_rates": {"4": 50, "5": 33, "6": 20, "7": 10, "default": 5},
        "luck_bonus_rate": 0.0,
    },
    "item_enchant_scroll": {
        "item_id": "item_enchant_scroll",
        "name": "장비 강화 주문서 (데이)",
        "category": "enchant_scroll",
        "description": "강화 가능한 장비의 인챈트 수치를 +1 시도합니다.",
        "image_data": None,
        "weight": 0.2,
        "max_weight_bonus": 0.0,
        "hunger_restore": 0,
        "thirst_restore": 0,
        "stamina_restore": 0,
        "enchantable": False,
        "safe_enchant": 0,
        "enchant_rates": {},
        "luck_bonus_rate": 0.0,
    },
    "item_protect_scroll": {
        "item_id": "item_protect_scroll",
        "name": "고대의 장비 보호 주문서",
        "category": "enchant_protect",
        "description": "강화 실패 시 장비가 증발(파괴)되지 않도록 1회 보호해 줍니다.",
        "image_data": None,
        "weight": 0.2,
        "max_weight_bonus": 0.0,
        "hunger_restore": 0,
        "thirst_restore": 0,
        "stamina_restore": 0,
        "enchantable": False,
        "safe_enchant": 0,
        "enchant_rates": {},
        "luck_bonus_rate": 0.0,
    },
    "item_luck_stone": {
        "item_id": "item_luck_stone",
        "name": "장인의 행운 숫돌 (+15%)",
        "category": "enchant_luck",
        "description": "강화 시 함께 사용하면 성공 확률이 +15% 상승합니다. (최대 95% 상한)",
        "image_data": None,
        "weight": 0.5,
        "max_weight_bonus": 0.0,
        "hunger_restore": 0,
        "thirst_restore": 0,
        "stamina_restore": 0,
        "enchantable": False,
        "safe_enchant": 0,
        "enchant_rates": {},
        "luck_bonus_rate": 15.0,
    },
    "item_weight_bag": {
        "item_id": "item_weight_bag",
        "name": "차원 확장 배낭 (+50kg)",
        "category": "weight_bag",
        "description": "가방에 소지하고 있으면 캐릭터 최대 무게 한도가 +50 증가합니다.",
        "image_data": None,
        "weight": 2.0,
        "max_weight_bonus": 50.0,
        "hunger_restore": 0,
        "thirst_restore": 0,
        "stamina_restore": 0,
        "enchantable": False,
        "safe_enchant": 0,
        "enchant_rates": {},
        "luck_bonus_rate": 0.0,
    },
    "item_iron_ore": {
        "item_id": "item_iron_ore",
        "name": "단단한 철광석",
        "category": "material",
        "description": "대장간 화로에서 제련할 수 있는 무거운 원석입니다.",
        "image_data": None,
        "weight": 8.0,
        "max_weight_bonus": 0.0,
        "hunger_restore": 0,
        "thirst_restore": 0,
        "stamina_restore": 0,
        "enchantable": False,
        "safe_enchant": 0,
        "enchant_rates": {},
        "luck_bonus_rate": 0.0,
    },
}

DEFAULT_NPCS = [
    {
        "id": "npc_1",
        "map_id": "village_plaza",
        "name": "AI 대장장이 민수",
        "role": "무기 · 강화주문서 상인",
        "x": 1020,
        "y": 730,
        "item_id": "item_wooden_sword",
        "item": "수련용 목검",
        "price": 10,
        "shop_items": [
            {"item_id": "item_wooden_sword", "name": "수련용 목검", "price": 10},
            {"item_id": "item_wood_shield", "name": "튼튼한 참나무 방패", "price": 12},
            {"item_id": "item_enchant_scroll", "name": "장비 강화 주문서 (데이)", "price": 15},
            {"item_id": "item_protect_scroll", "name": "고대의 장비 보호 주문서", "price": 30},
            {"item_id": "item_luck_stone", "name": "장인의 행운 숫돌 (+15%)", "price": 20},
        ],
        "occupied_by_user": None,
        "dialogues": ["장비와 강화 주문서, 파괴 방지 주문서까지 준비되어 있습니다!", "안전 인챈트 구간 이후에는 보호 주문서를 꼭 챙기세요."],
    },
    {
        "id": "npc_2",
        "map_id": "village_plaza",
        "name": "AI 상인 지영",
        "role": "식량 · 잡화 · 배낭 상인",
        "x": 1380,
        "y": 750,
        "item_id": "item_gukbap",
        "item": "따뜻한 국밥",
        "price": 5,
        "shop_items": [
            {"item_id": "item_gukbap", "name": "따뜻한 국밥", "price": 5},
            {"item_id": "item_kimbap", "name": "참치 김밥", "price": 3},
            {"item_id": "item_americano", "name": "아이스 아메리카노", "price": 4},
            {"item_id": "item_weight_bag", "name": "차원 확장 배낭 (+50kg)", "price": 40},
        ],
        "occupied_by_user": None,
        "dialogues": ["가방 무게가 꽉 찼다면 차원 확장 배낭을 하나 챙겨 보세요! 최대 무게가 50 늘어납니다."],
    },
    {
        "id": "npc_3",
        "map_id": "village_plaza",
        "name": "AI 안내원 현우",
        "role": "학당 카페 · 튜터",
        "x": 1200,
        "y": 930,
        "item_id": "item_americano",
        "item": "아이스 아메리카노",
        "price": 4,
        "shop_items": [
            {"item_id": "item_americano", "name": "아이스 아메리카노", "price": 4},
            {"item_id": "item_kopi_joss", "name": "코피 조스 (Kopi Joss)", "price": 6},
        ],
        "occupied_by_user": None,
        "dialogues": ["무게 제한을 넘기지 않도록 가방 무게를 수시로 확인하세요!"],
    },
    {
        "id": "npc_4",
        "map_id": "east_forest",
        "name": "AI 숲지기 수진",
        "role": "약초 · 광석 상인",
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
        "dialogues": ["철광석은 개당 무게가 8이나 나가니 배낭 여유를 확인하고 구매하세요!"],
    },
    {
        "id": "npc_5",
        "map_id": "indoor_smithy",
        "name": "AI 견습생 철수",
        "role": "화로 · 강화 보조 상인",
        "x": 600,
        "y": 420,
        "item_id": "item_enchant_scroll",
        "item": "장비 강화 주문서 (데이)",
        "price": 15,
        "shop_items": [
            {"item_id": "item_enchant_scroll", "name": "장비 강화 주문서 (데이)", "price": 15},
            {"item_id": "item_protect_scroll", "name": "고대의 장비 보호 주문서", "price": 30},
            {"item_id": "item_luck_stone", "name": "장인의 행운 숫돌 (+15%)", "price": 20},
        ],
        "occupied_by_user": None,
        "dialogues": ["대장간 작업실에서는 내 가방 창에서 바로 장비를 인챈트할 수 있습니다!"],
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
        ],
        "occupied_by_user": None,
        "dialogues": ["시원한 음료와 김밥을 챙겨 가세요!"],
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

# inv 구조: {"item_id:enchant_level": {"item_id": str, "enchant_level": int, "quantity": int}}
USER_STATE_CACHE: dict[str, dict] = {}
ACTIVE_PLAYERS: dict[str, dict] = {}
LAST_NPC_MOVE = 0.0


def make_inv_slot_key(item_id: str, enchant_level: int = 0) -> str:
    return f"{item_id}:{int(enchant_level)}"


def parse_inv_slot_key(slot_key: str) -> tuple[str, int]:
    if ":" in slot_key:
        iid, elv = slot_key.rsplit(":", 1)
        try:
            return iid, int(elv)
        except ValueError:
            return iid, 0
    return slot_key, 0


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
                it["weight"] = float(it.get("weight") or 1.0)
                it["max_weight_bonus"] = float(it.get("max_weight_bonus") or 0.0)
                it["enchantable"] = bool(it.get("enchantable", False))
                it["safe_enchant"] = int(it.get("safe_enchant") or 0)
                it["enchant_rates"] = it.get("enchant_rates") or {}
                it["luck_bonus_rate"] = float(it.get("luck_bonus_rate") or 0.0)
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


def compute_weight_stats(wallet: dict, inv_slots: dict[str, dict]) -> dict:
    base_max = float(wallet.get("base_max_weight") or 100.0)
    bonus_max = 0.0
    current_weight = 0.0

    for slot in inv_slots.values():
        qty = int(slot.get("quantity") or 0)
        if qty <= 0:
            continue
        meta = WORLD_CACHE["items"].get(slot["item_id"], {})
        w = float(meta.get("weight") or 1.0)
        b = float(meta.get("max_weight_bonus") or 0.0)
        current_weight += w * qty
        bonus_max += b * qty

    total_max = round(base_max + bonus_max, 2)
    current_weight = round(current_weight, 2)
    return {
        "current_weight": current_weight,
        "base_max_weight": round(base_max, 2),
        "bonus_max_weight": round(bonus_max, 2),
        "max_weight": total_max,
    }


def format_inventory_list(inv_slots: dict[str, dict]) -> list[dict]:
    result = []
    for slot_key, slot in inv_slots.items():
        qty = int(slot.get("quantity") or 0)
        if qty <= 0:
            continue
        item_id = slot["item_id"]
        enchant_level = int(slot.get("enchant_level") or 0)
        item_meta = WORLD_CACHE["items"].get(item_id, {
            "item_id": item_id,
            "name": item_id,
            "category": "trade",
            "description": "",
            "image_data": None,
            "weight": 1.0,
            "max_weight_bonus": 0.0,
            "hunger_restore": 0,
            "thirst_restore": 0,
            "stamina_restore": 0,
            "enchantable": False,
            "safe_enchant": 0,
            "enchant_rates": {},
            "luck_bonus_rate": 0.0,
        })
        display_name = f"+{enchant_level} {item_meta['name']}" if enchant_level > 0 else item_meta["name"]
        result.append({
            **item_meta,
            "slot_key": slot_key,
            "enchant_level": enchant_level,
            "display_name": display_name,
            "quantity": qty,
        })
    result.sort(key=lambda x: (x["item_id"], x["enchant_level"]))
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
        "base_max_weight": 100.0,
    }
    inv_slots: dict[str, dict] = {}

    if SUPABASE_CLIENT:
        try:
            w_res = SUPABASE_CLIENT.table("game_user_wallets").select("*").eq("user_key", clean_key).execute()
            if w_res.data:
                wallet = w_res.data[0]
                wallet["base_max_weight"] = float(wallet.get("base_max_weight") or 100.0)
            else:
                SUPABASE_CLIENT.table("game_user_wallets").insert(wallet).execute()

            inv_res = SUPABASE_CLIENT.table("game_user_inventories").select("item_id, enchant_level, quantity").eq("user_key", clean_key).execute()
            for row in (inv_res.data or []):
                q = int(row.get("quantity") or 0)
                if q > 0:
                    elv = int(row.get("enchant_level") or 0)
                    skey = make_inv_slot_key(row["item_id"], elv)
                    inv_slots[skey] = {"item_id": row["item_id"], "enchant_level": elv, "quantity": q}
        except Exception:
            pass

    state_entry = {
        "wallet": wallet,
        "inv": inv_slots,
        "loaded_at": now,
    }
    USER_STATE_CACHE[clean_key] = state_entry
    return state_entry


def persist_wallet_and_slots_batch(user_key: str, wallet_snapshot: dict, changed_slots: dict[str, int]):
    """changed_slots: { "item_id:enchant_level": final_qty }"""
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
            "base_max_weight": float(wallet_snapshot.get("base_max_weight") or 100.0),
        }).execute()

        to_upsert = []
        for skey, final_qty in changed_slots.items():
            item_id, elv = parse_inv_slot_key(skey)
            if final_qty <= 0:
                SUPABASE_CLIENT.table("game_user_inventories").delete().eq("user_key", user_key).eq("item_id", item_id).eq("enchant_level", elv).execute()
            else:
                to_upsert.append({
                    "user_key": user_key,
                    "item_id": item_id,
                    "enchant_level": elv,
                    "quantity": final_qty
                })

        if to_upsert:
            SUPABASE_CLIENT.table("game_user_inventories").upsert(
                to_upsert,
                on_conflict="user_key,item_id,enchant_level"
            ).execute()
    except Exception:
        pass


def get_npc_buyback_unit_price(npc: Optional[dict], item_id: str, enchant_level: int = 0) -> int:
    """판매 가격은 판매자(NPC)의 취급 품목 시세를 기준으로 산정하고, 강화 수치당 보너스 반영"""
    base_npc_price = 5
    if npc:
        for s in (npc.get("shop_items") or []):
            if s.get("item_id") == item_id:
                base_npc_price = int(s.get("price") or 5)
                break
    sell_unit = max(1, int(round(base_npc_price * 0.7)))
    if enchant_level > 0:
        sell_unit += enchant_level * 5
    return sell_unit


class CartItem(BaseModel):
    item_id: str
    enchant_level: int = 0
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
    enchant_level: int = 0
    action: str  # 'use', 'sell', 'discard'
    quantity: int = 1


class InventoryBatchSellRequest(BaseModel):
    user_key: str
    user_name: str = "모험가"
    cart: List[CartItem]


class EnchantRequest(BaseModel):
    user_key: str
    user_name: str = "모험가"
    target_item_id: str
    target_enchant_level: int = 0
    scroll_item_id: str
    protect_item_id: Optional[str] = None
    luck_item_id: Optional[str] = None


class ItemSaveRequest(BaseModel):
    item_id: str
    name: str
    category: str = "food"
    description: str = ""
    image_data: Optional[str] = None
    weight: float = 1.0
    max_weight_bonus: float = 0.0
    hunger_restore: int = 0
    thirst_restore: int = 0
    stamina_restore: int = 0
    enchantable: bool = False
    safe_enchant: int = 0
    enchant_rates: Dict[str, float] = {}
    luck_bonus_rate: float = 0.0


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


@router.get("/assets/items/{filename}")
async def get_uploaded_item_image(filename: str):
    safe_name = Path(filename).name
    target = ASSETS_ITEM_DIR / safe_name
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
    w_stats = compute_weight_stats(st["wallet"], st["inv"])
    return {
        "wallet": {**st["wallet"], **w_stats},
        "inventory": format_inventory_list(st["inv"]),
        "items_catalog": list(WORLD_CACHE["items"].values()),
    }


@router.post("/api/inventory/action")
async def handle_inventory_action(req: InventoryActionRequest, background_tasks: BackgroundTasks):
    ensure_world_loaded()
    st = get_user_state_fast(req.user_key, req.user_name)
    wallet = st["wallet"]
    inv = st["inv"]

    skey = make_inv_slot_key(req.item_id, req.enchant_level)
    slot = inv.get(skey)
    if not slot or slot.get("quantity", 0) <= 0:
        return {"status": "error", "message": "가방에 해당 아이템이 없습니다."}

    cur_qty = int(slot["quantity"])
    qty = max(1, min(cur_qty, int(req.quantity or 1)))
    item_meta = WORLD_CACHE["items"].get(req.item_id, {
        "item_id": req.item_id,
        "name": req.item_id,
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
            inv.pop(skey, None)
        else:
            slot["quantity"] = next_qty

        background_tasks.add_task(
            persist_wallet_and_slots_batch,
            wallet["user_key"], dict(wallet), {skey: next_qty}
        )

        effects = []
        if h_add: effects.append(f"포만감 +{h_add}")
        if t_add: effects.append(f"갈증해소 +{t_add}")
        if s_add: effects.append(f"체력 +{s_add}")
        w_stats = compute_weight_stats(wallet, inv)
        return {
            "status": "ok",
            "message": f"'{item_meta['name']}' {qty}개를 사용했습니다! ({', '.join(effects)})",
            "wallet": {**wallet, **w_stats},
            "inventory": format_inventory_list(inv),
        }

    if req.action in ("sell", "discard"):
        next_qty = cur_qty - qty
        if next_qty <= 0:
            inv.pop(skey, None)
        else:
            slot["quantity"] = next_qty

        gain_msg = ""
        if req.action == "sell":
            unit_sell = get_npc_buyback_unit_price(None, req.item_id, req.enchant_level)
            total_gain = unit_sell * qty
            wallet["points"] = max(0, wallet["points"] + total_gain)
            gain_msg = f"처분해 {total_gain} P를 받았습니다."
        else:
            gain_msg = "가방에서 버렸습니다."

        background_tasks.add_task(
            persist_wallet_and_slots_batch,
            wallet["user_key"], dict(wallet), {skey: next_qty}
        )

        w_stats = compute_weight_stats(wallet, inv)
        disp_name = f"+{req.enchant_level} {item_meta['name']}" if req.enchant_level > 0 else item_meta["name"]
        return {
            "status": "ok",
            "message": f"'{disp_name}' {qty}개를 {gain_msg}",
            "wallet": {**wallet, **w_stats},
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
        skey = make_inv_slot_key(entry.item_id, entry.enchant_level)
        slot = inv.get(skey)
        cur_qty = int(slot["quantity"]) if slot else 0
        if cur_qty < q:
            meta = WORLD_CACHE["items"].get(entry.item_id, {"name": entry.item_id})
            return {"status": "error", "message": f"'{meta['name']}' 보유 수량이 부족합니다. (보유: {cur_qty}개)"}
        valid_lines.append((skey, entry.item_id, entry.enchant_level, q))

    if not valid_lines:
        return {"status": "error", "message": "선택한 수량이 없습니다."}

    total_gain = 0
    total_count = 0
    changed_slots: dict[str, int] = {}

    for skey, item_id, elv, q in valid_lines:
        unit_sell = get_npc_buyback_unit_price(None, item_id, elv)
        total_gain += unit_sell * q
        total_count += q
        next_qty = inv[skey]["quantity"] - q
        if next_qty <= 0:
            inv.pop(skey, None)
            changed_slots[skey] = 0
        else:
            inv[skey]["quantity"] = next_qty
            changed_slots[skey] = next_qty

    wallet["points"] = max(0, wallet["points"] + total_gain)
    background_tasks.add_task(
        persist_wallet_and_slots_batch,
        wallet["user_key"], dict(wallet), changed_slots
    )

    w_stats = compute_weight_stats(wallet, inv)
    return {
        "status": "ok",
        "message": f"총 {len(valid_lines)}종 ({total_count}개)을 일괄 처분해 +{total_gain} P를 받았습니다!",
        "wallet": {**wallet, **w_stats},
        "inventory": format_inventory_list(inv),
    }


@router.post("/api/inventory/enchant")
async def enchant_inventory_item(req: EnchantRequest, background_tasks: BackgroundTasks):
    """리니지식 인챈트 API: 안전인챈트 100% + 이후 구간별 확률 + 보호주문서(파괴방지) + 확률상승 아이템(최대 95% 상한)"""
    ensure_world_loaded()
    st = get_user_state_fast(req.user_key, req.user_name)
    wallet = st["wallet"]
    inv = st["inv"]

    target_skey = make_inv_slot_key(req.target_item_id, req.target_enchant_level)
    target_slot = inv.get(target_skey)
    if not target_slot or target_slot.get("quantity", 0) <= 0:
        return {"status": "error", "message": "강화할 대상 장비가 가방에 없습니다."}

    target_meta = WORLD_CACHE["items"].get(req.target_item_id)
    if not target_meta or not target_meta.get("enchantable"):
        return {"status": "error", "message": "강화할 수 없는 아이템입니다."}

    scroll_skey = make_inv_slot_key(req.scroll_item_id, 0)
    scroll_slot = inv.get(scroll_skey)
    scroll_meta = WORLD_CACHE["items"].get(req.scroll_item_id)
    if not scroll_slot or scroll_slot.get("quantity", 0) <= 0 or not scroll_meta or scroll_meta.get("category") != "enchant_scroll":
        return {"status": "error", "message": "장비 강화 주문서가 부족합니다."}

    # 선택 보조 아이템 검증: 파괴 방지 아이템
    protect_skey = None
    protect_meta = None
    if req.protect_item_id:
        protect_skey = make_inv_slot_key(req.protect_item_id, 0)
        p_slot = inv.get(protect_skey)
        p_meta = WORLD_CACHE["items"].get(req.protect_item_id)
        if not p_slot or p_slot.get("quantity", 0) <= 0 or not p_meta or p_meta.get("category") != "enchant_protect":
            return {"status": "error", "message": "선택한 파괴 방지 아이템이 가방에 없습니다."}
        protect_meta = p_meta

    # 선택 보조 아이템 검증: 확률 상승 아이템
    luck_skey = None
    luck_bonus = 0.0
    if req.luck_item_id:
        luck_skey = make_inv_slot_key(req.luck_item_id, 0)
        l_slot = inv.get(luck_skey)
        l_meta = WORLD_CACHE["items"].get(req.luck_item_id)
        if not l_slot or l_slot.get("quantity", 0) <= 0 or not l_meta or l_meta.get("category") != "enchant_luck":
            return {"status": "error", "message": "선택한 확률 상승 아이템이 가방에 없습니다."}
        luck_bonus = float(l_meta.get("luck_bonus_rate") or 0.0)

    cur_elv = int(req.target_enchant_level)
    safe_elv = int(target_meta.get("safe_enchant") or 0)
    rates_map = target_meta.get("enchant_rates") or {}

    if cur_elv < safe_elv:
        final_rate = 100.0
        is_safe = True
    else:
        is_safe = False
        raw_base = rates_map.get(str(cur_elv), rates_map.get("default", 10.0))
        base_rate = float(raw_base)
        # 확률 상승 아이템을 사용해도 절대 100% 확정되지 않도록 최대 95% 상한 적용
        final_rate = min(95.0, max(1.0, base_rate + luck_bonus))

    changed_slots: dict[str, int] = {}

    def consume_one(skey_to_use: str):
        s = inv.get(skey_to_use)
        if not s:
            return
        nq = s["quantity"] - 1
        if nq <= 0:
            inv.pop(skey_to_use, None)
            changed_slots[skey_to_use] = 0
        else:
            s["quantity"] = nq
            changed_slots[skey_to_use] = nq

    # 주문서 및 사용한 보조 아이템 소모
    consume_one(scroll_skey)
    if protect_skey:
        consume_one(protect_skey)
    if luck_skey:
        consume_one(luck_skey)

    roll = random.uniform(0.0, 100.0)
    is_success = is_safe or (roll <= final_rate)

    if is_success:
        # 기존 강화 단계 1개 차감 후 +1 단계 슬롯에 추가
        consume_one(target_skey)
        next_elv = cur_elv + 1
        next_skey = make_inv_slot_key(req.target_item_id, next_elv)
        if next_skey in inv:
            inv[next_skey]["quantity"] += 1
        else:
            inv[next_skey] = {"item_id": req.target_item_id, "enchant_level": next_elv, "quantity": 1}
        changed_slots[next_skey] = inv[next_skey]["quantity"]

        result_state = "success"
        msg = f"✨ 강화 성공! +{cur_elv} {target_meta['name']} → +{next_elv} {target_meta['name']} (적용 확률: {final_rate:.1f}%)"
    else:
        if protect_meta:
            result_state = "protected"
            msg = f"🛡️ 강화 실패! 하지만 '{protect_meta['name']}'의 힘으로 +{cur_elv} {target_meta['name']}이(가) 파괴되지 않았습니다. (적용 확률: {final_rate:.1f}%)"
        else:
            consume_one(target_skey)
            result_state = "destroyed"
            msg = f"💥 강화 실패... +{cur_elv} {target_meta['name']}이(가) 푸른 빛을 내며 증발했습니다! (적용 확률: {final_rate:.1f}%)"

    background_tasks.add_task(
        persist_wallet_and_slots_batch,
        wallet["user_key"], dict(wallet), changed_slots
    )

    w_stats = compute_weight_stats(wallet, inv)
    return {
        "status": "ok",
        "enchant_result": result_state,
        "applied_rate": round(final_rate, 1),
        "message": msg,
        "wallet": {**wallet, **w_stats},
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

    stored_image_data = req.image_data
    if stored_image_data and stored_image_data.startswith("data:image/"):
        try:
            header, b64_body = stored_image_data.split(",", 1)
            ext = "svg" if "svg" in header else ("webp" if "webp" in header else "png")
            file_path = ASSETS_ITEM_DIR / f"{clean_id}.{ext}"
            file_path.write_bytes(base64.b64decode(b64_body))
        except Exception:
            pass

    existing = WORLD_CACHE["items"].get(clean_id, {})
    if not stored_image_data and existing.get("image_data"):
        stored_image_data = existing.get("image_data")

    sanitized_rates: Dict[str, float] = {}
    for k, v in (req.enchant_rates or {}).items():
        clean_k = str(k).strip()
        if clean_k:
            sanitized_rates[clean_k] = max(0.1, min(95.0, float(v)))

    payload = {
        "item_id": clean_id,
        "name": req.name.strip() or clean_id,
        "category": req.category,
        "description": req.description.strip(),
        "image_data": stored_image_data,
        "weight": max(0.0, round(float(req.weight), 2)),
        "max_weight_bonus": max(0.0, round(float(req.max_weight_bonus), 2)),
        "hunger_restore": int(req.hunger_restore),
        "thirst_restore": int(req.thirst_restore),
        "stamina_restore": int(req.stamina_restore),
        "enchantable": bool(req.enchantable),
        "safe_enchant": max(0, int(req.safe_enchant)),
        "enchant_rates": sanitized_rates,
        "luck_bonus_rate": max(0.0, min(50.0, float(req.luck_bonus_rate))),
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


@router.delete("/api/admin/items/{item_id}")
async def delete_admin_item(item_id: str):
    if SUPABASE_CLIENT:
        try:
            SUPABASE_CLIENT.table("game_items").delete().eq("item_id", item_id).execute()
            ensure_world_loaded(force=True)
            return {"status": "ok", "message": "아이템이 삭제되었습니다."}
        except Exception as e:
            return {"status": "error", "message": f"DB 삭제 오류: {str(e)}"}

    WORLD_CACHE["items"].pop(item_id, None)
    return {"status": "ok", "message": "아이템이 삭제되었습니다."}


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
        added_weight = 0.0
        added_max_bonus = 0.0

        for entry in raw_cart:
            q = int(entry.quantity or 0)
            if q <= 0:
                continue
            shop_item = shop_catalog.get(entry.item_id)
            if not shop_item:
                return {"status": "error", "message": f"이 상인은 해당 상품({entry.item_id})을 판매하지 않습니다."}
            unit_price = int(shop_item.get("price", 10))
            meta = WORLD_CACHE["items"].get(entry.item_id, {"weight": 1.0, "max_weight_bonus": 0.0})
            total_cost += unit_price * q
            added_weight += float(meta.get("weight") or 1.0) * q
            added_max_bonus += float(meta.get("max_weight_bonus") or 0.0) * q
            valid_lines.append((entry.item_id, shop_item["name"], q))

        if not valid_lines:
            return {"status": "error", "message": "구매할 품목의 수량을 1개 이상 선택해 주세요."}

        if wallet["points"] < total_cost:
            return {
                "status": "error",
                "message": f"포인트가 부족합니다! (보유: {wallet['points']} P / 필요: {total_cost} P)"
            }

        # 무게 한도 검사 (가방 확장 아이템 구매 시 해당 한도 증가분도 함께 반영)
        cur_w_stats = compute_weight_stats(wallet, inv)
        projected_weight = round(cur_w_stats["current_weight"] + added_weight, 2)
        projected_max = round(cur_w_stats["max_weight"] + added_max_bonus, 2)
        if projected_weight > projected_max:
            return {
                "status": "error",
                "message": f"무게 한도를 초과하여 구매할 수 없습니다! (구매 후 무게: {projected_weight} / 최대 한도: {projected_max})"
            }

        wallet["points"] -= total_cost
        changed_slots: dict[str, int] = {}
        for item_id, _, q in valid_lines:
            skey = make_inv_slot_key(item_id, 0)
            if skey in inv:
                inv[skey]["quantity"] += q
            else:
                inv[skey] = {"item_id": item_id, "enchant_level": 0, "quantity": q}
            changed_slots[skey] = inv[skey]["quantity"]

        background_tasks.add_task(
            persist_wallet_and_slots_batch,
            wallet["user_key"], dict(wallet), changed_slots
        )

        w_stats = compute_weight_stats(wallet, inv)
        summary_str = ", ".join([f"{name} {q}개" for _, name, q in valid_lines])
        return {
            "status": "ok",
            "message": f"[{npc['name']}] {summary_str} (총 {total_cost} P) 구매 완료!",
            "wallet": {**wallet, **w_stats},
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
            skey = make_inv_slot_key(entry.item_id, entry.enchant_level)
            slot = inv.get(skey)
            cur_qty = int(slot["quantity"]) if slot else 0
            if cur_qty < q:
                meta = WORLD_CACHE["items"].get(entry.item_id, {"name": entry.item_id})
                return {"status": "error", "message": f"'{meta['name']}' 보유 수량이 부족합니다. (보유: {cur_qty}개)"}
            valid_lines.append((skey, entry.item_id, entry.enchant_level, q))

        if not valid_lines:
            return {"status": "error", "message": "판매할 수량을 1개 이상 선택해 주세요."}

        total_gain = 0
        changed_slots: dict[str, int] = {}
        names_summary = []

        for skey, item_id, elv, q in valid_lines:
            meta = WORLD_CACHE["items"].get(item_id, {"name": item_id})
            unit_sell = get_npc_buyback_unit_price(npc, item_id, elv)
            total_gain += unit_sell * q
            disp = f"+{elv} {meta['name']}" if elv > 0 else meta["name"]
            names_summary.append(f"{disp} {q}개")
            next_qty = inv[skey]["quantity"] - q
            if next_qty <= 0:
                inv.pop(skey, None)
                changed_slots[skey] = 0
            else:
                inv[skey]["quantity"] = next_qty
                changed_slots[skey] = next_qty

        wallet["points"] = max(0, wallet["points"] + total_gain)
        background_tasks.add_task(
            persist_wallet_and_slots_batch,
            wallet["user_key"], dict(wallet), changed_slots
        )

        w_stats = compute_weight_stats(wallet, inv)
        return {
            "status": "ok",
            "message": f"[{npc['name']}] {', '.join(names_summary)} 판매 완료! (+{total_gain} P)",
            "wallet": {**wallet, **w_stats},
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