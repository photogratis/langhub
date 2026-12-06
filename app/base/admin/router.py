import os
import json
from typing import List, Optional
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, status, Query
from app.core.database import supabase
from app.base.auth.router import get_current_user
from app.base.auth.schemas import UserResponse
from app.base.admin.schemas import GradeCreateRequest, AdminUserUpdateRequest, ModulePolicyUpdateRequest
from app.core.module_loader import LOADED_MANIFESTS
from app.core.points import get_or_create_wallet, earn_points, spend_points

router = APIRouter()

def require_admin(current_user: dict = Depends(get_current_user)) -> dict:
    if current_user.get("grade") != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="관리자(ADMIN) 권한이 필요합니다.",
        )
    return current_user

# --- [등급 관리 API] ---
@router.get("/grades")
def list_grades(admin: dict = Depends(require_admin)):
    res = supabase.table("user_grades").select("*").order("level", desc=False).execute()
    return res.data

@router.post("/grades", status_code=status.HTTP_201_CREATED)
def create_grade(req: GradeCreateRequest, admin: dict = Depends(require_admin)):
    code = req.code.strip().upper()
    if not code or not req.name.strip():
        raise HTTPException(status_code=400, detail="등급 코드와 이름을 모두 입력해 주세요.")

    existing = supabase.table("user_grades").select("code").eq("code", code).execute()
    if existing.data:
        raise HTTPException(status_code=400, detail=f"이미 존재하는 등급 코드입니다: {code}")

    res = supabase.table("user_grades").insert({
        "code": code,
        "name": req.name.strip(),
        "description": req.description.strip(),
        "level": req.level,
    }).execute()
    return res.data[0]

@router.delete("/grades/{code}")
def delete_grade(code: str, admin: dict = Depends(require_admin)):
    code = code.upper()
    if code in ("FREE", "ADMIN"):
        raise HTTPException(status_code=400, detail="기본 필수 등급(FREE, ADMIN)은 삭제할 수 없습니다.")

    users_with_grade = supabase.table("users").select("id").eq("grade", code).execute()
    if users_with_grade.data:
        raise HTTPException(status_code=400, detail="이 등급을 보유한 회원이 있어 삭제할 수 없습니다.")

    supabase.table("user_grades").delete().eq("code", code).execute()
    return {"message": f"{code} 등급이 삭제되었습니다."}

# --- [회원 관리 API] ---
@router.get("/users", response_model=List[UserResponse])
def list_all_users(admin: dict = Depends(require_admin)):
    res = supabase.table("users").select("*").order("created_at", desc=True).execute()
    return res.data

@router.patch("/users/{target_user_id}", response_model=UserResponse)
def update_user_by_admin(
    target_user_id: str,
    req: AdminUserUpdateRequest,
    admin: dict = Depends(require_admin),
):
    grade_code = req.grade.strip().upper()
    valid_grade = supabase.table("user_grades").select("code").eq("code", grade_code).execute()
    if not valid_grade.data:
        raise HTTPException(status_code=400, detail=f"존재하지 않는 등급입니다: {grade_code}")

    res = (
        supabase.table("users")
        .update({"grade": grade_code, "is_active": req.is_active})
        .eq("id", target_user_id)
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=404, detail="대상 회원을 찾을 수 없습니다.")
    return res.data[0]

# --- [모듈 관리 API] ---
class ModulePolicyUpdateRequest(BaseModel):
    is_enabled: bool
    access_type: str
    allowed_grades: List[str] = []
    visibility_mode: str = "HIDE"
    custom_name: Optional[str] = None
    custom_description: Optional[str] = None
    custom_name_id: Optional[str] = None
    custom_description_id: Optional[str] = None


@router.get("/modules")
def list_all_modules_for_admin(admin: dict = Depends(require_admin)):
    res = supabase.table("system_modules").select("*").execute()
    db_map = {row["module_id"]: row for row in (res.data or [])}

    result = []
    for mod_id, meta in LOADED_MANIFESTS.items():
        row = db_map.get(mod_id, {})
        default_name = meta.get("name", mod_id)
        default_desc = meta.get("description", "")
        default_name_id = meta.get("name_id", "")
        default_desc_id = meta.get("description_id", "")

        result.append({
            "module_id": mod_id,
            "default_name": default_name,
            "default_description": default_desc,
            "default_name_id": default_name_id,
            "default_description_id": default_desc_id,
            "name": (row.get("custom_name") or "").strip() or default_name,
            "description": (row.get("custom_description") or "").strip() or default_desc,
            "name_id": (row.get("custom_name_id") or "").strip() or default_name_id,
            "description_id": (row.get("custom_description_id") or "").strip() or default_desc_id,
            "is_enabled": row.get("is_enabled", True),
            "access_type": row.get("access_type", meta.get("default_access_type", "PUBLIC")),
            "allowed_grades": row.get("allowed_grades") or meta.get("default_allowed_grades") or [],
            "visibility_mode": row.get("visibility_mode") or "HIDE",
        })
    return result

