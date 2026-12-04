import uuid
import os
import math
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query
from app.core.database import supabase
from app.core.module_guard import require_module_access
from app.base.auth.dependencies import get_current_user
from app.modules.korean_exam.schemas import (
    QuestionGroupCreate,
    ExamQuestionCreate,
    ExamPaperCreate,
    ExamGenerateRequest,
    ExamRetryRequest,
    ExamSubmitRequest,
    ClaimGuestAttemptRequest,
)
from app.modules.korean_exam.service import (
    generate_exam_paper,
    generate_exam_from_paper,
    generate_retry_exam_paper,
    grade_and_save_exam,
)

router = APIRouter()


def require_teacher_or_admin(current_user: dict = Depends(get_current_user)) -> dict:
    """
    관리자(ADMIN) 또는 선생님(TEACHER) 등급 회원만 문항 등록 및 시험지 제작 허용
    """
    if current_user.get("grade") not in ("ADMIN", "TEACHER"):
        raise HTTPException(
            status_code=403,
            detail="선생님(TEACHER) 또는 관리자(ADMIN) 등급만 접근할 수 있습니다.",
        )
    return current_user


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
        raise HTTPException(status_code=400, detail="파일 크기는 최대 15MB까지 업로드 가능합니다.")

    storage_path = f"exam_media/{uuid.uuid4().hex}{ext}"
    try:
        supabase.storage.from_("exam-media").upload(
            path=storage_path,
            file=content,
            file_options={"content-type": file.content_type or "application/octet-stream"},
        )
        public_url = supabase.storage.from_("exam-media").get_public_url(storage_path)
        return {"url": public_url}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"미디어 업로드 실패: {str(e)}")


### 1. 문제 그룹 CRUD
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
        raise HTTPException(status_code=500, detail="문제 그룹 생성에 실패했습니다.")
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
        raise HTTPException(status_code=404, detail="수정할 문제 그룹을 찾을 수 없습니다.")
    return res.data[0]


@router.delete("/groups/{group_id}")
def delete_question_group(
    group_id: str,
    staff: dict = Depends(require_teacher_or_admin),
):
    supabase.table("exam_question_groups").delete().eq("id", group_id).execute()
    return {"message": "문제 그룹이 삭제되었습니다."}


### 2. 문제은행 개별 문항 CRUD
@router.get("/questions")
def list_bank_questions(
    q: Optional[str] = Query(None),
    level: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    group_id: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=1, le=250),
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    query = (
        supabase.table("exam_questions")
        .select("*, exam_question_groups(id, title, level, category)", count="exact")
        .order("created_at", desc=True)
    )
    if q and q.strip():
        kw = q.strip()
        query = query.or_(f"prompt_text.ilike.%{kw}%,passage_text.ilike.%{kw}%")
    if level:
        query = query.eq("level", level)
    if category:
        query = query.eq("category", category)
    if group_id:
        query = query.eq("group_id", group_id)

    offset = (page - 1) * page_size
    res = query.range(offset, offset + page_size - 1).execute()

    items = res.data or []
    total = res.count if res.count is not None else len(items)
    total_pages = max(1, math.ceil(total / page_size))

    return {
        "items": items,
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
    payload["tags"] = [t.strip() for t in req.tags if t.strip()]
    if not payload.get("group_id"):
        payload["group_id"] = None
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
    payload["tags"] = [t.strip() for t in req.tags if t.strip()]
    if not payload.get("group_id"):
        payload["group_id"] = None
    res = supabase.table("exam_questions").update(payload).eq("id", question_id).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="수정할 문항을 찾을 수 없습니다.")
    return res.data[0]


@router.delete("/questions/{question_id}")
def delete_bank_question(
    question_id: str,
    staff: dict = Depends(require_teacher_or_admin),
):
    supabase.table("exam_questions").delete().eq("id", question_id).execute()
    return {"message": "문항이 삭제되었습니다."}


### 3. 선생님/관리자 제작 시험지(exam_papers) CRUD
@router.get("/papers")
def list_exam_papers(
    include_unpublished: bool = Query(False),
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    query = supabase.table("exam_papers").select("*").order("created_at", desc=True)
    is_staff = bool(user and user.get("grade") in ("ADMIN", "TEACHER"))
    if not (include_unpublished and is_staff):
        query = query.eq("is_published", True)
    res = query.execute()
    return res.data or []


@router.get("/papers/{paper_id}/info")
def get_exam_paper_public_info(paper_id: str):
    res = supabase.table("exam_papers").select("*").eq("id", paper_id).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="시험지를 찾을 수 없습니다.")
    paper = res.data[0]
    if not paper.get("is_published"):
        raise HTTPException(status_code=403, detail="비공개 상태인 시험지입니다.")
    return {
        "id": paper["id"],
        "title": paper["title"],
        "description": paper.get("description", ""),
        "level": paper.get("level", "혼합"),
        "category": paper.get("category", "종합"),
        "time_limit_seconds": paper.get("time_limit_seconds", 600),
        "total_points": paper.get("total_points", 0),
        "question_count": len(paper.get("items") or []),
        "creator_name": paper.get("creator_name", ""),
    }


