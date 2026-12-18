from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.core.database import supabase
from app.core.module_loader import LOADED_MANIFESTS
from app.base.auth.dependencies import get_current_user
from app.base.admin.points_router import router as points_router

router = APIRouter()


def require_admin(current_user: dict = Depends(get_current_user)) -> dict:
    if str(current_user.get("grade") or "").strip().upper() != "ADMIN":
        raise HTTPException(status_code=403, detail="관리자(ADMIN) 권한이 필요합니다.")
    return current_user


class ModulePolicyUpdate(BaseModel):
    custom_name: Optional[str] = None
    custom_name_id: Optional[str] = None
    custom_description: Optional[str] = None
    custom_description_id: Optional[str] = None
    group_name: Optional[str] = None
    group_name_id: Optional[str] = None
    sort_order: int = 100
    is_enabled: bool = True
    access_type: str = "PUBLIC"
    allowed_grades: List[str] = Field(default_factory=list)
    cost_points: int = Field(0, ge=0)
    allow_free_points: bool = True
    reward_points: int = Field(0, ge=0)


class UserAdminUpdate(BaseModel):
    grade: str
    is_active: bool = True


class GradeCreateRequest(BaseModel):
    code: str = Field(..., min_length=1, max_length=30)
    name: str = Field(..., min_length=1, max_length=50)
    level: int = Field(10, ge=1)
    description: str = ""


class ForbiddenNicknameCreate(BaseModel):
    word: str = Field(..., min_length=1, max_length=50)


### =========================================================
### 1. 도구(모듈) 정책 관리
### =========================================================
@router.get("/modules")
def list_admin_modules(admin: dict = Depends(require_admin)):
    db_rows = supabase.table("system_modules").select("*").execute().data or []
    db_map = {r["module_id"]: r for r in db_rows}

    result = []
    for mid, meta in LOADED_MANIFESTS.items():
        row = db_map.get(mid, {})
        default_name = meta.get("name", mid)
        default_desc = meta.get("description", "")
        default_name_id = meta.get("name_id", "")
        default_desc_id = meta.get("description_id", "")
        default_group = meta.get("default_group", "기타 학습 도구")
        default_group_id = meta.get("default_group_id", default_group)
        default_order = int(meta.get("sort_order", 100))

        result.append({
            "module_id": mid,
            "default_name": default_name,
            "default_description": default_desc,
            "default_name_id": default_name_id,
            "default_description_id": default_desc_id,
            "default_group": default_group,
            "default_group_id": default_group_id,
            "name": (row.get("custom_name") or "").strip() or default_name,
            "description": (row.get("custom_description") or "").strip() or default_desc,
            "name_id": (row.get("custom_name_id") or "").strip() or default_name_id,
            "description_id": (row.get("custom_description_id") or "").strip() or default_desc_id,
            "group_name": (row.get("group_name") or "").strip() or default_group,
            "group_name_id": (row.get("group_name_id") or "").strip() or default_group_id,
            "sort_order": int(row["sort_order"]) if row.get("sort_order") is not None else default_order,
            "is_enabled": row.get("is_enabled", True),
            "access_type": row.get("access_type") or "PUBLIC",
            "allowed_grades": row.get("allowed_grades") or [],
            "cost_points": int(row.get("cost_points") or 0),
            "allow_free_points": bool(row.get("allow_free_points", True)),
            "reward_points": int(row.get("reward_points") or 0),
            "point_actions": meta.get("point_actions") or [],
        })

    result.sort(key=lambda m: (m["sort_order"], m["group_name"], m["name"]))
    return result


