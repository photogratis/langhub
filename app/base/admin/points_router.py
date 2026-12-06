from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from app.core.database import supabase
from app.core.points import get_or_create_wallet, earn_points
from app.base.auth.dependencies import get_current_user

router = APIRouter()


def require_super_admin(current_user: dict = Depends(get_current_user)) -> dict:
    if str(current_user.get("grade") or "").strip().upper() != "ADMIN":
        raise HTTPException(status_code=403, detail="최고 관리자(ADMIN) 권한이 필요합니다.")
    return current_user


class AdminPointAdjustRequest(BaseModel):
    user_id: str
    action: str          # "CHARGE" (충전/지급) 또는 "DEDUCT" (차감)
    point_type: str      # "FREE" (free_point) 또는 "CASH" (cash_point)
    amount: int
    description: str


class ModulePointRuleUpsert(BaseModel):
    module_id: str = Field(..., min_length=1)
    action_key: str = Field("DEFAULT", min_length=1, max_length=60)
    action_label: str = Field("", max_length=100)
    target_grade: str = Field("ALL", min_length=1, max_length=30)
    cost_points: int = Field(0, ge=0)
    allow_free_points: bool = True
    reward_points: int = Field(0, ge=0)
    is_active: bool = True


# =========================================================
# 1. 회원별 지갑 조회 · 수동 충전/차감 · 전체 원장 조회
# =========================================================
@router.get("/wallets")
def list_all_user_wallets(admin: dict = Depends(require_super_admin)):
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


@router.post("/adjust")
def admin_adjust_user_points(
    req: AdminPointAdjustRequest,
    admin: dict = Depends(require_super_admin),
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

    wallet = get_or_create_wallet(req.user_id)
    cur_free = int(wallet.get("free_point") or 0)
    cur_cash = int(wallet.get("cash_point") or 0)

    if ptype == "FREE":
        if cur_free < req.amount:
            raise HTTPException(
                status_code=400,
                detail=f"보유 무료 포인트({cur_free:,}P)가 차감할 수량({req.amount:,}P)보다 적습니다.",
            )
        new_free = cur_free - req.amount
        new_cash = cur_cash
        free_delta = -req.amount
        cash_delta = 0
    else:
        if cur_cash < req.amount:
            raise HTTPException(
                status_code=400,
                detail=f"보유 캐시 포인트({cur_cash:,}P)가 차감할 수량({req.amount:,}P)보다 적습니다.",
            )
        new_free = cur_free
        new_cash = cur_cash - req.amount
        free_delta = 0
        cash_delta = -req.amount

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


@router.get("/ledger")
def list_all_point_ledger(
    user_id: Optional[str] = Query(None),
    admin: dict = Depends(require_super_admin),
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


# =========================================================
# 2. 도구 · 세부 기능(action_key) · 등급(grade)별 차등 포인트 규칙
# =========================================================
@router.get("/rules")
def list_module_point_rules(
    module_id: Optional[str] = Query(None),
    admin: dict = Depends(require_super_admin),
):
    query = (
        supabase.table("module_point_rules")
        .select("*")
        .order("module_id")
        .order("action_key")
        .order("target_grade")
    )
    if module_id:
        query = query.eq("module_id", module_id)
    return query.execute().data or []


@router.post("/rules")
def upsert_module_point_rule(
    req: ModulePointRuleUpsert,
    admin: dict = Depends(require_super_admin),
):
    mod_id = req.module_id.strip()
    act_key = req.action_key.strip().upper() or "DEFAULT"
    grade_code = req.target_grade.strip().upper() or "ALL"

    payload = {
        "module_id": mod_id,
        "action_key": act_key,
        "action_label": req.action_label.strip(),
        "target_grade": grade_code,
        "cost_points": int(req.cost_points or 0),
        "allow_free_points": bool(req.allow_free_points),
        "reward_points": int(req.reward_points or 0),
        "is_active": bool(req.is_active),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

    try:
        res = (
            supabase.table("module_point_rules")
            .upsert(payload, on_conflict="module_id,action_key,target_grade")
            .execute()
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"세부 포인트 규칙 저장 실패: {str(e)}")

    return {"message": "세부 기능·등급별 포인트 규칙이 저장되었습니다.", "rule": (res.data or [payload])[0]}


@router.delete("/rules/{rule_id}")
def delete_module_point_rule(rule_id: str, admin: dict = Depends(require_super_admin)):
    supabase.table("module_point_rules").delete().eq("id", rule_id).execute()
    return {"message": "세부 포인트 규칙이 삭제되었습니다."}