from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.database import supabase
from app.core.module_guard import require_module_access
from app.base.auth.dependencies import get_current_user
from app.modules.korean_reading.schemas import (
    ReadingGroupCreate,
    ReadingGroupUpdate,
    ReadingPassageCreate,
    ReadingPassageUpdate,
)
from app.modules.korean_reading.service import compute_passage_stats

router = APIRouter()


def require_teacher_or_admin(current_user: dict = Depends(get_current_user)) -> dict:
    grade = str(current_user.get("grade") or "").strip().upper()
    if grade not in {"ADMIN", "TEACHER"}:
        raise HTTPException(status_code=403, detail="교사 또는 관리자 권한이 필요합니다.")
    return current_user


### =========================================================
### 1. 지문 그룹 조회 · 등록 · 수정 · 삭제
### =========================================================
@router.get("/groups")
def list_reading_groups(
    user: Optional[dict] = Depends(require_module_access("korean_reading")),
):
    res = (
        supabase.table("reading_passage_groups")
        .select("*")
        .order("created_at", desc=False)
        .execute()
    )
    return res.data or []


@router.post("/groups")
def create_reading_group(
    req: ReadingGroupCreate,
    staff: dict = Depends(require_teacher_or_admin),
):
    tags = [t.strip() for t in req.tags if t.strip()]
    payload = {
        "title": req.title.strip(),
        "title_id": (req.title_id or "").strip() or None,
        "description": (req.description or "").strip(),
        "level": req.level.strip() or "초급",
        "tags": tags,
        "author_id": str(staff["id"]),
        "author_name": staff.get("nickname") or staff.get("email") or "선생님",
    }
    res = supabase.table("reading_passage_groups").insert(payload).execute()
    if not res.data:
        raise HTTPException(status_code=500, detail="그룹 생성에 실패했습니다.")
    return res.data[0]


@router.patch("/groups/{group_id}")
def update_reading_group(
    group_id: str,
    req: ReadingGroupUpdate,
    staff: dict = Depends(require_teacher_or_admin),
):
    existing = (
        supabase.table("reading_passage_groups").select("*").eq("id", group_id).execute()
    )
    if not existing.data:
        raise HTTPException(status_code=404, detail="그룹을 찾을 수 없습니다.")

    row = existing.data[0]
    if str(staff.get("grade") or "").upper() != "ADMIN" and str(
        row.get("author_id")
    ) != str(staff["id"]):
        raise HTTPException(status_code=403, detail="본인이 생성한 그룹만 수정할 수 있습니다.")

    tags = [t.strip() for t in req.tags if t.strip()]
    payload = {
        "title": req.title.strip(),
        "title_id": (req.title_id or "").strip() or None,
        "description": (req.description or "").strip(),
        "level": req.level.strip() or "초급",
        "tags": tags,
    }
    res = (
        supabase.table("reading_passage_groups")
        .update(payload)
        .eq("id", group_id)
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=500, detail="그룹 수정에 실패했습니다.")
    return res.data[0]


@router.delete("/groups/{group_id}")
def delete_reading_group(
    group_id: str,
    staff: dict = Depends(require_teacher_or_admin),
):
    existing = (
        supabase.table("reading_passage_groups").select("*").eq("id", group_id).execute()
    )
    if not existing.data:
        raise HTTPException(status_code=404, detail="그룹을 찾을 수 없습니다.")

    row = existing.data[0]
    if str(staff.get("grade") or "").upper() != "ADMIN" and str(
        row.get("author_id")
    ) != str(staff["id"]):
        raise HTTPException(status_code=403, detail="본인이 생성한 그룹만 삭제할 수 있습니다.")

    supabase.table("reading_passages").update({"group_id": None}).eq(
        "group_id", group_id
    ).execute()
    supabase.table("reading_passage_groups").delete().eq("id", group_id).execute()
    return {"message": "그룹이 삭제되었습니다."}


