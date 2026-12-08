from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from app.core.database import supabase
from app.api.deps import get_current_user, get_current_user_optional
from .schemas import ConversationGroupCreate, ConversationDialogueCreate

router = APIRouter(prefix="/api/v1/modules/korean_conversation", tags=["korean_conversation"])


def _require_staff(user: dict):
    grade = str(user.get("grade", "")).strip().upper()
    if grade not in ("ADMIN", "TEACHER"):
        raise HTTPException(status_code=403, detail="관리자 또는 선생님 권한이 필요합니다.")


# =========================================================
# 1. 그룹(단원) API
# =========================================================
@router.get("/groups")
def list_groups():
    res = supabase.table("conversation_groups").select("*").order("sort_order", desc=False).order("created_at", desc=False).execute()
    return res.data or []


@router.post("/groups")
def create_group(payload: ConversationGroupCreate, user: dict = Depends(get_current_user)):
    _require_staff(user)
    res = supabase.table("conversation_groups").insert(payload.model_dump()).execute()
    return res.data[0] if res.data else {}


@router.delete("/groups/{group_id}")
def delete_group(group_id: str, user: dict = Depends(get_current_user)):
    _require_staff(user)
    supabase.table("conversation_groups").delete().eq("id", group_id).execute()
    return {"ok": True}


# =========================================================
# 2. 회화 시나리오 목록 & 상세 조회
# =========================================================
@router.get("/dialogues")
def list_dialogues(
    group_id: Optional[str] = Query(None),
    level: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
):
    query = supabase.table("conversation_dialogues").select("*, conversation_groups(id, title, title_id, level)")
    if group_id == "UNGROUPED":
        query = query.is_("group_id", "null")
    elif group_id:
        query = query.eq("group_id", group_id)

    if level:
        query = query.eq("level", level)
    if q:
        query = query.ilike("title", f"%{q}%")

    res = query.order("created_at", desc=True).execute()
    return res.data or []


@router.get("/dialogues/{dialogue_id}")
def get_dialogue_detail(dialogue_id: str):
    d_res = (
        supabase.table("conversation_dialogues")
        .select("*, conversation_groups(id, title, title_id, level)")
        .eq("id", dialogue_id)
        .single()
        .execute()
    )
    if not d_res.data:
        raise HTTPException(status_code=404, detail="회화 자료를 찾을 수 없습니다.")

    l_res = (
        supabase.table("conversation_lines")
        .select("*")
        .eq("dialogue_id", dialogue_id)
        .order("line_order", desc=False)
        .execute()
    )
    dialogue = d_res.data
    dialogue["lines"] = l_res.data or []
    return dialogue


# =========================================================
# 3. 회화 시나리오 등록 · 수정 · 삭제
# =========================================================
@router.post("/dialogues")
def create_dialogue(payload: ConversationDialogueCreate, user: dict = Depends(get_current_user)):
    _require_staff(user)
    if not payload.lines:
        raise HTTPException(status_code=400, detail="최소 1개 이상의 대화 문장을 입력해 주세요.")

    header_data = {
        "group_id": payload.group_id or None,
        "title": payload.title,
        "title_id": payload.title_id or None,
        "level": payload.level,
        "tags": payload.tags,
        "roles": [r.model_dump() for r in payload.roles],
        "author_id": str(user.get("id", "")),
        "author_name": user.get("nickname") or user.get("username") or "선생님",
    }
    d_res = supabase.table("conversation_dialogues").insert(header_data).execute()
    if not d_res.data:
        raise HTTPException(status_code=500, detail="회화 저장 실패")

    dialogue_id = d_res.data[0]["id"]
    lines_rows = [
        {
            "dialogue_id": dialogue_id,
            "line_order": idx + 1,
            "speaker_name": line.speaker_name,
            "text_ko": line.text_ko,
            "text_id": line.text_id or "",
        }
        for idx, line in enumerate(payload.lines)
    ]
    supabase.table("conversation_lines").insert(lines_rows).execute()
    return {"id": dialogue_id, "ok": True}


@router.put("/dialogues/{dialogue_id}")
def update_dialogue(dialogue_id: str, payload: ConversationDialogueCreate, user: dict = Depends(get_current_user)):
    _require_staff(user)
    header_data = {
        "group_id": payload.group_id or None,
        "title": payload.title,
        "title_id": payload.title_id or None,
        "level": payload.level,
        "tags": payload.tags,
        "roles": [r.model_dump() for r in payload.roles],
    }
    supabase.table("conversation_dialogues").update(header_data).eq("id", dialogue_id).execute()

    # 기존 대사 교체
    supabase.table("conversation_lines").delete().eq("dialogue_id", dialogue_id).execute()
    lines_rows = [
        {
            "dialogue_id": dialogue_id,
            "line_order": idx + 1,
            "speaker_name": line.speaker_name,
            "text_ko": line.text_ko,
            "text_id": line.text_id or "",
        }
        for idx, line in enumerate(payload.lines)
    ]
    if lines_rows:
        supabase.table("conversation_lines").insert(lines_rows).execute()
    return {"id": dialogue_id, "ok": True}


@router.delete("/dialogues/{dialogue_id}")
def delete_dialogue(dialogue_id: str, user: dict = Depends(get_current_user)):
    _require_staff(user)
    supabase.table("conversation_dialogues").delete().eq("id", dialogue_id).execute()
    return {"ok": True}