from typing import Optional
from fastapi import APIRouter, Depends, Query
from app.core.database import supabase
from app.core.points import get_or_create_wallet
from app.base.auth.dependencies import get_current_user

router = APIRouter()


@router.get("/wallet")
def get_my_point_wallet(current_user: dict = Depends(get_current_user)):
    wallet = get_or_create_wallet(str(current_user["id"]))
    free_pt = int(wallet.get("free_point") or 0)
    cash_pt = int(wallet.get("cash_point") or 0)
    return {
        "user_id": str(current_user["id"]),
        "free_point": free_pt,
        "cash_point": cash_pt,
        "total_point": free_pt + cash_pt,
        "updated_at": wallet.get("updated_at"),
    }


@router.get("/ledger")
def get_my_point_ledger(
    point_filter: Optional[str] = Query(None, description="FREE | CASH | ALL"),
    limit: int = Query(50, ge=1, le=200),
    current_user: dict = Depends(get_current_user),
):
    query = (
        supabase.table("point_ledger")
        .select("*")
        .eq("user_id", str(current_user["id"]))
        .order("created_at", desc=True)
        .limit(limit)
    )
    rows = query.execute().data or []

    pf = (point_filter or "ALL").strip().upper()
    if pf == "FREE":
        rows = [r for r in rows if int(r.get("free_delta") or 0) != 0]
    elif pf == "CASH":
        rows = [r for r in rows if int(r.get("cash_delta") or 0) != 0]

    return rows