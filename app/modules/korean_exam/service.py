import random
import re
import uuid
from typing import List, Dict, Optional
from fastapi import HTTPException
from app.core.database import supabase
from app.core.points import reward_module_completion
from app.modules.korean_exam.schemas import (
    ExamGenerateRequest,
    ExamRetryRequest,
    ExamSubmitRequest,
)


def _norm_answer(text: str) -> str:
    cleaned = re.sub(r"[.?!~]+$", "", (text or "").strip())
    return re.sub(r"\s+", "", cleaned).lower()


def _build_exam_sections_from_questions(
    questions: List[dict],
    group_map: Dict[str, dict],
    points_override_map: Optional[Dict[str, int]] = None,
    preserve_exact_order: bool = False,
) -> list:
    """
    문항 리스트를 그룹 단위로 묶되, 같은 그룹 문항이 2개 이상 함께 출제될 때만 GROUP 섹션으로 묶고
    1문항만 단독으로 출제될 경우(예: 오답 재시험 등)에는 SINGLE 섹션으로 처리합니다.
    """
    group_counts: Dict[str, int] = {}
    for q in questions:
        gid = str(q.get("group_id") or "").strip()
        if gid and gid in group_map:
            group_counts[gid] = group_counts.get(gid, 0) + 1

    units: List[dict] = []
    seen_groups: Dict[str, dict] = {}

    for q in questions:
        qid = str(q["id"])
        gid = str(q.get("group_id") or "").strip()
        pts = (
            points_override_map.get(qid, int(q.get("points") or 10))
            if points_override_map
            else int(q.get("points") or 10)
        )

        choices = list(q.get("choices") or [])
        if q.get("question_type") == "MCQ" and q.get("shuffle_choices", True) and len(choices) > 1:
            random.shuffle(choices)

        q_payload = {
            "question_id": qid,
            "question_type": q.get("question_type", "MCQ"),
            "level": q.get("level", ""),
            "category": q.get("category", ""),
            "points": pts,
            "prompt_text": q.get("prompt_text", ""),
            "passage_text": q.get("passage_text", ""),
            "image_url": q.get("image_url", ""),
            "audio_url": q.get("audio_url", ""),
            "tts_text": q.get("tts_text", ""),
            "choices": choices,
            "group_order": int(q.get("group_order") or 1),
        }

        if gid and gid in group_map and group_counts.get(gid, 0) >= 2:
            if gid not in seen_groups:
                grp = group_map[gid]
                unit = {
                    "section_type": "GROUP",
                    "group_info": {
                        "id": gid,
                        "title": grp.get("title", ""),
                        "instruction": grp.get("instruction", ""),
                        "passage_text": grp.get("passage_text", ""),
                        "image_url": grp.get("image_url", ""),
                        "audio_url": grp.get("audio_url", ""),
                        "tts_text": grp.get("tts_text", ""),
                    },
                    "questions": [q_payload],
                }
                seen_groups[gid] = unit
                units.append(unit)
            else:
                seen_groups[gid]["questions"].append(q_payload)
        else:
            # 단독 출제 시 그룹의 오디오/TTS/지문이 개별 문항에 없으면 보조 상속
            if gid and gid in group_map:
                grp = group_map[gid]
                if not q_payload["passage_text"] and grp.get("passage_text"):
                    q_payload["passage_text"] = grp["passage_text"]
                if not q_payload["image_url"] and grp.get("image_url"):
                    q_payload["image_url"] = grp["image_url"]
                if not q_payload["audio_url"] and grp.get("audio_url"):
                    q_payload["audio_url"] = grp["audio_url"]
                if not q_payload["tts_text"] and grp.get("tts_text"):
                    q_payload["tts_text"] = grp["tts_text"]

            units.append({
                "section_type": "SINGLE",
                "group_info": None,
                "questions": [q_payload],
            })

    if not preserve_exact_order:
        for u in units:
            if u["section_type"] == "GROUP":
                u["questions"].sort(key=lambda x: x.get("group_order", 1))

    display_no = 1
    for u in units:
        start_no = display_no
        for q_item in u["questions"]:
            q_item["display_no"] = display_no
            display_no += 1
        end_no = display_no - 1
        if u["section_type"] == "GROUP" and u["group_info"]:
            u["group_info"]["start_no"] = start_no
            u["group_info"]["end_no"] = end_no

    return units


