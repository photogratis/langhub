import random
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from app.core.database import supabase
from app.core.module_guard import require_module_access
from app.modules.ko_grammar_quiz.schemas import (
    GrammarQuizGenerateRequest,
    GrammarQuizRetryRequest,
    GrammarQuizGradeRequest,
)
from app.modules.ko_grammar_quiz.service import (
    format_quiz_questions,
    grade_quiz_answers,
)

router = APIRouter()


@router.post("/quiz/generate")
def generate_grammar_quiz_session(
    req: GrammarQuizGenerateRequest,
    user: Optional[dict] = Depends(require_module_access("ko_grammar_quiz")),
):
    clean_tags = [t.strip() for t in (req.tags or []) if t and t.strip()]
    matched_grammar_ids_by_tag = None

    if clean_tags:
        g_res = supabase.table("ko_grammar_dictionary").select("id, tags").execute()
        g_rows = g_res.data or []
        matched = []
        mode = (req.tag_match_mode or "ANY").upper()

        for g in g_rows:
            g_tags = {str(t).strip() for t in (g.get("tags") or []) if str(t).strip()}
            if mode == "ALL":
                if all(t in g_tags for t in clean_tags):
                    matched.append(str(g["id"]))
            else:
                if any(t in g_tags for t in clean_tags):
                    matched.append(str(g["id"]))

        if not matched:
            raise HTTPException(
                status_code=404,
                detail=f"선택한 태그({', '.join(clean_tags)}) 조건에 일치하는 문법 항목이 없습니다.",
            )
        matched_grammar_ids_by_tag = matched

    query = supabase.table("ko_grammar_quizzes").select(
        "*, ko_grammar_dictionary(id, pattern, meaning_id, usage_rule, tags)"
    )
    if req.level:
        query = query.eq("level", req.level)
    if req.grammar_id:
        query = query.eq("grammar_id", req.grammar_id)
    elif matched_grammar_ids_by_tag is not None:
        query = query.in_("grammar_id", matched_grammar_ids_by_tag)

    res = query.limit(400).execute()
    rows = res.data or []
    if not rows:
        raise HTTPException(
            status_code=404,
            detail="선택한 조건(문법/태그/난이도)에 맞는 문법 시험 문항이 없습니다.",
        )

    random.shuffle(rows)
    selected_rows = rows[: max(1, req.question_count)]
    questions = format_quiz_questions(selected_rows)

    title_parts = []
    if req.grammar_id and selected_rows[0].get("ko_grammar_dictionary"):
        pat = selected_rows[0]["ko_grammar_dictionary"].get("pattern", "")
        if pat:
            title_parts.append(f"[{pat}]")
    elif clean_tags:
        title_parts.append("[" + " + ".join(f"#{t}" for t in clean_tags) + "]")
    if req.level:
        title_parts.append(req.level)
    title_parts.append("문법 실전 시험")
    quiz_title = " ".join(title_parts)

    return {
        "quiz_title": quiz_title,
        "total_available": len(rows),
        "question_count": len(questions),
        "time_limit_seconds": req.time_limit_seconds or max(60, len(questions) * 30),
        "series_id": None,
        "round_no": 1,
        "attempt_mode": "NEW",
        "questions": questions,
    }


@router.post("/quiz/retry")
def retry_grammar_quiz_session(
    req: GrammarQuizRetryRequest,
    user: Optional[dict] = Depends(require_module_access("ko_grammar_quiz")),
):
    target_ids = list(dict.fromkeys([str(qid) for qid in (req.quiz_ids or []) if qid]))
    series_id = str(req.series_id).strip() if req.series_id else None
    quiz_title = req.quiz_title or "문법 실전 시험"
    next_round = req.round_no or 2

    if req.attempt_id:
        att_res = (
            supabase.table("ko_grammar_quiz_attempts")
            .select("*")
            .eq("id", str(req.attempt_id))
            .execute()
        )
        if not att_res.data:
            raise HTTPException(status_code=404, detail="기준이 되는 이전 문법 시험 기록을 찾을 수 없습니다.")
        attempt = att_res.data[0]
        if user and attempt.get("user_id") and str(attempt["user_id"]) != str(user["id"]):
            raise HTTPException(status_code=403, detail="본인의 시험 기록만 다시 응시할 수 있습니다.")

        details = attempt.get("detail_results") or []
        if req.retry_mode == "RETRY_WRONG":
            filtered = [d for d in details if not d.get("is_correct")]
            if not filtered:
                raise HTTPException(status_code=400, detail="틀린 문항이 없어 오답 다시보기를 진행할 수 없습니다.")
        else:
            filtered = list(details)

        target_ids = list(
            dict.fromkeys([str(d.get("quiz_id")) for d in filtered if d.get("quiz_id")])
        )
        series_id = str(attempt.get("series_id") or attempt["id"]).strip()
        quiz_title = attempt.get("quiz_title") or quiz_title

        if user and series_id:
            s_res = (
                supabase.table("ko_grammar_quiz_attempts")
                .select("round_no")
                .eq("user_id", str(user["id"]))
                .eq("series_id", series_id)
                .execute()
            )
            if s_res.data:
                next_round = max((r.get("round_no") or 1) for r in s_res.data) + 1

    if not target_ids:
        raise HTTPException(status_code=400, detail="다시 출제할 문항이 없습니다.")

    res = (
        supabase.table("ko_grammar_quizzes")
        .select("*, ko_grammar_dictionary(id, pattern, meaning_id, usage_rule)")
        .in_("id", target_ids)
        .execute()
    )
    rows = res.data or []
    if not rows:
        raise HTTPException(status_code=404, detail="다시 출제할 문항을 DB에서 찾을 수 없습니다.")

    random.shuffle(rows)
    questions = format_quiz_questions(rows)
    time_limit = (
        req.time_limit_seconds if req.time_limit_seconds else max(30, len(questions) * 30)
    )

    return {
        "quiz_title": quiz_title,
        "total_available": len(questions),
        "question_count": len(questions),
        "time_limit_seconds": time_limit,
        "series_id": series_id,
        "round_no": next_round,
        "attempt_mode": req.retry_mode,
        "questions": questions,
    }