### =========================================================
### 2. 읽기 지문 조회 · 등록 · 수정 · 삭제
### =========================================================
@router.get("/passages")
def list_reading_passages(
    group_id: Optional[str] = Query(None),
    level: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    user: Optional[dict] = Depends(require_module_access("korean_reading")),
):
    query = (
        supabase.table("reading_passages")
        .select("*, reading_passage_groups(id, title, title_id, description, level)")
        .order("group_order", desc=False)
        .order("created_at", desc=True)
    )

    if group_id == "UNGROUPED":
        query = query.is_("group_id", "null")
    elif group_id:
        query = query.eq("group_id", group_id)

    if level:
        query = query.eq("level", level)
    if tag and tag.strip():
        query = query.contains("tags", [tag.strip()])
    if q and q.strip():
        query = query.ilike("title", f"%{q.strip()}%")

    res = query.execute()
    return res.data or []


@router.post("/passages")
def create_reading_passage(
    req: ReadingPassageCreate,
    staff: dict = Depends(require_teacher_or_admin),
):
    char_count, word_count = compute_passage_stats(req.content)
    tags = [t.strip() for t in req.tags if t.strip()]
    clean_group_id = (req.group_id or "").strip() or None

    payload = {
        "title": req.title.strip(),
        "content": req.content.strip(),
        "level": req.level.strip() or "초급",
        "tags": tags,
        "group_id": clean_group_id,
        "group_order": req.group_order or 1,
        "char_count": char_count,
        "word_count": word_count,
        "author_id": str(staff["id"]),
        "author_name": staff.get("nickname") or staff.get("email") or "선생님",
    }
    res = supabase.table("reading_passages").insert(payload).execute()
    if not res.data:
        raise HTTPException(status_code=500, detail="지문 등록에 실패했습니다.")
    return res.data[0]


@router.patch("/passages/{passage_id}")
def update_reading_passage(
    passage_id: str,
    req: ReadingPassageUpdate,
    staff: dict = Depends(require_teacher_or_admin),
):
    existing = (
        supabase.table("reading_passages").select("*").eq("id", passage_id).execute()
    )
    if not existing.data:
        raise HTTPException(status_code=404, detail="지문을 찾을 수 없습니다.")

    row = existing.data[0]
    if str(staff.get("grade") or "").upper() != "ADMIN" and str(
        row.get("author_id")
    ) != str(staff["id"]):
        raise HTTPException(status_code=403, detail="본인이 작성한 지문만 수정할 수 있습니다.")

    char_count, word_count = compute_passage_stats(req.content)
    tags = [t.strip() for t in req.tags if t.strip()]
    clean_group_id = (req.group_id or "").strip() or None

    payload = {
        "title": req.title.strip(),
        "content": req.content.strip(),
        "level": req.level.strip() or "초급",
        "tags": tags,
        "group_id": clean_group_id,
        "group_order": req.group_order or 1,
        "char_count": char_count,
        "word_count": word_count,
    }
    res = (
        supabase.table("reading_passages")
        .update(payload)
        .eq("id", passage_id)
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=500, detail="지문 수정에 실패했습니다.")
    return res.data[0]


@router.delete("/passages/{passage_id}")
def delete_reading_passage(
    passage_id: str,
    staff: dict = Depends(require_teacher_or_admin),
):
    existing = (
        supabase.table("reading_passages").select("*").eq("id", passage_id).execute()
    )
    if not existing.data:
        raise HTTPException(status_code=404, detail="지문을 찾을 수 없습니다.")

    row = existing.data[0]
    if str(staff.get("grade") or "").upper() != "ADMIN" and str(
        row.get("author_id")
    ) != str(staff["id"]):
        raise HTTPException(status_code=403, detail="본인이 작성한 지문만 삭제할 수 있습니다.")

    supabase.table("reading_passages").delete().eq("id", passage_id).execute()
    return {"message": "지문이 삭제되었습니다."}