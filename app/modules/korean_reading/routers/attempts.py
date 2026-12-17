import asyncio
import os
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import unquote
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Query

from app.core.database import supabase
from app.core.module_guard import require_module_access
from app.base.auth.dependencies import get_current_user, get_optional_user
from app.modules.korean_reading.schemas import (
    ReadingVisibilityUpdate,
    GuestAttemptClaimRequest,
)
from app.modules.korean_reading.service import evaluate_reading_accuracy
from app.modules.korean_reading.routers.passages import require_teacher_or_admin

router = APIRouter()

GUEST_RETENTION_HOURS = 1
_CLEANUP_THROTTLE_SECONDS = 180
_last_guest_cleanup_ts = 0.0
_bg_cleanup_started = False


def _extract_storage_path(audio_url: str) -> Optional[str]:
    marker = "/reading-audio/"
    if not audio_url or marker not in audio_url:
        return None
    return unquote(audio_url.split(marker, 1)[1].split("?", 1)[0])


def cleanup_expired_guest_attempts(force: bool = False) -> int:
    """등록된 지 1시간이 지난 비회원(user_id IS NULL) 녹음 파일과 DB 기록을 삭제합니다."""
    global _last_guest_cleanup_ts
    now_mono = time.monotonic()
    if not force and (now_mono - _last_guest_cleanup_ts) < _CLEANUP_THROTTLE_SECONDS:
        return 0
    _last_guest_cleanup_ts = now_mono

    cutoff_iso = (
        datetime.now(timezone.utc) - timedelta(hours=GUEST_RETENTION_HOURS)
    ).isoformat()

    try:
        expired_res = (
            supabase.table("reading_attempts")
            .select("id, audio_url")
            .is_("user_id", "null")
            .lt("created_at", cutoff_iso)
            .limit(200)
            .execute()
        )
        rows = expired_res.data or []
        if not rows:
            return 0

        storage_paths = []
        attempt_ids = []
        for r in rows:
            attempt_ids.append(r["id"])
            sp = _extract_storage_path(r.get("audio_url") or "")
            if sp:
                storage_paths.append(sp)

        if storage_paths:
            try:
                supabase.storage.from_("reading-audio").remove(storage_paths)
            except Exception:
                pass

        supabase.table("reading_attempts").delete().in_("id", attempt_ids).execute()
        return len(attempt_ids)
    except Exception:
        return 0


async def _guest_cleanup_loop():
    """백그라운드에서 10분마다 만료된 비회원 녹음을 정리합니다."""
    while True:
        try:
            await asyncio.to_thread(cleanup_expired_guest_attempts, True)
        except Exception:
            pass
        await asyncio.sleep(600)


@router.on_event("startup")
async def start_guest_cleanup_scheduler():
    global _bg_cleanup_started
    if not _bg_cleanup_started:
        _bg_cleanup_started = True
        asyncio.create_task(_guest_cleanup_loop())


### =========================================================
### 1. 읽기 녹음 제출 및 정확도·속도 평가 저장
### =========================================================
@router.post("/submit")
async def submit_reading_attempt(
    passage_id: str = Form(...),
    duration_seconds: float = Form(...),
    recognized_text: str = Form(""),
    is_public: bool = Form(False),
    audio_file: UploadFile = File(...),
    user: Optional[dict] = Depends(get_optional_user),
):
    cleanup_expired_guest_attempts(force=False)

    p_res = supabase.table("reading_passages").select("*").eq("id", passage_id).execute()
    if not p_res.data:
        raise HTTPException(status_code=404, detail="대상 지문을 찾을 수 없습니다.")
    passage = p_res.data[0]

    ext = os.path.splitext(audio_file.filename or "")[1].lower()
    if ext not in {".webm", ".mp4", ".m4a", ".ogg", ".wav", ".mp3"}:
        ext = ".webm"

    audio_bytes = await audio_file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="녹음된 오디오 데이터가 비어 있습니다.")

    storage_path = f"attempts/{passage_id}/{uuid.uuid4().hex}{ext}"
    try:
        supabase.storage.from_("reading-audio").upload(
            path=storage_path,
            file=audio_bytes,
            file_options={"content-type": audio_file.content_type or "audio/webm"},
        )
        audio_url = supabase.storage.from_("reading-audio").get_public_url(storage_path)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"녹음 파일 저장 실패: {str(e)}")

    safe_duration = max(0.3, round(float(duration_seconds), 2))
    accuracy, diff_tokens = evaluate_reading_accuracy(passage["content"], recognized_text)

    char_count = int(passage.get("char_count") or 0)
    word_count = int(passage.get("word_count") or 0)
    cpm = round((char_count / safe_duration) * 60)
    wpm = round((word_count / safe_duration) * 60)

    effective_public = bool(is_public) if user else False

    payload = {
        "passage_id": passage_id,
        "user_id": str(user["id"]) if user else None,
        "user_nickname": user.get("nickname", "회원") if user else "비회원(게스트)",
        "audio_url": audio_url,
        "recognized_text": recognized_text.strip(),
        "accuracy_score": accuracy,
        "duration_seconds": safe_duration,
        "cpm": cpm,
        "wpm": wpm,
        "diff_tokens": diff_tokens,
        "is_public": effective_public,
    }
    ins = supabase.table("reading_attempts").insert(payload).execute()
    if not ins.data:
        raise HTTPException(status_code=500, detail="측정 결과 저장에 실패했습니다.")

    saved = ins.data[0]
    saved["passage_title"] = passage["title"]
    saved["char_count"] = char_count
    saved["word_count"] = word_count
    return saved