@router.patch("/modules/{module_id}")
def update_module_policy(
    module_id: str,
    req: ModulePolicyUpdateRequest,
    admin: dict = Depends(require_admin),
):
    cleaned_grades = [g.strip().upper() for g in req.allowed_grades if g.strip()]
    vis_mode = req.visibility_mode.strip().upper() if req.visibility_mode else "HIDE"
    if vis_mode not in ("HIDE", "LOCKED"):
        vis_mode = "HIDE"

    payload = {
        "module_id": module_id,
        "is_enabled": req.is_enabled,
        "access_type": req.access_type,
        "allowed_grades": cleaned_grades,
        "visibility_mode": vis_mode,
        "custom_name": req.custom_name.strip() if req.custom_name else None,
        "custom_description": req.custom_description.strip() if req.custom_description else None,
        "custom_name_id": req.custom_name_id.strip() if req.custom_name_id else None,
        "custom_description_id": req.custom_description_id.strip() if req.custom_description_id else None,
    }
    try:
        supabase.table("system_modules").upsert(payload, on_conflict="module_id").execute()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"도구 설정 저장 실패: {str(e)}")

    return {"message": "모듈 설정이 저장되었습니다."}

class ForbiddenNicknameCreateRequest(BaseModel):
    word: str = Field(..., min_length=1, max_length=50)
    reason: str = Field("", max_length=200)


@router.delete("/forbidden-nicknames/{word_id}")
def delete_forbidden_nickname(word_id: str, admin: dict = Depends(require_admin)):
    supabase.table("forbidden_nicknames").delete().eq("id", word_id).execute()
    return {"message": "금지어가 삭제되었습니다."}

@router.get("/forbidden-nicknames")
def list_forbidden_nicknames(admin: dict = Depends(require_admin)):
    try:
        res = supabase.table("forbidden_nicknames").select("*").order("created_at", desc=True).execute()
        return res.data or []
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"금지어 목록 조회 오류: {str(e)}")


@router.post("/forbidden-nicknames")
def add_forbidden_nickname(
    req: ForbiddenNicknameCreateRequest,
    admin: dict = Depends(require_admin),
):
    clean_word = req.word.strip().lower()
    if not clean_word:
        raise HTTPException(status_code=400, detail="금지어를 입력해 주세요.")

    # 1. 실제 중복 여부를 먼저 조회로 확인
    existing = supabase.table("forbidden_nicknames").select("id").eq("word", clean_word).execute()
    if existing.data:
        raise HTTPException(status_code=400, detail=f"'{clean_word}' 단어는 이미 등록된 금지어입니다.")

    # 2. 등록 실행 (DB/테이블 에러 발생 시 실제 원인을 그대로 반환)
    try:
        res = supabase.table("forbidden_nicknames").insert({
            "word": clean_word,
            "reason": req.reason.strip(),
        }).execute()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DB 저장 실패: {str(e)}")

    if not res.data:
        raise HTTPException(status_code=500, detail="금지어 등록에 실패했습니다.")

    return res.data[0]

class AdminPointAdjustRequest(BaseModel):
    user_id: str
    action: str          # "CHARGE" (충전/지급) 또는 "DEDUCT" (차감)
    point_type: str      # "FREE" (free_point) 또는 "CASH" (cash_point)
    amount: int
    description: str


