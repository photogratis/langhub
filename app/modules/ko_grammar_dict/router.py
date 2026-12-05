import math
import random
import re
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query
from app.core.database import supabase
from app.core.module_guard import require_module_access
from app.base.admin.router import require_admin
from app.modules.ko_grammar_dict.schemas import (
    GrammarCreateRequest,
    GrammarResponse,
    PaginatedGrammarResponse,
    GrammarQuizCreateRequest,
    GrammarQuizGenerateRequest,
    GrammarQuizRetryRequest,
    GrammarQuizGradeRequest,
)

router = APIRouter()


def _extract_options_from_sentence(sentence: str, explicit_options: List[str]) -> List[str]:
    cleaned = [o.strip() for o in (explicit_options or []) if o.strip()]
    if len(cleaned) >= 2:
        return cleaned

    match = re.search(r"\(([^()]+/[^()]+)\)", sentence)
    if match:
        parsed = [part.strip() for part in match.group(1).split("/") if part.strip()]
        if len(parsed) >= 2:
            return parsed
    return cleaned


def _format_quiz_questions(rows: List[dict]) -> List[dict]:
    questions = []
    for idx, row in enumerate(rows, start=1):
        opts = list(row.get("options") or [])
        random.shuffle(opts)
        gram = row.get("ko_grammar_dictionary") or {}
        questions.append({
            "question_no": idx,
            "quiz_id": str(row["id"]),
            "question_sentence": row["question_sentence"],
            "options": opts,
            "translation_id": row.get("translation_id", ""),
            "level": row.get("level", "초급"),
            "grammar_pattern": gram.get("pattern", ""),
            "grammar_meaning": gram.get("meaning_id", ""),
        })
    return questions


### 1. 문법사전 CRUD
@router.get("/items", response_model=PaginatedGrammarResponse)
def search_grammar(
    q: Optional[str] = Query(None, description="문법 패턴 또는 인도네시아어 의미 검색"),
    tag: Optional[str] = Query(None, description="태그 검색"),
    page: int = Query(1, ge=1, description="페이지 번호"),
    page_size: int = Query(15, ge=1, le=200, description="페이지당 항목 수"),
    user: Optional[dict] = Depends(require_module_access("ko_grammar_dict")),
):
    try:
        query = supabase.table("ko_grammar_dictionary").select("*", count="exact").order("pattern", desc=False)
        if q and q.strip():
            keyword = q.strip()
            query = query.or_(f"pattern.ilike.%{keyword}%,meaning_id.ilike.%{keyword}%")
        if tag and tag.strip():
            query = query.contains("tags", [tag.strip()])

        offset = (page - 1) * page_size
        res = query.range(offset, offset + page_size - 1).execute()
        items = res.data or []
        total = res.count if res.count is not None else len(items)
        total_pages = max(1, math.ceil(total / page_size))

        return {
            "items": items,
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": total_pages,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"문법사전 조회 실패: {str(e)}")


@router.post("/items", response_model=GrammarResponse)
def create_grammar(
    req: GrammarCreateRequest,
    admin: dict = Depends(require_admin),
):
    payload = {
        "pattern": req.pattern.strip(),
        "meaning_id": req.meaning_id.strip(),
        "usage_rule": req.usage_rule.strip(),
        "level": req.level.strip(),
        "examples": [ex.model_dump() for ex in req.examples],
        "tags": [t.strip() for t in req.tags if t.strip()],
    }
    try:
        res = supabase.table("ko_grammar_dictionary").insert(payload).execute()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"문법 등록 실패: {str(e)}")

    if not res.data:
        raise HTTPException(status_code=500, detail="문법 등록에 실패했습니다.")
    return res.data[0]


@router.put("/items/{grammar_uuid}", response_model=GrammarResponse)
def update_grammar(
    grammar_uuid: str,
    req: GrammarCreateRequest,
    admin: dict = Depends(require_admin),
):
    payload = {
        "pattern": req.pattern.strip(),
        "meaning_id": req.meaning_id.strip(),
        "usage_rule": req.usage_rule.strip(),
        "level": req.level.strip(),
        "examples": [ex.model_dump() for ex in req.examples],
        "tags": [t.strip() for t in req.tags if t.strip()],
    }
    try:
        res = supabase.table("ko_grammar_dictionary").update(payload).eq("id", grammar_uuid).execute()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"문법 수정 실패: {str(e)}")

    if not res.data:
        raise HTTPException(status_code=404, detail="수정할 문법 항목을 찾을 수 없습니다.")
    return res.data[0]


