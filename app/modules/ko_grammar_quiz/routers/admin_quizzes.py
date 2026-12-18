from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from app.core.database import supabase
from app.core.module_guard import require_module_access
from app.base.admin.router import require_admin
from app.modules.ko_grammar_quiz.schemas import GrammarQuizCreateRequest
from app.modules.ko_grammar_quiz.service import extract_options_from_sentence

router = APIRouter()


@router.get("/quizzes")
def list_grammar_quizzes(
    grammar_id: Optional[str] = Query(None),
    level: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    user: Optional[dict] = Depends(require_module_access("ko_grammar_quiz")),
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

    res = query.limit(200).execute()
    return res.data or []


@router.post("/quizzes")
def create_grammar_quiz(
    req: GrammarQuizCreateRequest,
    admin: dict = Depends(require_admin),
):
    sentence = req.question_sentence.strip()
    options = extract_options_from_sentence(sentence, req.options)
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
    options = extract_options_from_sentence(sentence, req.options)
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
def delete_grammar_quiz(
    quiz_id: str,
    admin: dict = Depends(require_admin),
):
    supabase.table("ko_grammar_quizzes").delete().eq("id", quiz_id).execute()
    return {"message": "문법 퀴즈 문항이 삭제되었습니다."}