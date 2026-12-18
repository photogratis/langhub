from fastapi import APIRouter
from app.core.database import supabase
from app.core.module_loader import LOADED_MANIFESTS

router = APIRouter()


@router.get("/menu")
def get_public_modules_menu():
    try:
        res = supabase.table("system_modules").select("*").execute()
        db_policies = {row["module_id"]: row for row in (res.data or [])}
    except Exception:
        db_policies = {}

    menus = []
    for mod_id, meta in LOADED_MANIFESTS.items():
        default_enabled = meta.get("default_enabled", True)
        default_access = meta.get("default_access_type", "PUBLIC")
        policy = db_policies.get(
            mod_id,
            {"is_enabled": default_enabled, "access_type": default_access},
        )
        if not policy.get("is_enabled", default_enabled):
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

        group_name = (policy.get("group_name") or "").strip() or meta.get("default_group", "기타 학습 도구")
        group_name_id = (
            (policy.get("group_name_id") or "").strip()
            or meta.get("default_group_id", group_name)
        )
        sort_order = int(
            policy.get("sort_order")
            if policy.get("sort_order") is not None
            else meta.get("sort_order", 100)
        )

        menus.append({
            "module_id": mod_id,
            "name": display_name,
            "description": display_desc,
            "name_id": display_name_id,
            "description_id": display_desc_id,
            "group_name": group_name,
            "group_name_id": group_name_id,
            "sort_order": sort_order,
            "type": meta.get("type", "feature"),
            "access_type": policy.get("access_type", default_access),
            "cost_points": int(policy.get("cost_points") or 0),
            "allow_free_points": bool(policy.get("allow_free_points", True)),
            "reward_points": int(policy.get("reward_points") or 0),
            "ui": meta.get("ui"),
        })

    menus.sort(key=lambda m: (m["sort_order"], m["group_name"], m["name"]))
    return menus