from typing import Optional
from fastapi import APIRouter, Depends
from app.core.database import supabase
from app.core.module_loader import LOADED_MANIFESTS
from app.base.auth.dependencies import get_optional_user

router = APIRouter()


def _check_user_access(
    user: Optional[dict],
    access_type: str,
    allowed_grades: list,
) -> bool:
    if access_type == "PUBLIC":
        return True
    if not user:
        return False
    if access_type == "MEMBER":
        return True
    if access_type == "GRADE":
        user_grade = str(user.get("grade") or "").strip().upper()
        if user_grade == "ADMIN" or user_grade in allowed_grades:
            return True
        return False
    return True


@router.get("/menu")
def get_public_modules_menu(
    current_user: Optional[dict] = Depends(get_optional_user),
):
    try:
        res = supabase.table("system_modules").select("*").execute()
        db_policies = {row["module_id"]: row for row in (res.data or [])}
    except Exception:
        db_policies = {}

    menus = []
    for mod_id, meta in LOADED_MANIFESTS.items():
        default_enabled = meta.get("default_enabled", True)
        default_access = meta.get("default_access_type", "PUBLIC")
        default_grades = [
            g.strip().upper() for g in (meta.get("default_allowed_grades") or []) if g.strip()
        ]

        policy = db_policies.get(mod_id, {})
        is_enabled = policy.get("is_enabled", default_enabled)
        if not is_enabled:
            continue

        access_type = policy.get("access_type", default_access)
        allowed_grades = [
            g.strip().upper()
            for g in (policy.get("allowed_grades") if "allowed_grades" in policy else default_grades)
            if g.strip()
        ]
        visibility_mode = (policy.get("visibility_mode") or "HIDE").strip().upper()

        can_access = _check_user_access(current_user, access_type, allowed_grades)

        # 권한이 없고 표시 방식이 HIDE(숨김)인 경우 메뉴 목록에서 제외
        if not can_access and visibility_mode != "LOCKED":
            continue

        display_name = (policy.get("custom_name") or "").strip() or meta.get("name", mod_id)
        display_desc = (policy.get("custom_description") or "").strip() or meta.get("description", "")
        display_name_id = (
            (policy.get("custom_name_id") or "").strip()
            or (meta.get("name_id") or "").strip()
            or display_name
        )
        display_desc_id = (
            (policy.get("custom_description_id") or "").strip()
            or (meta.get("description_id") or "").strip()
            or display_desc
        )

        menus.append({
            "module_id": mod_id,
            "name": display_name,
            "description": display_desc,
            "name_id": display_name_id,
            "description_id": display_desc_id,
            "type": meta.get("type", "feature"),
            "access_type": access_type,
            "allowed_grades": allowed_grades,
            "visibility_mode": visibility_mode,
            "can_access": can_access,
            "ui": meta.get("ui"),
        })

    return menus