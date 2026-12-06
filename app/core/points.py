from datetime import datetime, timezone
from typing import Optional
from fastapi import HTTPException
from app.core.database import supabase


def get_or_create_wallet(user_id: str) -> dict:
    uid = str(user_id)
    res = supabase.table("user_wallets").select("*").eq("user_id", uid).execute()
    if res.data:
        return res.data[0]

    new_wallet = {
        "user_id": uid,
        "free_point": 0,
        "cash_point": 0,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    ins = supabase.table("user_wallets").insert(new_wallet).execute()
    return ins.data[0] if ins.data else new_wallet


def earn_points(
    user_id: str,
    point_type: str,
    amount: int,
    description: str,
    ref_module: Optional[str] = None,
    ref_id: Optional[str] = None,
    tx_type: str = "EARN",
) -> dict:
    if amount <= 0:
        wallet = get_or_create_wallet(user_id)
        f_pt = int(wallet.get("free_point") or 0)
        c_pt = int(wallet.get("cash_point") or 0)
        return {"free_point": f_pt, "cash_point": c_pt, "total_point": f_pt + c_pt}

    ptype = point_type.strip().upper()
    if ptype not in ("FREE", "CASH"):
        raise ValueError("point_type은 FREE 또는 CASH 여야 합니다.")

    wallet = get_or_create_wallet(user_id)
    cur_free = int(wallet.get("free_point") or 0)
    cur_cash = int(wallet.get("cash_point") or 0)

    if ptype == "FREE":
        new_free = cur_free + amount
        new_cash = cur_cash
        free_delta = amount
        cash_delta = 0
    else:
        new_free = cur_free
        new_cash = cur_cash + amount
        free_delta = 0
        cash_delta = amount

    supabase.table("user_wallets").update({
        "free_point": new_free,
        "cash_point": new_cash,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }).eq("user_id", str(user_id)).execute()

    supabase.table("point_ledger").insert({
        "user_id": str(user_id),
        "tx_type": tx_type,
        "free_delta": free_delta,
        "cash_delta": cash_delta,
        "free_balance_after": new_free,
        "cash_balance_after": new_cash,
        "allow_free_used": ptype == "FREE",
        "ref_module": ref_module,
        "ref_id": ref_id,
        "description": description,
    }).execute()

    return {
        "free_point": new_free,
        "cash_point": new_cash,
        "total_point": new_free + new_cash,
    }


def spend_points(
    user_id: str,
    amount: int,
    description: str,
    allow_free: bool = True,
    ref_module: Optional[str] = None,
    ref_id: Optional[str] = None,
) -> dict:
    if amount <= 0:
        wallet = get_or_create_wallet(user_id)
        f_pt = int(wallet.get("free_point") or 0)
        c_pt = int(wallet.get("cash_point") or 0)
        return {"free_point": f_pt, "cash_point": c_pt, "total_point": f_pt + c_pt}

    wallet = get_or_create_wallet(user_id)
    cur_free = int(wallet.get("free_point") or 0)
    cur_cash = int(wallet.get("cash_point") or 0)

    if allow_free:
        total_avail = cur_free + cur_cash
        if total_avail < amount:
            raise HTTPException(
                status_code=402,
                detail=f"포인트가 부족합니다. (필요: {amount:,}P / 보유: {total_avail:,}P)",
            )
        use_free = min(cur_free, amount)
        use_cash = amount - use_free
    else:
        if cur_cash < amount:
            raise HTTPException(
                status_code=402,
                detail=f"캐시 포인트가 부족합니다. (필요: {amount:,}P / 보유 캐시: {cur_cash:,}P)",
            )
        use_free = 0
        use_cash = amount

    new_free = cur_free - use_free
    new_cash = cur_cash - use_cash

    supabase.table("user_wallets").update({
        "free_point": new_free,
        "cash_point": new_cash,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }).eq("user_id", str(user_id)).execute()

    supabase.table("point_ledger").insert({
        "user_id": str(user_id),
        "tx_type": "SPEND",
        "free_delta": -use_free,
        "cash_delta": -use_cash,
        "free_balance_after": new_free,
        "cash_balance_after": new_cash,
        "allow_free_used": use_free > 0,
        "ref_module": ref_module,
        "ref_id": ref_id,
        "description": description,
    }).execute()

    return {
        "free_point": new_free,
        "cash_point": new_cash,
        "total_point": new_free + new_cash,
        "spent_free": use_free,
        "spent_cash": use_cash,
    }


def get_module_point_policy(module_id: str) -> dict:
    res = (
        supabase.table("system_modules")
        .select("cost_points, allow_free_points, reward_points")
        .eq("module_id", module_id)
        .execute()
    )
    if not res.data:
        return {"cost_points": 0, "allow_free_points": True, "reward_points": 0}
    row = res.data[0]
    return {
        "cost_points": int(row.get("cost_points") or 0),
        "allow_free_points": bool(row.get("allow_free_points", True)),
        "reward_points": int(row.get("reward_points") or 0),
    }


def charge_module_usage(
    user: Optional[dict],
    module_id: str,
    description: str,
    ref_id: Optional[str] = None,
) -> Optional[dict]:
    policy = get_module_point_policy(module_id)
    cost = policy["cost_points"]
    if cost <= 0:
        return None
    if not user:
        raise HTTPException(
            status_code=401,
            detail=f"이 기능은 {cost:,}P가 필요합니다. 로그인 후 이용해 주세요.",
        )
    return spend_points(
        user_id=str(user["id"]),
        amount=cost,
        description=description,
        allow_free=policy["allow_free_points"],
        ref_module=module_id,
        ref_id=ref_id,
    )


def reward_module_completion(
    user: Optional[dict],
    module_id: str,
    description: str,
    ref_id: Optional[str] = None,
) -> Optional[dict]:
    if not user:
        return None
    policy = get_module_point_policy(module_id)
    reward = policy["reward_points"]
    if reward <= 0:
        return None
    return earn_points(
        user_id=str(user["id"]),
        point_type="FREE",
        amount=reward,
        description=description,
        ref_module=module_id,
        ref_id=ref_id,
        tx_type="EARN",
    )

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