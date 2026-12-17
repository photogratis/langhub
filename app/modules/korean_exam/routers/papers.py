from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.database import supabase
from app.core.module_guard import require_module_access
from app.core.points import charge_module_usage
from app.modules.korean_exam.schemas import ExamPaperCreate
from app.modules.korean_exam.service import generate_exam_from_paper
from app.modules.korean_exam.routers.admin_bank import require_teacher_or_admin

router = APIRouter()


### =========================================================
### 1. 공식 시험지 목록 · 상세 · 등록 · 수정 · 삭제
### =========================================================
@router.get("/papers")
def list_exam_papers(
    include_unpublished: bool = Query(False),
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    query = supabase.table("exam_papers").select("*").order("created_at", desc=True)
    is_staff = bool(
        user and str(user.get("grade") or "").strip().upper() in ("ADMIN", "TEACHER", "GURU")
    )
    if not (include_unpublished and is_staff):
        query = query.eq("is_published", True)
    res = query.execute()
    return res.data or []


@router.get("/papers/{paper_id}/info")
def get_exam_paper_public_info(paper_id: str):
    res = supabase.table("exam_papers").select("*").eq("id", paper_id).execute()
    if not res.data or not res.data[0].get("is_published", False):
        raise HTTPException(status_code=404, detail="유효하지 않거나 비공개된 시험지입니다.")
    paper = res.data[0]
    paper["question_count"] = len(paper.get("items") or [])
    return paper


@router.post("/papers")
def create_exam_paper(
    req: ExamPaperCreate,
    staff: dict = Depends(require_teacher_or_admin),
):
    items_data = [it.model_dump() for it in req.items]
    total_pts = sum(int(it.get("points", 10)) for it in items_data)
    creator_name = (
        str(staff.get("nickname") or "").strip()
        or str(staff.get("email") or "").strip()
        or "선생님"
    )
    base_payload = {
        "title": req.title.strip(),
        "description": req.description.strip(),
        "level": req.level,
        "category": req.category,
        "time_limit_seconds": req.time_limit_seconds,
        "is_published": req.is_published,
        "items": items_data,
        "total_points": total_pts,
    }
    full_payload = {
        **base_payload,
        "creator_id": str(staff["id"]),
        "creator_name": creator_name,
    }

    try:
        res = supabase.table("exam_papers").insert(full_payload).execute()
    except Exception as e:
        err_str = str(e)
        if "PGRST204" in err_str or "creator_id" in err_str or "creator_name" in err_str:
            try:
                res = supabase.table("exam_papers").insert(base_payload).execute()
            except Exception as e2:
                raise HTTPException(status_code=500, detail=f"시험지 DB 저장 오류: {str(e2)}")
        else:
            raise HTTPException(status_code=500, detail=f"시험지 DB 저장 오류: {err_str}")

    if not res.data:
        raise HTTPException(status_code=500, detail="시험지 DB 저장에 실패했습니다.")
    return res.data[0]


@router.put("/papers/{paper_id}")
def update_exam_paper(
    paper_id: str,
    req: ExamPaperCreate,
    staff: dict = Depends(require_teacher_or_admin),
):
    items_data = [it.model_dump() for it in req.items]
    total_pts = sum(int(it.get("points", 10)) for it in items_data)
    payload = {
        "title": req.title.strip(),
        "description": req.description.strip(),
        "level": req.level,
        "category": req.category,
        "time_limit_seconds": req.time_limit_seconds,
        "is_published": req.is_published,
        "items": items_data,
        "total_points": total_pts,
    }
    try:
        res = supabase.table("exam_papers").update(payload).eq("id", paper_id).execute()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시험지 DB 수정 오류: {str(e)}")

    if not res.data:
        raise HTTPException(status_code=404, detail="시험지를 찾을 수 없습니다.")
    return res.data[0]


@router.delete("/papers/{paper_id}")
def delete_exam_paper(paper_id: str, staff: dict = Depends(require_teacher_or_admin)):
    supabase.table("exam_papers").delete().eq("id", paper_id).execute()
    return {"message": "시험지가 삭제되었습니다."}


### =========================================================
### 2. 공식 시험지 응시 시작 (포인트 차감 및 문항 로드)
### =========================================================
@router.post("/papers/{paper_id}/start")
def start_published_exam_paper(
    paper_id: str,
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    paper_data = generate_exam_from_paper(paper_id)
    wallet_info = charge_module_usage(
        user=user,
        module_id="korean_exam",
        description=f"한국어 시험 응시: {paper_data.get('exam_title', paper_id)}",
        action_key="PAPER_START",
        ref_id=paper_id,
    )
    if wallet_info:
        paper_data["point_transaction"] = wallet_info
    return paper_data