@router.post("/papers")
def create_exam_paper(
    req: ExamPaperCreate,
    staff: dict = Depends(require_teacher_or_admin),
):
    if not req.items:
        raise HTTPException(status_code=400, detail="시험지에 최소 1문항 이상 포함되어야 합니다.")

    total_points = sum(item.points for item in req.items)
    payload = {
        "title": req.title.strip(),
        "description": (req.description or "").strip(),
        "level": req.level,
        "category": req.category,
        "time_limit_seconds": req.time_limit_seconds,
        "is_published": req.is_published,
        "total_points": total_points,
        "items": [item.model_dump() for item in req.items],
        "creator_id": str(staff["id"]),
        "creator_name": staff.get("nickname") or staff.get("email") or "선생님",
    }
    try:
        res = supabase.table("exam_papers").insert(payload).execute()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시험지 DB 저장 오류: {str(e)}")

    if not res.data:
        raise HTTPException(status_code=500, detail="시험지 저장에 실패했습니다.")
    return res.data[0]


@router.put("/papers/{paper_id}")
def update_exam_paper(
    paper_id: str,
    req: ExamPaperCreate,
    staff: dict = Depends(require_teacher_or_admin),
):
    if not req.items:
        raise HTTPException(status_code=400, detail="시험지에 최소 1문항 이상 포함되어야 합니다.")

    existing = supabase.table("exam_papers").select("id").eq("id", paper_id).execute()
    if not existing.data:
        raise HTTPException(status_code=404, detail="수정할 시험지를 찾을 수 없습니다.")

    total_points = sum(item.points for item in req.items)
    payload = {
        "title": req.title.strip(),
        "description": (req.description or "").strip(),
        "level": req.level,
        "category": req.category,
        "time_limit_seconds": req.time_limit_seconds,
        "is_published": req.is_published,
        "total_points": total_points,
        "items": [item.model_dump() for item in req.items],
    }
    try:
        res = supabase.table("exam_papers").update(payload).eq("id", paper_id).execute()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시험지 DB 수정 오류: {str(e)}")

    if not res.data:
        raise HTTPException(status_code=500, detail="시험지 수정에 실패했습니다.")
    return res.data[0]


@router.delete("/papers/{paper_id}")
def delete_exam_paper(
    paper_id: str,
    staff: dict = Depends(require_teacher_or_admin),
):
    supabase.table("exam_papers").delete().eq("id", paper_id).execute()
    return {"message": "시험지가 삭제되었습니다."}


@router.post("/papers/{paper_id}/start")
def start_published_exam_paper(
    paper_id: str,
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    return generate_exam_from_paper(paper_id)


### 4. 랜덤 시험지 추출 / 다시보기 시험지 추출 / 채점 및 회차 저장
@router.post("/generate")
def api_generate_exam(
    req: ExamGenerateRequest,
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    return generate_exam_paper(req)


@router.post("/retry")
def api_retry_exam(
    req: ExamRetryRequest,
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    return generate_retry_exam_paper(req, user)


@router.post("/submit")
def api_submit_exam(
    req: ExamSubmitRequest,
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    return grade_and_save_exam(req, user)


### 5. 내 시험 응시 이력 조회 및 삭제
@router.get("/my-attempts")
def get_my_exam_attempts(current_user: dict = Depends(get_current_user)):
    res = (
        supabase.table("exam_attempts")
        .select("*")
        .eq("user_id", str(current_user["id"]))
        .order("created_at", desc=True)
        .limit(100)
        .execute()
    )
    return res.data or []


@router.delete("/my-attempts/{attempt_id}")
def delete_my_exam_attempt(
    attempt_id: str,
    current_user: dict = Depends(get_current_user),
):
    supabase.table("exam_attempts").delete().eq("id", attempt_id).eq("user_id", str(current_user["id"])).execute()
    return {"message": "시험 응시 기록이 삭제되었습니다."}


@router.delete("/my-series/{series_id}")
def delete_my_exam_series(
    series_id: str,
    current_user: dict = Depends(get_current_user),
):
    supabase.table("exam_attempts").delete().eq("series_id", series_id).eq("user_id", str(current_user["id"])).execute()
    return {"message": "시험 시리즈 전체 기록이 삭제되었습니다."}


@router.post("/claim-guest-attempt")
def claim_guest_exam_attempt(
    req: ClaimGuestAttemptRequest,
    current_user: dict = Depends(get_current_user),
):
    series_id = str(uuid.uuid4())
    payload = {
        "user_id": str(current_user["id"]),
        "series_id": series_id,
        "round_no": 1,
        "exam_title": req.exam_title,
        "elapsed_seconds": req.elapsed_seconds,
        "time_limit_seconds": req.time_limit_seconds,
        "total_questions": req.total_questions,
        "correct_count": req.correct_count,
        "wrong_count": req.wrong_count,
        "earned_points": req.earned_points,
        "total_points": req.total_points,
        "score": req.score,
        "detail_results": req.detail_results,
    }
    res = supabase.table("exam_attempts").insert(payload).execute()
    if not res.data:
        raise HTTPException(status_code=500, detail="비회원 시험 결과 이관에 실패했습니다.")
    return {"message": "방금 응시한 시험 결과가 내 계정에 저장되었습니다!", "attempt": res.data[0]}