@router.delete("/items/{grammar_uuid}")
def delete_grammar(grammar_uuid: str, admin: dict = Depends(require_admin)):
    supabase.table("ko_grammar_dictionary").delete().eq("id", grammar_uuid).execute()
    return {"message": "문법 항목이 삭제되었습니다."}


### 2. 문법 시험(퀴즈) 문항 관리 & 출제/재시험/채점/이력
@router.get("/quizzes")
def list_grammar_quizzes(
    grammar_id: Optional[str] = Query(None),
    level: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    user: Optional[dict] = Depends(require_module_access("ko_grammar_dict")),
):
    query = (
        supabase.table("ko_grammar_quizzes")
        .select("*, ko_grammar_dictionary(id, pattern, meaning_id, level)")
        .order("created_at", desc=True)
    )
    if grammar_id:
        query = query.eq("grammar_id", grammar_id)
    if level:
        query = query.eq("level", level)
    if q and q.strip():
        query = query.ilike("question_sentence", f"%{q.strip()}%")

    res = query.limit(100).execute()
    return res.data or []


@router.post("/quizzes")
def create_grammar_quiz(
    req: GrammarQuizCreateRequest,
    admin: dict = Depends(require_admin),
):
    sentence = req.question_sentence.strip()
    options = _extract_options_from_sentence(sentence, req.options)
    correct = req.correct_answer.strip()

    if len(options) < 2:
        raise HTTPException(
            status_code=400,
            detail="보기가 최소 2개 필요합니다. 문장에 '학교(에/에서) 공부해요'처럼 괄호로 넣거나 보기를 직접 입력해 주세요.",
        )
    if correct not in options:
        options.append(correct)

    payload = {
        "grammar_id": (req.grammar_id or "").strip() or None,
        "question_sentence": sentence,
        "options": options,
        "correct_answer": correct,
        "translation_id": req.translation_id.strip(),
        "explanation": req.explanation.strip(),
        "level": req.level.strip() or "초급",
    }
    try:
        res = supabase.table("ko_grammar_quizzes").insert(payload).execute()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"문법 퀴즈 저장 실패: {str(e)}")

    if not res.data:
        raise HTTPException(status_code=500, detail="문법 퀴즈 저장에 실패했습니다.")
    return res.data[0]

@router.put("/quizzes/{quiz_id}")
def update_grammar_quiz(
    quiz_id: str,
    req: GrammarQuizCreateRequest,
    admin: dict = Depends(require_admin),
):
    sentence = req.question_sentence.strip()
    options = _extract_options_from_sentence(sentence, req.options)
    correct = req.correct_answer.strip()

    if len(options) < 2:
        raise HTTPException(
            status_code=400,
            detail="보기가 최소 2개 필요합니다. 문장에 '학교(에/에서) 공부해요'처럼 괄호로 넣거나 보기를 직접 입력해 주세요.",
        )
    if correct not in options:
        options.append(correct)

    payload = {
        "grammar_id": (req.grammar_id or "").strip() or None,
        "question_sentence": sentence,
        "options": options,
        "correct_answer": correct,
        "translation_id": req.translation_id.strip(),
        "explanation": req.explanation.strip(),
        "level": req.level.strip() or "초급",
    }
    try:
        res = (
            supabase.table("ko_grammar_quizzes")
            .update(payload)
            .eq("id", quiz_id)
            .execute()
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"문법 퀴즈 수정 실패: {str(e)}")

    if not res.data:
        raise HTTPException(status_code=404, detail="수정할 문법 퀴즈 문항을 찾을 수 없습니다.")
    return res.data[0]

@router.delete("/quizzes/{quiz_id}")
def delete_grammar_quiz(quiz_id: str, admin: dict = Depends(require_admin)):
    supabase.table("ko_grammar_quizzes").delete().eq("id", quiz_id).execute()
    return {"message": "문법 퀴즈 문항이 삭제되었습니다."}


