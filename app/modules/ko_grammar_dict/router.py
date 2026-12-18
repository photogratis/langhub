import math
from collections import Counter
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from app.core.database import supabase
from app.core.module_guard import require_module_access
from app.base.admin.router import require_admin
from app.modules.ko_grammar_dict.schemas import (
    GrammarCreateRequest,
    GrammarResponse,
    PaginatedGrammarResponse,
)

router = APIRouter()


def _get_quiz_count_map() -> dict:
    try:
        res = supabase.table("ko_grammar_quizzes").select("grammar_id").execute()
        counts = Counter(
            str(r["grammar_id"]) for r in (res.data or []) if r.get("grammar_id")
        )
        return dict(counts)
    except Exception:
        return {}


@router.get("/tags", response_model=List[str])
def list_grammar_tags(
    user: Optional[dict] = Depends(require_module_access("ko_grammar_dict")),
):
    res = supabase.table("ko_grammar_dictionary").select("tags").execute()
    tag_set = set()
    for row in (res.data or []):
        for t in (row.get("tags") or []):
            cleaned = str(t).strip()
            if cleaned:
                tag_set.add(cleaned)
    return sorted(tag_set)


@router.get("/items", response_model=PaginatedGrammarResponse)
def list_grammar(
    q: Optional[str] = Query(None, description="문법 패턴 또는 인도네시아어 의미 검색"),
    level: Optional[str] = Query(None, description="난이도 필터"),
    tag: Optional[str] = Query(None, description="태그 검색"),
    page: int = Query(1, ge=1, description="페이지 번호"),
    page_size: int = Query(15, ge=1, le=200, description="페이지당 항목 수"),
    user: Optional[dict] = Depends(require_module_access("ko_grammar_dict")),
):
    query = (
        supabase.table("ko_grammar_dictionary")
        .select("*", count="exact")
        .order("pattern", desc=False)
    )

    if level and level.strip():
        query = query.eq("level", level.strip())

    if q and q.strip():
        kw = q.strip()
        query = query.or_(
            f"pattern.ilike.%{kw}%,meaning_id.ilike.%{kw}%,usage_rule.ilike.%{kw}%"
        )

    if tag and tag.strip():
        query = query.contains("tags", [tag.strip()])

    start = (page - 1) * page_size
    end = start + page_size - 1

    res = query.range(start, end).execute()
    items = res.data or []
    total = res.count if res.count is not None else len(items)
    total_pages = max(1, math.ceil(total / page_size))

    quiz_counts = _get_quiz_count_map()
    for item in items:
        item["conjugation_rules"] = item.get("conjugation_rules") or []
        item["quiz_count"] = quiz_counts.get(str(item["id"]), 0)

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


@router.post("/items", response_model=GrammarResponse)
def create_grammar(
    req: GrammarCreateRequest,
    admin: dict = Depends(require_admin),
):
    clean_conj = [
        c.model_dump()
        for c in req.conjugation_rules
        if c.condition.strip() or c.rule.strip()
    ]
    payload = {
        "pattern": req.pattern.strip(),
        "meaning_id": req.meaning_id.strip(),
        "usage_rule": req.usage_rule.strip(),
        "level": req.level.strip() or "초급",
        "conjugation_rules": clean_conj,
        "examples": [ex.model_dump() for ex in req.examples],
        "tags": [t.strip() for t in req.tags if t.strip()],
    }
    try:
        res = supabase.table("ko_grammar_dictionary").insert(payload).execute()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"문법 등록 실패: {str(e)}")

    if not res.data:
        raise HTTPException(status_code=500, detail="문법 등록에 실패했습니다.")
    row = res.data[0]
    row["conjugation_rules"] = row.get("conjugation_rules") or []
    row["quiz_count"] = 0
    return row


@router.put("/items/{grammar_uuid}", response_model=GrammarResponse)
def update_grammar(
    grammar_uuid: str,
    req: GrammarCreateRequest,
    admin: dict = Depends(require_admin),
):
    clean_conj = [
        c.model_dump()
        for c in req.conjugation_rules
        if c.condition.strip() or c.rule.strip()
    ]
    payload = {
        "pattern": req.pattern.strip(),
        "meaning_id": req.meaning_id.strip(),
        "usage_rule": req.usage_rule.strip(),
        "level": req.level.strip() or "초급",
        "conjugation_rules": clean_conj,
        "examples": [ex.model_dump() for ex in req.examples],
        "tags": [t.strip() for t in req.tags if t.strip()],
    }
    try:
        res = (
            supabase.table("ko_grammar_dictionary")
            .update(payload)
            .eq("id", grammar_uuid)
            .execute()
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"문법 수정 실패: {str(e)}")

    if not res.data:
        raise HTTPException(status_code=404, detail="수정할 문법 항목을 찾을 수 없습니다.")
    row = res.data[0]
    row["conjugation_rules"] = row.get("conjugation_rules") or []
    row["quiz_count"] = _get_quiz_count_map().get(str(row["id"]), 0)
    return row


@router.delete("/items/{grammar_uuid}")
def delete_grammar(
    grammar_uuid: str,
    admin: dict = Depends(require_admin),
):
    supabase.table("ko_grammar_dictionary").delete().eq("id", grammar_uuid).execute()
    return {"message": "문법 항목이 삭제되었습니다."}