def generate_exam_from_paper(paper_id: str) -> dict:
    p_res = supabase.table("exam_papers").select("*").eq("id", paper_id).execute()
    if not p_res.data:
        raise HTTPException(status_code=404, detail="해당 시험지를 찾을 수 없습니다.")

    paper = p_res.data[0]
    items = sorted(paper.get("items") or [], key=lambda x: x.get("order_no", 1))
    if not items:
        raise HTTPException(status_code=400, detail="시험지에 포함된 문항이 없습니다.")

    q_ids = [item["question_id"] for item in items]
    points_map = {str(item["question_id"]): int(item.get("points", 10)) for item in items}

    q_res = supabase.table("exam_questions").select("*").in_("id", q_ids).execute()
    q_map = {str(q["id"]): q for q in (q_res.data or [])}

    ordered_questions = [q_map[qid] for qid in q_ids if qid in q_map]
    if not ordered_questions:
        raise HTTPException(status_code=404, detail="시험지 문항들이 문제은행에서 삭제되어 응시할 수 없습니다.")

    g_res = supabase.table("exam_question_groups").select("*").execute()
    group_map = {str(g["id"]): g for g in (g_res.data or [])}

    exam_sections = _build_exam_sections_from_questions(
        ordered_questions,
        group_map,
        points_override_map=points_map,
        preserve_exact_order=True,
    )
    total_q = sum(len(s["questions"]) for s in exam_sections)

    return {
        "exam_title": paper["title"],
        "total_questions": total_q,
        "time_limit_seconds": paper.get("time_limit_seconds", 600),
        "series_id": None,
        "attempt_mode": "NEW",
        "next_round_no": 1,
        "sections": exam_sections,
    }


def generate_exam_paper(req: ExamGenerateRequest) -> dict:
    query = supabase.table("exam_questions").select("*")
    if req.level:
        query = query.eq("level", req.level)
    if req.category:
        query = query.eq("category", req.category)
    if req.question_type:
        query = query.eq("question_type", req.question_type)
    if req.tag and req.tag.strip():
        query = query.contains("tags", [req.tag.strip()])

    all_q = query.execute().data or []
    if not all_q:
        raise HTTPException(status_code=404, detail="조건에 맞는 시험 문항이 없습니다.")

    g_res = supabase.table("exam_question_groups").select("*").execute()
    group_map = {str(g["id"]): g for g in (g_res.data or [])}

    by_group: Dict[str, List[dict]] = {}
    singles: List[dict] = []
    for q in all_q:
        gid = str(q.get("group_id") or "").strip()
        if gid and gid in group_map:
            by_group.setdefault(gid, []).append(q)
        else:
            singles.append(q)

    candidate_blocks: List[List[dict]] = []
    for gid, g_questions in by_group.items():
        grp = group_map[gid]
        sample_cnt = int(grp.get("sample_count") or 0)
        sorted_gq = sorted(g_questions, key=lambda x: int(x.get("group_order") or 1))
        if sample_cnt > 0 and len(sorted_gq) > sample_cnt:
            picked = random.sample(sorted_gq, sample_cnt)
            picked.sort(key=lambda x: int(x.get("group_order") or 1))
            candidate_blocks.append(picked)
        else:
            candidate_blocks.append(sorted_gq)

    for s in singles:
        candidate_blocks.append([s])

    random.shuffle(candidate_blocks)

    chosen_questions: List[dict] = []
    for blk in candidate_blocks:
        if len(chosen_questions) + len(blk) <= req.max_questions:
            chosen_questions.extend(blk)
        elif not chosen_questions:
            chosen_questions.extend(blk[: req.max_questions])
            break

    exam_sections = _build_exam_sections_from_questions(chosen_questions, group_map)
    total_q = sum(len(s["questions"]) for s in exam_sections)

    return {
        "exam_title": req.exam_title,
        "total_questions": total_q,
        "time_limit_seconds": req.time_limit_seconds,
        "series_id": None,
        "attempt_mode": "NEW",
        "next_round_no": 1,
        "sections": exam_sections,
    }