@router.get("/points/wallets")
def list_all_user_wallets(admin: dict = Depends(require_admin)):
    users = (
        supabase.table("users")
        .select("id, email, nickname, grade, is_active")
        .order("created_at", desc=True)
        .execute()
        .data
        or []
    )
    wallets = supabase.table("user_wallets").select("*").execute().data or []
    wallet_map = {str(w["user_id"]): w for w in wallets}

    result = []
    for u in users:
        uid = str(u["id"])
        w = wallet_map.get(uid, {})
        free_pt = int(w.get("free_point") or 0)
        cash_pt = int(w.get("cash_point") or 0)
        result.append({
            "user_id": uid,
            "email": u.get("email", ""),
            "nickname": u.get("nickname", ""),
            "grade": u.get("grade", ""),
            "is_active": u.get("is_active", True),
            "free_point": free_pt,
            "cash_point": cash_pt,
            "total_point": free_pt + cash_pt,
            "updated_at": w.get("updated_at"),
        })
    return result


@router.post("/points/adjust")
def admin_adjust_user_points(
    req: AdminPointAdjustRequest,
    admin: dict = Depends(require_admin),
):
    action = req.action.strip().upper()
    ptype = req.point_type.strip().upper()
    desc = req.description.strip()

    if action not in ("CHARGE", "DEDUCT"):
        raise HTTPException(status_code=400, detail="작업 구분은 CHARGE 또는 DEDUCT 여야 합니다.")
    if ptype not in ("FREE", "CASH"):
        raise HTTPException(status_code=400, detail="포인트 종류는 FREE 또는 CASH 여야 합니다.")
    if req.amount <= 0:
        raise HTTPException(status_code=400, detail="포인트 수량은 1 이상이어야 합니다.")
    if not desc:
        raise HTTPException(status_code=400, detail="지급 또는 차감 사유를 반드시 입력해 주세요.")

    target_res = supabase.table("users").select("id, nickname").eq("id", req.user_id).execute()
    if not target_res.data:
        raise HTTPException(status_code=404, detail="대상 회원을 찾을 수 없습니다.")

    admin_tag = f"[관리자:{admin.get('nickname', 'ADMIN')}] {desc}"

    if action == "CHARGE":
        res = earn_points(
            user_id=req.user_id,
            point_type=ptype,
            amount=req.amount,
            description=admin_tag,
            ref_module="admin",
            ref_id=str(admin["id"]),
            tx_type="ADMIN_ADJUST",
        )
        return {"message": f"{req.amount:,}P 충전이 완료되었습니다.", **res}

    # DEDUCT (관리자 직접 차감: 지정한 포인트 종류에서 정확히 차감)
    wallet = get_or_create_wallet(req.user_id)
    cur_free = int(wallet.get("free_point") or 0)
    cur_cash = int(wallet.get("cash_point") or 0)

    if ptype == "FREE":
        if cur_free < req.amount:
            raise HTTPException(
                status_code=400,
                detail=f"보유 free_point({cur_free:,}P)가 차감할 수량({req.amount:,}P)보다 적습니다.",
            )
        new_free = cur_free - req.amount
        new_cash = cur_cash
        free_delta = -req.amount
        cash_delta = 0
    else:
        if cur_cash < req.amount:
            raise HTTPException(
                status_code=400,
                detail=f"보유 cash_point({cur_cash:,}P)가 차감할 수량({req.amount:,}P)보다 적습니다.",
            )
        new_free = cur_free
        new_cash = cur_cash - req.amount
        free_delta = 0
        cash_delta = -req.amount

    from datetime import datetime, timezone
    supabase.table("user_wallets").update({
        "free_point": new_free,
        "cash_point": new_cash,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }).eq("user_id", str(req.user_id)).execute()

    ledger_row = {
        "user_id": str(req.user_id),
        "tx_type": "ADMIN_ADJUST",
        "free_delta": free_delta,
        "cash_delta": cash_delta,
        "free_balance_after": new_free,
        "cash_balance_after": new_cash,
        "allow_free_used": ptype == "FREE",
        "ref_module": "admin",
        "ref_id": str(admin["id"]),
        "description": admin_tag,
    }
    supabase.table("point_ledger").insert(ledger_row).execute()

    return {
        "message": f"{req.amount:,}P 차감이 완료되었습니다.",
        "free_point": new_free,
        "cash_point": new_cash,
        "total_point": new_free + new_cash,
    }


@router.get("/points/ledger")
def list_all_point_ledger(
    user_id: Optional[str] = Query(None),
    admin: dict = Depends(require_admin),
):
    query = (
        supabase.table("point_ledger")
        .select("*, users(email, nickname)")
        .order("created_at", desc=True)
        .limit(200)
    )
    if user_id:
        query = query.eq("user_id", user_id)
    res = query.execute()
    return res.data or []
