import os
import uuid
import math
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query

from app.core.database import supabase
from app.core.module_guard import require_module_access
from app.base.auth.dependencies import get_current_user
from app.modules.korean_exam.schemas import QuestionGroupCreate, ExamQuestionCreate

router = APIRouter()


def require_teacher_or_admin(current_user: dict = Depends(get_current_user)) -> dict:
    grade = str(current_user.get("grade") or "").strip().upper()
    if grade not in ("ADMIN", "TEACHER", "GURU"):
        raise HTTPException(
            status_code=403,
            detail="선생님(TEACHER) 또는 관리자(ADMIN) 등급만 접근할 수 있습니다.",
        )
    return current_user


### =========================================================
### 1. 시험 미디어 파일 업로드 (이미지 · 음성)
### =========================================================
@router.post("/upload-media")
async def upload_exam_media(
    file: UploadFile = File(...),
    staff: dict = Depends(require_teacher_or_admin),
):
    ext = os.path.splitext(file.filename or "")[1].lower()
    allowed_exts = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".mp3", ".wav", ".ogg", ".m4a"}
    if ext not in allowed_exts:
        raise HTTPException(status_code=400, detail=f"지원하지 않는 파일 형식입니다: {ext}")

    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="파일 크기는 15MB 이하여야 합니다.")

    file_path = f"exam_media/{uuid.uuid4().hex}{ext}"
    content_type = file.content_type or "application/octet-stream"

    try:
        supabase.storage.from_("exam-assets").upload(
            file_path,
            content,
            {"content-type": content_type},
        )
        public_url = supabase.storage.from_("exam-assets").get_public_url(file_path)
        return {"url": public_url, "filename": file.filename}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"미디어 업로드 실패: {str(e)}")


### =========================================================
### 2. 공통 지문 그룹 (exam_question_groups) CRUD
### =========================================================
@router.get("/groups")
def list_question_groups(
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    res = supabase.table("exam_question_groups").select("*").order("created_at", desc=True).execute()
    return res.data or []


@router.post("/groups")
def create_question_group(
    req: QuestionGroupCreate,
    staff: dict = Depends(require_teacher_or_admin),
):
    payload = req.model_dump()
    payload["tags"] = [t.strip() for t in req.tags if t.strip()]
    res = supabase.table("exam_question_groups").insert(payload).execute()
    if not res.data:
        raise HTTPException(status_code=500, detail="문제 그룹 저장에 실패했습니다.")
    return res.data[0]


@router.put("/groups/{group_id}")
def update_question_group(
    group_id: str,
    req: QuestionGroupCreate,
    staff: dict = Depends(require_teacher_or_admin),
):
    payload = req.model_dump()
    payload["tags"] = [t.strip() for t in req.tags if t.strip()]
    res = supabase.table("exam_question_groups").update(payload).eq("id", group_id).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="문제 그룹을 찾을 수 없습니다.")
    return res.data[0]


@router.delete("/groups/{group_id}")
def delete_question_group(group_id: str, staff: dict = Depends(require_teacher_or_admin)):
    supabase.table("exam_question_groups").delete().eq("id", group_id).execute()
    return {"message": "문제 그룹이 삭제되었습니다."}


### =========================================================
### 3. 문제은행 문항 (exam_questions) CRUD
### =========================================================
@router.get("/questions")
def list_bank_questions(
    level: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    question_type: Optional[str] = Query(None),
    group_id: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=1, le=200),
    staff: dict = Depends(require_teacher_or_admin),
):
    query = (
        supabase.table("exam_questions")
        .select("*, exam_question_groups(id, title, level, category)", count="exact")
        .order("created_at", desc=True)
    )
    if level:
        query = query.eq("level", level)
    if category:
        query = query.eq("category", category)
    if question_type:
        query = query.eq("question_type", question_type)
    if group_id:
        query = query.eq("group_id", group_id)
    if tag and tag.strip():
        query = query.contains("tags", [tag.strip()])
    if q and q.strip():
        kw = q.strip()
        query = query.or_(f"prompt_text.ilike.%{kw}%,passage_text.ilike.%{kw}%")

    offset = (page - 1) * page_size
    res = query.range(offset, offset + page_size - 1).execute()
    total = res.count or 0
    total_pages = max(1, math.ceil(total / page_size))

    return {
        "items": res.data or [],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


@router.post("/questions")
def create_bank_question(
    req: ExamQuestionCreate,
    staff: dict = Depends(require_teacher_or_admin),
):
    payload = req.model_dump()
    payload["choices"] = [c.model_dump() for c in req.choices]
    payload["tags"] = [t.strip() for t in req.tags if t.strip()]
    payload["correct_short_answers"] = [a.strip() for a in req.correct_short_answers if a.strip()]
    res = supabase.table("exam_questions").insert(payload).execute()
    if not res.data:
        raise HTTPException(status_code=500, detail="문항 저장에 실패했습니다.")
    return res.data[0]


@router.put("/questions/{question_id}")
def update_bank_question(
    question_id: str,
    req: ExamQuestionCreate,
    staff: dict = Depends(require_teacher_or_admin),
):
    payload = req.model_dump()
    payload["choices"] = [c.model_dump() for c in req.choices]
    payload["tags"] = [t.strip() for t in req.tags if t.strip()]
    payload["correct_short_answers"] = [a.strip() for a in req.correct_short_answers if a.strip()]
    res = supabase.table("exam_questions").update(payload).eq("id", question_id).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="문항을 찾을 수 없습니다.")
    return res.data[0]


@router.delete("/questions/{question_id}")
def delete_bank_question(question_id: str, staff: dict = Depends(require_teacher_or_admin)):
    supabase.table("exam_questions").delete().eq("id", question_id).execute()
    return {"message": "문항이 삭제되었습니다."}