### =========================================================
### 1-1. 비회원 녹음 기록을 로그인한 회원 계정으로 귀속(소유권 이전)
### =========================================================
@router.post("/attempts/claim")
def claim_guest_reading_attempts(
    req: GuestAttemptClaimRequest,
    current_user: dict = Depends(get_current_user),
):
    clean_ids = [str(aid).strip() for aid in (req.attempt_ids or []) if str(aid).strip()]
    if not clean_ids:
        return {"claimed_count": 0, "claimed_ids": []}

    # 1시간 내 아직 삭제되지 않았고 user_id가 비어 있는(게스트) 기록만 조회
    cutoff_iso = (
        datetime.now(timezone.utc) - timedelta(hours=GUEST_RETENTION_HOURS)
    ).isoformat()

    res = (
        supabase.table("reading_attempts")
        .select("id")
        .in_("id", clean_ids[:30])
        .is_("user_id", "null")
        .gte("created_at", cutoff_iso)
        .execute()
    )
    valid_ids = [r["id"] for r in (res.data or [])]
    if not valid_ids:
        return {"claimed_count": 0, "claimed_ids": []}

    nickname = current_user.get("nickname") or current_user.get("email") or "회원"
    supabase.table("reading_attempts").update(
        {
            "user_id": str(current_user["id"]),
            "user_nickname": nickname,
        }
    ).in_("id", valid_ids).execute()

    return {
        "claimed_count": len(valid_ids),
        "claimed_ids": valid_ids,
    }


### =========================================================
### 2. 특정 지문의 응시 기록 조회 (상세페이지용: 관리자=전체, 나머지=공개만)
### =========================================================
@router.get("/passages/{passage_id}/attempts")
def list_passage_attempts_for_detail(
    passage_id: str,
    sort: str = Query("recent"),
    user: Optional[dict] = Depends(require_module_access("korean_reading")),
):
    cleanup_expired_guest_attempts(force=False)
    is_admin = bool(user and str(user.get("grade") or "").strip().upper() == "ADMIN")

    query = (
        supabase.table("reading_attempts")
        .select("*")
        .eq("passage_id", passage_id)
    )

    if not is_admin:
        query = query.eq("is_public", True)

    if sort == "accuracy":
        query = query.order("accuracy_score", desc=True).order("cpm", desc=True)
    elif sort == "speed":
        query = query.order("cpm", desc=True).order("accuracy_score", desc=True)
    else:
        query = query.order("created_at", desc=True)

    res = query.limit(100).execute()
    return res.data or []


### =========================================================
### 3. 공개 녹음 목록 조회 (모든 사용자)
### =========================================================
@router.get("/public-attempts")
def list_public_reading_attempts(
    passage_id: Optional[str] = Query(None),
    sort: str = Query("recent"),
    user: Optional[dict] = Depends(require_module_access("korean_reading")),
):
    cleanup_expired_guest_attempts(force=False)
    query = (
        supabase.table("reading_attempts")
        .select("*, reading_passages(title, level)")
        .eq("is_public", True)
    )

    if passage_id and passage_id.strip():
        query = query.eq("passage_id", passage_id.strip())

    if sort == "accuracy":
        query = query.order("accuracy_score", desc=True).order("cpm", desc=True)
    elif sort == "speed":
        query = query.order("cpm", desc=True).order("accuracy_score", desc=True)
    else:
        query = query.order("created_at", desc=True)

    res = query.limit(100).execute()
    return res.data or []