@router.post("/quiz/grade")
def grade_grammar_quiz_session(
    req: GrammarQuizGradeRequest,
    user: Optional[dict] = Depends(require_module_access("ko_grammar_quiz")),
):
    quiz_ids = [str(a.quiz_id) for a in req.answers if a.quiz_id]
    if not quiz_ids:
        raise HTTPException(status_code=400, detail="제출된 답안이 없습니다.")

    res = (
        supabase.table("ko_grammar_quizzes")
        .select("*, ko_grammar_dictionary(pattern, meaning_id, usage_rule)")
        .in_("id", quiz_ids)
        .execute()
    )
    quiz_map = {str(r["id"]): r for r in (res.data or [])}

    results, correct_count = grade_quiz_answers(req.answers, quiz_map)
    total = len(results)
    wrong_count = total - correct_count
    score = round((correct_count / total) * 100) if total else 0

    incoming_series_id = str(req.series_id).strip() if req.series_id else None
    round_no = req.round_no or 1

    if user and incoming_series_id:
        s_res = (
            supabase.table("ko_grammar_quiz_attempts")
            .select("round_no")
            .eq("user_id", str(user["id"]))
            .eq("series_id", incoming_series_id)
            .execute()
        )
        if s_res.data:
            round_no = max((r.get("round_no") or 1) for r in s_res.data) + 1
        elif round_no < 2:
            round_no = 2

    saved_id = None
    saved_series_id = incoming_series_id

    if user:
        record_payload = {
            "user_id": str(user["id"]),
            "series_id": incoming_series_id,
            "round_no": round_no,
            "attempt_mode": req.attempt_mode or "NEW",
            "quiz_title": req.quiz_title or "문법 실전 시험",
            "time_limit_seconds": req.time_limit_seconds,
            "elapsed_seconds": req.elapsed_seconds,
            "total_questions": total,
            "correct_count": correct_count,
            "wrong_count": wrong_count,
            "score": score,
            "detail_results": results,
        }
        ins_res = supabase.table("ko_grammar_quiz_attempts").insert(record_payload).execute()
        if not ins_res.data:
            raise HTTPException(status_code=500, detail="문법 시험 결과 저장에 실패했습니다.")

        saved_row = ins_res.data[0]
        saved_id = str(saved_row["id"])

        if not saved_series_id:
            saved_series_id = saved_id
            supabase.table("ko_grammar_quiz_attempts").update(
                {"series_id": saved_series_id}
            ).eq("id", saved_id).execute()

    return {
        "attempt_id": saved_id,
        "series_id": saved_series_id,
        "is_saved": bool(saved_id),
        "quiz_title": req.quiz_title or "문법 실전 시험",
        "round_no": round_no,
        "attempt_mode": req.attempt_mode or "NEW",
        "total_questions": total,
        "correct_count": correct_count,
        "wrong_count": wrong_count,
        "score": score,
        "elapsed_seconds": req.elapsed_seconds,
        "results": results,
    }


@router.get("/quiz/my-attempts")
def get_my_grammar_quiz_attempts(
    user: Optional[dict] = Depends(require_module_access("ko_grammar_quiz")),
):
    if not user:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
    res = (
        supabase.table("ko_grammar_quiz_attempts")
        .select("*")
        .eq("user_id", str(user["id"]))
        .order("created_at", desc=True)
        .limit(100)
        .execute()
    )
    return res.data or []


@router.delete("/quiz/my-attempts/{attempt_id}")
def delete_my_grammar_quiz_attempt(
    attempt_id: str,
    user: Optional[dict] = Depends(require_module_access("ko_grammar_quiz")),
):
    if not user:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
    supabase.table("ko_grammar_quiz_attempts").delete().eq("id", attempt_id).eq(
        "user_id", str(user["id"])
    ).execute()
    return {"message": "문법 시험 응시 기록이 삭제되었습니다."}


@router.delete("/quiz/my-series/{series_id}")
def delete_my_grammar_quiz_series(
    series_id: str,
    user: Optional[dict] = Depends(require_module_access("ko_grammar_quiz")),
):
    if not user:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
    supabase.table("ko_grammar_quiz_attempts").delete().eq("series_id", series_id).eq(
        "user_id", str(user["id"])
    ).execute()
    return {"message": "문법 시험 시리즈 전체 기록이 삭제되었습니다."}