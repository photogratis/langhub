from typing import Optional
from fastapi import APIRouter, Depends, HTTPException

from app.core.database import supabase
from app.core.module_guard import require_module_access
from app.core.points import (
    charge_module_usage,
    resolve_module_point_policy,
    get_or_create_wallet,
)
from app.base.auth.dependencies import get_current_user
from app.modules.korean_exam.schemas import (
    ExamGenerateRequest,
    ExamRetryRequest,
    ExamSubmitRequest,
    ClaimGuestAttemptRequest,
)
from app.modules.korean_exam.service import (
    generate_exam_paper,
    generate_retry_exam_paper,
    grade_and_save_exam,
)

router = APIRouter()


### =========================================================
### 1. 포인트 정책 조회
### =========================================================
@router.get("/point-policies")
def get_exam_point_policies_for_user(
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    actions = ["PAPER_START", "RANDOM_START", "RETRY_EXAM", "EXAM_PASS"]
    policies = {
        act: resolve_module_point_policy("korean_exam", action_key=act, user=user)
        for act in actions
    }
    wallet = None
    if user:
        w = get_or_create_wallet(str(user["id"]))
        f_pt = int(w.get("free_point") or 0)
        c_pt = int(w.get("cash_point") or 0)
        wallet = {"free_point": f_pt, "cash_point": c_pt, "total_point": f_pt + c_pt}

    return {
        "user_grade": (user or {}).get("grade", "GUEST"),
        "wallet": wallet,
        "policies": policies,
    }


### =========================================================
### 2. 랜덤 모의고사 · 오답 재시험 · 채점 및 회차 저장
### =========================================================
@router.post("/generate")
def api_generate_exam(
    req: ExamGenerateRequest,
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    paper_data = generate_exam_paper(req)
    wallet_info = charge_module_usage(
        user=user,
        module_id="korean_exam",
        description=f"랜덤 모의고사 응시: {req.exam_title}",
        action_key="RANDOM_START",
    )
    if wallet_info:
        paper_data["point_transaction"] = wallet_info
    return paper_data


@router.post("/retry")
def api_retry_exam(
    req: ExamRetryRequest,
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    paper_data = generate_retry_exam_paper(req, user)
    wallet_info = charge_module_usage(
        user=user,
        module_id="korean_exam",
        description=f"재시험 응시 ({req.retry_mode}): {paper_data.get('exam_title', '')}",
        action_key="RETRY_EXAM",
        ref_id=req.attempt_id,
    )
    if wallet_info:
        paper_data["point_transaction"] = wallet_info
    return paper_data


@router.post("/submit")
def api_submit_exam(
    req: ExamSubmitRequest,
    user: Optional[dict] = Depends(require_module_access("korean_exam")),
):
    return grade_and_save_exam(req, user)


### =========================================================
### 3. 내 시험 응시 이력 조회 · 삭제 · 비회원 결과 귀속
### =========================================================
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
def delete_my_exam_attempt(attempt_id: str, current_user: dict = Depends(get_current_user)):
    supabase.table("exam_attempts").delete().eq("id", attempt_id).eq("user_id", str(current_user["id"])).execute()
    return {"message": "시험 회차 기록이 삭제되었습니다."}


@router.delete("/my-series/{series_id}")
def delete_my_exam_series(series_id: str, current_user: dict = Depends(get_current_user)):
    supabase.table("exam_attempts").delete().eq("series_id", series_id).eq("user_id", str(current_user["id"])).execute()
    return {"message": "시험 시리즈 전체 기록이 삭제되었습니다."}


@router.post("/claim-guest-attempt")
def claim_guest_exam_attempt(
    req: ClaimGuestAttemptRequest,
    current_user: dict = Depends(get_current_user),
):
    payload = {
        "user_id": str(current_user["id"]),
        "exam_title": req.exam_title,
        "series_id": None,
        "round_no": 1,
        "attempt_mode": "NEW",
        "time_limit_seconds": req.time_limit_seconds,
        "total_questions": req.total_questions,
        "correct_count": req.correct_count,
        "wrong_count": req.wrong_count,
        "earned_points": req.earned_points,
        "total_points": req.total_points,
        "score": req.score,
        "elapsed_seconds": req.elapsed_seconds,
        "detail_results": req.detail_results,
    }
    ins_res = supabase.table("exam_attempts").insert(payload).execute()
    if not ins_res.data:
        raise HTTPException(status_code=500, detail="시험 기록 이관 저장에 실패했습니다.")
    return {"message": "비회원 시험 결과가 내 계정에 저장되었습니다.", "attempt": ins_res.data[0]}