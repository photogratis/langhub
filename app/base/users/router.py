from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.core.database import supabase
from app.core.security import hash_password, verify_password
from app.core.validators import validate_and_check_nickname
from app.base.auth.dependencies import get_current_user
from app.base.users.points_router import router as user_points_router

router = APIRouter()


class NicknameUpdateRequest(BaseModel):
    nickname: str = Field(..., min_length=2, max_length=20)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=6)
    new_password_confirm: str = Field(..., min_length=6)


@router.get("/me")
def get_my_info(current_user: dict = Depends(get_current_user)):
    return {
        "id": str(current_user["id"]),
        "email": current_user.get("email"),
        "nickname": current_user.get("nickname"),
        "grade": current_user.get("grade"),
        "is_active": current_user.get("is_active", True),
    }


@router.patch("/me/nickname")
def update_my_nickname(
    req: NicknameUpdateRequest,
    current_user: dict = Depends(get_current_user),
):
    clean_nickname = validate_and_check_nickname(req.nickname, exclude_user_id=current_user["id"])
    supabase.table("users").update({"nickname": clean_nickname}).eq("id", str(current_user["id"])).execute()
    return {"message": "닉네임이 변경되었습니다.", "nickname": clean_nickname}


@router.patch("/me/password")
def change_my_password(
    req: PasswordChangeRequest,
    current_user: dict = Depends(get_current_user),
):
    if req.new_password != req.new_password_confirm:
        raise HTTPException(status_code=400, detail="새 비밀번호와 확인 비밀번호가 일치하지 않습니다.")

    if req.current_password == req.new_password:
        raise HTTPException(status_code=400, detail="현재 비밀번호와 다른 새 비밀번호를 입력해 주세요.")

    user_res = (
        supabase.table("users")
        .select("password_hash")
        .eq("id", str(current_user["id"]))
        .execute()
    )
    if not user_res.data or not verify_password(req.current_password, user_res.data[0]["password_hash"]):
        raise HTTPException(status_code=400, detail="현재 비밀번호가 일치하지 않습니다.")

    supabase.table("users").update({
        "password_hash": hash_password(req.new_password),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }).eq("id", str(current_user["id"])).execute()

    return {"message": "비밀번호가 안전하게 변경되었습니다."}


# 개인 포인트 지갑 및 내역 라우터 연결 (/api/v1/users/me/points/...)
router.include_router(user_points_router, prefix="/me/points")