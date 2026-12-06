from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.core.database import supabase
from app.core.security import verify_password, get_password_hash
from app.base.auth.dependencies import get_current_user
from app.base.users.points_router import router as user_points_router

router = APIRouter()


class NicknameUpdateRequest(BaseModel):
    nickname: str = Field(..., min_length=2, max_length=20)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=6)
    new_password_confirm: str = Field(..., min_length=6)


def validate_and_check_nickname(nickname: str, exclude_user_id: str | None = None) -> str:
    clean = nickname.strip()
    if len(clean) < 2 or len(clean) > 20:
        raise HTTPException(status_code=400, detail="닉네임은 2~20자 사이여야 합니다.")

    # 금지어 검사
    fn_res = supabase.table("forbidden_nicknames").select("word").execute()
    lower_nick = clean.lower()
    for row in (fn_res.data or []):
        word = (row.get("word") or "").strip().lower()
        if word and word in lower_nick:
            raise HTTPException(status_code=400, detail=f"사용할 수 없는 단어가 포함된 닉네임입니다: '{row['word']}'")

    # 중복 검사
    dup_query = supabase.table("users").select("id").eq("nickname", clean)
    if exclude_user_id:
        dup_query = dup_query.neq("id", str(exclude_user_id))
    if dup_query.execute().data:
        raise HTTPException(status_code=400, detail="이미 사용 중인 닉네임입니다.")

    return clean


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
    clean_nickname = validate_and_check_nickname(req.nickname, exclude_user_id=str(current_user["id"]))
    supabase.table("users").update({"nickname": clean_nickname}).eq("id", str(current_user["id"])).execute()
    return {"message": "닉네임이 변경되었습니다.", "nickname": clean_nickname}


@router.patch("/me/password")
def change_my_password(
    req: PasswordChangeRequest,
    current_user: dict = Depends(get_current_user),
):
    if req.new_password != req.new_password_confirm:
        raise HTTPException(status_code=400, detail="새 비밀번호와 확인 비밀번호가 일치하지 않습니다.")

    user_res = (
        supabase.table("users")
        .select("hashed_password")
        .eq("id", str(current_user["id"]))
        .execute()
    )
    if not user_res.data:
        raise HTTPException(status_code=404, detail="사용자 정보를 찾을 수 없습니다.")

    hashed_pw = user_res.data[0].get("hashed_password") or ""
    if not verify_password(req.current_password, hashed_pw):
        raise HTTPException(status_code=400, detail="현재 비밀번호가 올바르지 않습니다.")

    new_hashed = get_password_hash(req.new_password)
    supabase.table("users").update({"hashed_password": new_hashed}).eq("id", str(current_user["id"])).execute()
    return {"message": "비밀번호가 성공적으로 변경되었습니다."}


# 개인 포인트 지갑 및 내역 라우터 연결 (/api/v1/users/me/points/...)
router.include_router(user_points_router, prefix="/me/points")