@router.patch("/modules/{module_id}")
def update_admin_module(
    module_id: str,
    req: ModulePolicyUpdate,
    admin: dict = Depends(require_admin),
):
    payload = {
        "module_id": module_id,
        "custom_name": (req.custom_name or "").strip() or None,
        "custom_name_id": (req.custom_name_id or "").strip() or None,
        "custom_description": (req.custom_description or "").strip() or None,
        "custom_description_id": (req.custom_description_id or "").strip() or None,
        "group_name": (req.group_name or "").strip() or "기타 학습 도구",
        "group_name_id": (
            (req.group_name_id or "").strip()
            or (req.group_name or "").strip()
            or "Alat Belajar Lainnya"
        ),
        "sort_order": int(req.sort_order if req.sort_order is not None else 100),
        "is_enabled": req.is_enabled,
        "access_type": req.access_type.strip().upper(),
        "allowed_grades": [g.strip().upper() for g in req.allowed_grades if g.strip()],
        "cost_points": int(req.cost_points or 0),
        "allow_free_points": bool(req.allow_free_points),
        "reward_points": int(req.reward_points or 0),
    }

    try:
        supabase.table("system_modules").upsert(payload, on_conflict="module_id").execute()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"도구 설정 저장 실패: {str(e)}")

    return {"message": "도구 정책이 저장되었습니다."}


### =========================================================
### 2. 회원 관리
### =========================================================
@router.get("/users")
def list_admin_users(admin: dict = Depends(require_admin)):
    res = (
        supabase.table("users")
        .select("id, email, nickname, grade, is_active, created_at")
        .order("created_at", desc=True)
        .execute()
    )
    return res.data or []


@router.patch("/users/{user_id}")
def update_admin_user(
    user_id: str,
    req: UserAdminUpdate,
    admin: dict = Depends(require_admin),
):
    supabase.table("users").update({
        "grade": req.grade.strip().upper(),
        "is_active": req.is_active,
    }).eq("id", user_id).execute()
    return {"message": "회원 정보가 수정되었습니다."}


### =========================================================
### 3. 등급 관리
### =========================================================
@router.get("/grades")
def list_admin_grades(admin: dict = Depends(require_admin)):
    res = supabase.table("user_grades").select("*").order("level", desc=False).execute()
    return res.data or []


@router.post("/grades")
def create_admin_grade(
    req: GradeCreateRequest,
    admin: dict = Depends(require_admin),
):
    code = req.code.strip().upper()
    dup = supabase.table("user_grades").select("code").eq("code", code).execute()
    if dup.data:
        raise HTTPException(status_code=400, detail="이미 존재하는 등급 코드입니다.")

    supabase.table("user_grades").insert({
        "code": code,
        "name": req.name.strip(),
        "level": req.level,
        "description": req.description.strip(),
    }).execute()
    return {"message": "새 등급이 추가되었습니다."}


@router.delete("/grades/{code}")
def delete_admin_grade(code: str, admin: dict = Depends(require_admin)):
    clean = code.strip().upper()
    if clean in ("GUEST", "MEMBER", "ADMIN"):
        raise HTTPException(status_code=400, detail="기본 시스템 등급은 삭제할 수 없습니다.")

    supabase.table("user_grades").delete().eq("code", clean).execute()
    return {"message": "등급이 삭제되었습니다."}


### =========================================================
### 4. 금지 닉네임 관리
### =========================================================
@router.get("/forbidden-nicknames")
def list_forbidden_nicknames(admin: dict = Depends(require_admin)):
    res = (
        supabase.table("forbidden_nicknames")
        .select("*")
        .order("created_at", desc=True)
        .execute()
    )
    return res.data or []


@router.post("/forbidden-nicknames")
def add_forbidden_nickname(
    req: ForbiddenNicknameCreate,
    admin: dict = Depends(require_admin),
):
    word = req.word.strip()
    dup = supabase.table("forbidden_nicknames").select("id").eq("word", word).execute()
    if dup.data:
        raise HTTPException(status_code=400, detail="이미 등록된 금지어입니다.")

    supabase.table("forbidden_nicknames").insert({"word": word}).execute()
    return {"message": "금지어가 등록되었습니다."}


@router.delete("/forbidden-nicknames/{fn_id}")
def delete_forbidden_nickname(fn_id: str, admin: dict = Depends(require_admin)):
    supabase.table("forbidden_nicknames").delete().eq("id", fn_id).execute()
    return {"message": "금지어가 삭제되었습니다."}


### =========================================================
### 5. 관리자 포인트 관리 라우터 연결 (/api/v1/admin/points/...)
### =========================================================
router.include_router(points_router, prefix="/points")
