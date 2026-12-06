from datetime import datetime, timezone
from typing import Optional
from fastapi import HTTPException
from app.core.database import supabase


def get_or_create_wallet(user_id: str) -> dict:
    uid = str(user_id)
    res = supabase.table("user_wallets").select("*").eq("user_id", uid).execute()
    if res.data:
        return res.data[0]

    ins = (
        supabase.table("user_wallets")
        .insert({"user_id": uid, "free_point": 0, "cash_point": 0})
        .execute()
    )
    return ins.data[0]


def earn_points(
    user_id: str,
    point_type: str,  # "FREE" 또는 "CASH"
    amount: int,
    description: str,
    ref_module: Optional[str] = None,
    ref_id: Optional[str] = None,
    tx_type: Optional[str] = None,
) -> dict:
    if amount <= 0:
        raise HTTPException(status_code=400, detail="적립 포인트는 1 이상이어야 합니다.")

    ptype = point_type.strip().upper()
    if ptype not in ("FREE", "CASH"):
        raise HTTPException(status_code=400, detail="포인트 구분은 FREE 또는 CASH 여야 합니다.")

    wallet = get_or_create_wallet(user_id)
    cur_free = int(wallet.get("free_point") or 0)
    cur_cash = int(wallet.get("cash_point") or 0)

    free_delta = amount if ptype == "FREE" else 0
    cash_delta = amount if ptype == "CASH" else 0
    new_free = cur_free + free_delta
    new_cash = cur_cash + cash_delta

    supabase.table("user_wallets").update(
        {
            "free_point": new_free,
            "cash_point": new_cash,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
    ).eq("user_id", str(user_id)).execute()

    ledger_row = {
        "user_id": str(user_id),
        "tx_type": tx_type or ("EARN_FREE" if ptype == "FREE" else "EARN_CASH"),
        "free_delta": free_delta,
        "cash_delta": cash_delta,
        "free_balance_after": new_free,
        "cash_balance_after": new_cash,
        "allow_free_used": True,
        "ref_module": ref_module,
        "ref_id": str(ref_id) if ref_id else None,
        "description": description.strip(),
    }
    ins = supabase.table("point_ledger").insert(ledger_row).execute()
    return {
        "free_point": new_free,
        "cash_point": new_cash,
        "total_point": new_free + new_cash,
        "ledger": ins.data[0] if ins.data else ledger_row,
    }


def spend_points(
    user_id: str,
    cost: int,
    description: str,
    allow_free_point: bool = True,
    ref_module: Optional[str] = None,
    ref_id: Optional[str] = None,
) -> dict:
    """
    - allow_free_point=True: free_point를 최우선으로 차감하고, 부족분만 cash_point에서 차감
    - allow_free_point=False: free_point 사용 불가, 오직 cash_point에서만 차감
    """
    if cost <= 0:
        wallet = get_or_create_wallet(user_id)
        f = int(wallet.get("free_point") or 0)
        c = int(wallet.get("cash_point") or 0)
        return {"free_point": f, "cash_point": c, "used_free": 0, "used_cash": 0}

    wallet = get_or_create_wallet(user_id)
    cur_free = int(wallet.get("free_point") or 0)
    cur_cash = int(wallet.get("cash_point") or 0)

    if allow_free_point:
        if cur_free + cur_cash < cost:
            raise HTTPException(
                status_code=400,
                detail=f"포인트가 부족합니다. (필요: {cost:,}P / 보유: {cur_free + cur_cash:,}P)",
            )
        used_free = min(cur_free, cost)
        used_cash = cost - used_free
    else:
        if cur_cash < cost:
            raise HTTPException(
                status_code=400,
                detail=f"캐시 포인트(cash_point)가 부족합니다. 이 서비스는 무료 포인트를 사용할 수 없습니다. (필요: {cost:,}CP / 보유: {cur_cash:,}CP)",
            )
        used_free = 0
        used_cash = cost

    new_free = cur_free - used_free
    new_cash = cur_cash - used_cash

    supabase.table("user_wallets").update(
        {
            "free_point": new_free,
            "cash_point": new_cash,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
    ).eq("user_id", str(user_id)).execute()

    ledger_row = {
        "user_id": str(user_id),
        "tx_type": "SPEND",
        "free_delta": -used_free,
        "cash_delta": -used_cash,
        "free_balance_after": new_free,
        "cash_balance_after": new_cash,
        "allow_free_used": allow_free_point,
        "ref_module": ref_module,
        "ref_id": str(ref_id) if ref_id else None,
        "description": description.strip(),
    }
    ins = supabase.table("point_ledger").insert(ledger_row).execute()

    return {
        "free_point": new_free,
        "cash_point": new_cash,
        "used_free": used_free,
        "used_cash": used_cash,
        "ledger": ins.data[0] if ins.data else ledger_row,
    }

'''
    # free_point 사용할 때

        spend_points(
            user_id=user["id"],
            cost=100,
            description="실전 문법 시험 응시",
            allow_free_point=True,
            ref_module="ko_grammar_dict",
        )

    # cash_point 사용할 때

        spend_points(
            user_id=user["id"],
            cost=5000,
            description="프리미엄 전용 패스 구매",
            allow_free_point=False,
            ref_module="premium_pass",
        )
'''