def generate_retry_exam_paper(req: ExamRetryRequest, user: Optional[dict]) -> dict:
    if not user:
        raise HTTPException(status_code=401, detail="재시험 기능은 로그인 회원만 이용할 수 있습니다.")

    att_res = (
        supabase.table("exam_attempts")
        .select("*")
        .eq("id", req.attempt_id)
        .eq("user_id", str(user["id"]))
        .execute()
    )
    if not att_res.data:
        raise HTTPException(status_code=404, detail="이전 시험 기록을 찾을 수 없습니다.")

    att = att_res.data[0]
    details = att.get("detail_results") or []
    if req.retry_mode == "RETRY_WRONG":
        target_details = [d for d in details if not d.get("is_correct")]
    else:
        target_details = list(details)

    if not target_details:
        raise HTTPException(status_code=400, detail="다시 풀 문항이 없습니다.")

    q_ids = [str(d["question_id"]) for d in target_details]
    points_map = {str(d["question_id"]): int(d.get("points") or 10) for d in target_details}

    q_res = supabase.table("exam_questions").select("*").in_("id", q_ids).execute()
    q_map = {str(q["id"]): q for q in (q_res.data or [])}
    ordered_q = [q_map[qid] for qid in q_ids if qid in q_map]
    if not ordered_q:
        raise HTTPException(status_code=404, detail="해당 문항들이 문제은행에서 삭제되어 재시험을 볼 수 없습니다.")

    g_res = supabase.table("exam_question_groups").select("*").execute()
    group_map = {str(g["id"]): g for g in (g_res.data or [])}

    series_id = att.get("series_id") or str(att["id"])
    prev_rounds = (
        supabase.table("exam_attempts")
        .select("round_no")
        .eq("series_id", series_id)
        .eq("user_id", str(user["id"]))
        .execute()
        .data
        or []
    )
    max_round = max([int(r.get("round_no") or 1) for r in prev_rounds] + [int(att.get("round_no") or 1)])

    exam_sections = _build_exam_sections_from_questions(
        ordered_q,
        group_map,
        points_override_map=points_map,
        preserve_exact_order=True,
    )
    total_q = sum(len(s["questions"]) for s in exam_sections)

    return {
        "exam_title": att.get("exam_title", "한국어 재시험"),
        "total_questions": total_q,
        "time_limit_seconds": req.time_limit_seconds or att.get("time_limit_seconds") or 600,
        "series_id": series_id,
        "attempt_mode": req.retry_mode,
        "next_round_no": max_round + 1,
        "sections": exam_sections,
    }