@router.post("/quiz/generate")
def generate_grammar_quiz_session(
    req: GrammarQuizGenerateRequest,
    user: Optional[dict] = Depends(require_module_access("ko_grammar_dict")),
):
    query = supabase.table("ko_grammar_quizzes").select(
        "*, ko_grammar_dictionary(id, pattern, meaning_id, usage_rule)"
    )
    if req.level:
        query = query.eq("level", req.level)
    if req.grammar_id:
        query = query.eq("grammar_id", req.grammar_id)

    res = query.execute()
    pool = res.data or []
    if not pool:
        raise HTTPException(
            status_code=404,
            detail="선택한 조건에 등록된 문법 시험 문항이 없습니다. 먼저 문법 문제를 등록해 주세요.",
        )

    picked = random.sample(pool, min(req.question_count, len(pool)))
    questions = _format_quiz_questions(picked)

    title_parts = []
    if req.grammar_id:
        g_info = (picked[0].get("ko_grammar_dictionary") or {})
        if g_info.get("pattern"):
            title_parts.append(f"[{g_info['pattern']}]")
    if req.level:
        title_parts.append(req.level)
    title_parts.append("문법 실전 시험")
    quiz_title = " ".join(title_parts)

    return {
        "quiz_title": quiz_title,
        "total_available": len(pool),
        "question_count": len(questions),
        "time_limit_seconds": req.time_limit_seconds,
        "series_id": None,
        "round_no": 1,
        "attempt_mode": "NEW",
        "questions": questions,
    }


@router.post("/quiz/retry")
def retry_grammar_quiz_session(
    req: GrammarQuizRetryRequest,
    user: Optional[dict] = Depends(require_module_access("ko_grammar_dict")),
):
    target_ids = list(dict.fromkeys([str(qid) for qid in (req.quiz_ids or []) if qid]))
    series_id = str(req.series_id).strip() if req.series_id else None
    quiz_title = req.quiz_title or "문법 실전 시험"
    next_round = req.round_no or 2

    if req.attempt_id:
        att_res = supabase.table("ko_grammar_quiz_attempts").select("*").eq("id", str(req.attempt_id)).execute()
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

        target_ids = list(dict.fromkeys([str(d.get("quiz_id")) for d in filtered if d.get("quiz_id")]))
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
    questions = _format_quiz_questions(rows)
    time_limit = req.time_limit_seconds if req.time_limit_seconds else max(30, len(questions) * 30)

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
    user: Optional[dict] = Depends(require_module_access("ko_grammar_dict")),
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

    results = []
    correct_count = 0
    for ans in req.answers:
        q_row = quiz_map.get(str(ans.quiz_id))
        if not q_row:
            continue
        correct_ans = q_row["correct_answer"]
        user_ans = (ans.selected_answer or "").strip()
        is_correct = user_ans == correct_ans
        if is_correct:
            correct_count += 1

        gram = q_row.get("ko_grammar_dictionary") or {}
        completed_sentence = re.sub(
            r"\([^()]+/[^()]+\)",
            f"[{correct_ans}]",
            q_row["question_sentence"],
        )

        results.append({
            "question_no": ans.question_no,
            "quiz_id": str(q_row["id"]),
            "question_sentence": q_row["question_sentence"],
            "completed_sentence": completed_sentence,
            "translation_id": q_row.get("translation_id", ""),
            "is_correct": is_correct,
            "user_answer": user_ans or "(미응답)",
            "correct_answer": correct_ans,
            "explanation": q_row.get("explanation") or gram.get("usage_rule") or "",
            "grammar_pattern": gram.get("pattern", ""),
            "grammar_meaning": gram.get("meaning_id", ""),
        })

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


### 3. 내 문법 시험 응시 이력 조회 및 삭제
@router.get("/quiz/my-attempts")
def get_my_grammar_quiz_attempts(
    user: Optional[dict] = Depends(require_module_access("ko_grammar_dict")),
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
    user: Optional[dict] = Depends(require_module_access("ko_grammar_dict")),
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
    user: Optional[dict] = Depends(require_module_access("ko_grammar_dict")),
):
    if not user:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
    supabase.table("ko_grammar_quiz_attempts").delete().eq("series_id", series_id).eq(
        "user_id", str(user["id"])
    ).execute()
    return {"message": "문법 시험 시리즈 전체 기록이 삭제되었습니다."}