### =========================================================
### 4. 교사·관리자 전용: 전체 녹음 조회 (공개 + 비공개 모두 포함)
### =========================================================
@router.get("/staff/attempts")
def list_all_reading_attempts_for_staff(
    passage_id: Optional[str] = Query(None),
    visibility: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    staff: dict = Depends(require_teacher_or_admin),
):
    cleanup_expired_guest_attempts(force=False)

    def _build_query(select_expr: str):
        qry = (
            supabase.table("reading_attempts")
            .select(select_expr)
            .order("created_at", desc=True)
        )
        if passage_id and passage_id.strip():
            qry = qry.eq("passage_id", passage_id.strip())
        if visibility == "public":
            qry = qry.eq("is_public", True)
        elif visibility == "private":
            qry = qry.eq("is_public", False)
        if q and q.strip():
            qry = qry.ilike("user_nickname", f"%{q.strip()}%")
        return qry.limit(200)

    try:
        res = _build_query("*, reading_passages(title, level)").execute()
        return res.data or []
    except Exception:
        try:
            res = _build_query("*").execute()
            return res.data or []
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"전체 녹음 조회 오류: {str(e)}")


### =========================================================
### 4-1. 교사·관리자 전용: 만료된 비회원 녹음 수동 즉시 정리
### =========================================================
@router.post("/staff/cleanup-guests")
def trigger_guest_cleanup_manually(
    staff: dict = Depends(require_teacher_or_admin),
):
    deleted_count = cleanup_expired_guest_attempts(force=True)
    return {
        "deleted_count": deleted_count,
        "message": f"1시간이 경과한 비회원 녹음 {deleted_count}건이 삭제되었습니다.",
    }


### =========================================================
### 5. 내 읽기 기록 조회
### =========================================================
@router.get("/my-attempts")
def list_my_reading_attempts(current_user: dict = Depends(get_current_user)):
    res = (
        supabase.table("reading_attempts")
        .select("*, reading_passages(title, level, char_count)")
        .eq("user_id", str(current_user["id"]))
        .order("created_at", desc=True)
        .limit(50)
        .execute()
    )
    return res.data or []


### =========================================================
### 6. 기록 공개/비공개 전환 토글 (본인 또는 관리자)
### =========================================================
@router.patch("/attempts/{attempt_id}/visibility")
def update_attempt_visibility(
    attempt_id: str,
    req: ReadingVisibilityUpdate,
    current_user: dict = Depends(get_current_user),
):
    existing = (
        supabase.table("reading_attempts").select("*").eq("id", attempt_id).execute()
    )
    if not existing.data:
        raise HTTPException(status_code=404, detail="기록을 찾을 수 없습니다.")

    row = existing.data[0]
    is_admin = str(current_user.get("grade") or "").strip().upper() == "ADMIN"
    if str(row.get("user_id")) != str(current_user["id"]) and not is_admin:
        raise HTTPException(status_code=403, detail="본인의 기록만 공개 설정을 변경할 수 있습니다.")

    res = (
        supabase.table("reading_attempts")
        .update({"is_public": req.is_public})
        .eq("id", attempt_id)
        .execute()
    )
    return res.data[0]


### =========================================================
### 7. 녹음 기록 삭제 (본인 또는 관리자만 가능 / 선생님은 타인 삭제 불가)
### =========================================================
@router.delete("/attempts/{attempt_id}")
def delete_reading_attempt(
    attempt_id: str,
    current_user: dict = Depends(get_current_user),
):
    existing = (
        supabase.table("reading_attempts").select("*").eq("id", attempt_id).execute()
    )
    if not existing.data:
        raise HTTPException(status_code=404, detail="기록을 찾을 수 없습니다.")

    row = existing.data[0]
    is_admin = str(current_user.get("grade") or "").strip().upper() == "ADMIN"
    is_owner = str(row.get("user_id")) == str(current_user["id"])

    if not is_owner and not is_admin:
        raise HTTPException(
            status_code=403,
            detail="본인의 녹음 또는 관리자만 삭제할 수 있습니다.",
        )

    storage_path = _extract_storage_path(row.get("audio_url") or "")
    if storage_path:
        try:
            supabase.storage.from_("reading-audio").remove([storage_path])
        except Exception:
            pass

    supabase.table("reading_attempts").delete().eq("id", attempt_id).execute()
    return {"message": "녹음 기록이 삭제되었습니다."}