def grade_and_save_exam(req: ExamSubmitRequest, user: Optional[dict]) -> dict:
    q_ids = [ans.question_id for ans in req.answers]
    if not q_ids:
        raise HTTPException(status_code=400, detail="제출된 답안이 없습니다.")

    q_res = supabase.table("exam_questions").select("*").in_("id", q_ids).execute()
    q_map = {str(q["id"]): q for q in (q_res.data or [])}

    total_questions = len(req.answers)
    correct_count = 0
    wrong_count = 0
    earned_points = 0
    total_points = 0
    detail_results = []

    for ans in sorted(req.answers, key=lambda x: x.display_no):
        q = q_map.get(str(ans.question_id))
        if not q:
            continue

        pts = int(ans.points) if ans.points is not None else int(q.get("points") or 10)
        total_points += pts
        q_type = q.get("question_type", "MCQ")
        is_correct = False
        user_answer_display = ""
        correct_answer_display = ""

        if q_type == "MCQ":
            choices = q.get("choices") or []
            choice_map = {str(c.get("id")): c.get("text", "") for c in choices}
            correct_cid = str(q.get("correct_choice_id") or "")
            picked_cid = str(ans.selected_choice_id or "")

            is_correct = bool(picked_cid and picked_cid == correct_cid)
            user_answer_display = choice_map.get(picked_cid, "(미응답)")
            correct_answer_display = choice_map.get(correct_cid, correct_cid)
        else:
            valid_answers = q.get("correct_answers") or []
            norm_valids = {_norm_answer(v) for v in valid_answers if v.strip()}
            user_text = (ans.short_answer_text or "").strip()
            is_correct = bool(user_text and _norm_answer(user_text) in norm_valids)
            user_answer_display = user_text or "(미응답)"
            correct_answer_display = ", ".join(valid_answers)

        if is_correct:
            correct_count += 1
            earned_points += pts
        else:
            wrong_count += 1

        detail_results.append({
            "display_no": ans.display_no,
            "question_id": str(ans.question_id),
            "question_type": q_type,
            "prompt_text": q.get("prompt_text", ""),
            "passage_text": q.get("passage_text", ""),
            "points": pts,
            "is_correct": is_correct,
            "user_answer": user_answer_display,
            "correct_answer": correct_answer_display,
            "explanation": q.get("explanation", ""),
        })

    score = round((earned_points / total_points) * 100) if total_points > 0 else 0

    is_saved = False
    attempt_id = None
    series_id = req.series_id
    round_no = 1
    reward_result = None

    if user:
        if series_id:
            prev_rows = (
                supabase.table("exam_attempts")
                .select("round_no")
                .eq("series_id", series_id)
                .eq("user_id", str(user["id"]))
                .execute()
                .data
                or []
            )
            round_no = max([int(r.get("round_no") or 1) for r in prev_rows] + [0]) + 1
        else:
            series_id = str(uuid.uuid4())
            round_no = 1

        insert_payload = {
            "user_id": str(user["id"]),
            "exam_title": req.exam_title,
            "series_id": series_id,
            "round_no": round_no,
            "attempt_mode": req.attempt_mode or "NEW",
            "time_limit_seconds": req.time_limit_seconds,
            "total_questions": total_questions,
            "correct_count": correct_count,
            "wrong_count": wrong_count,
            "earned_points": earned_points,
            "total_points": total_points,
            "score": score,
            "elapsed_seconds": req.elapsed_seconds,
            "detail_results": detail_results,
        }
        ins = supabase.table("exam_attempts").insert(insert_payload).execute()
        if ins.data:
            is_saved = True
            attempt_id = str(ins.data[0]["id"])

        # 신규 본시험(NEW)에서 60점 이상 합격 시 완료 보상 포인트 자동 지급
        if (req.attempt_mode or "NEW") == "NEW" and score >= 60:
            reward_result = reward_module_completion(
                user=user,
                module_id="korean_exam",
                description=f"한국어 시험 합격 보상 ({req.exam_title} · {score}점)",
                action_key="EXAM_PASS",
                ref_id=attempt_id,
            )

    return {
        "exam_title": req.exam_title,
        "attempt_id": attempt_id,
        "series_id": series_id,
        "round_no": round_no,
        "attempt_mode": req.attempt_mode or "NEW",
        "total_questions": total_questions,
        "correct_count": correct_count,
        "wrong_count": wrong_count,
        "earned_points": earned_points,
        "total_points": total_points,
        "score": score,
        "elapsed_seconds": req.elapsed_seconds,
        "time_limit_seconds": req.time_limit_seconds,
        "is_saved": is_saved,
        "reward_transaction": reward_result,
        "detail_results": detail_results,
    }