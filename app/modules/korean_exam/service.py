import random
import re
import uuid
from typing import Dict, List, Optional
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


def _format_question_for_client(
    q: dict,
    display_no: int,
    points_override_map: Optional[Dict[str, int]] = None,
) -> dict:
    qid = str(q["id"])
    choices = list(q.get("choices") or [])
    if q.get("question_type") == "MCQ" and q.get("shuffle_choices", True) and len(choices) > 1:
        random.shuffle(choices)

    pts = (
        points_override_map[qid]
        if points_override_map and qid in points_override_map
        else int(q.get("points") or 10)
    )

    return {
        "question_id": qid,
        "display_no": display_no,
        "group_id": q.get("group_id"),
        "question_type": q.get("question_type", "MCQ"),
        "level": q.get("level", "초급"),
        "category": q.get("category", "읽기"),
        "points": pts,
        "prompt_text": q.get("prompt_text", ""),
        "passage_text": q.get("passage_text", ""),
        "image_url": q.get("image_url", ""),
        "audio_url": q.get("audio_url", ""),
        "tts_text": q.get("tts_text", ""),
        "choices": [
            {
                "id": str(c.get("id", "")),
                "text": c.get("text", ""),
                "image_url": c.get("image_url", ""),
                "audio_url": c.get("audio_url", ""),
                "tts_text": c.get("tts_text", ""),
            }
            for c in choices
        ],
    }


def _build_exam_sections_from_questions(
    questions: List[dict],
    group_map: Dict[str, dict],
    points_override_map: Optional[Dict[str, int]] = None,
    preserve_exact_order: bool = False,
) -> list:
    group_counts: Dict[str, int] = {}
    for q in questions:
        gid = str(q.get("group_id") or "").strip()
        if gid and gid in group_map:
            group_counts[gid] = group_counts.get(gid, 0) + 1

    sections = []
    display_no = 1

    if preserve_exact_order:
        idx = 0
        while idx < len(questions):
            q = questions[idx]
            gid = str(q.get("group_id") or "").strip()
            if gid and gid in group_map and group_counts.get(gid, 0) >= 2:
                grp_qs = [q]
                idx += 1
                while idx < len(questions) and str(questions[idx].get("group_id") or "").strip() == gid:
                    grp_qs.append(questions[idx])
                    idx += 1

                if len(grp_qs) >= 2:
                    start_no = display_no
                    formatted = []
                    for item in grp_qs:
                        formatted.append(_format_question_for_client(item, display_no, points_override_map))
                        display_no += 1
                    end_no = display_no - 1
                    sections.append(
                        {
                            "section_type": "GROUP",
                            "range_label": f"{start_no}~{end_no}번",
                            "group_info": group_map[gid],
                            "questions": formatted,
                        }
                    )
                else:
                    formatted = [_format_question_for_client(grp_qs[0], display_no, points_override_map)]
                    display_no += 1
                    sections.append(
                        {
                            "section_type": "SINGLE",
                            "range_label": f"{display_no - 1}번",
                            "group_info": None,
                            "questions": formatted,
                        }
                    )
            else:
                formatted = [_format_question_for_client(q, display_no, points_override_map)]
                display_no += 1
                sections.append(
                    {
                        "section_type": "SINGLE",
                        "range_label": f"{display_no - 1}번",
                        "group_info": None,
                        "questions": formatted,
                    }
                )
                idx += 1
        return sections

    grouped_seen = set()
    for q in questions:
        gid = str(q.get("group_id") or "").strip()
        if gid and gid in group_map and group_counts.get(gid, 0) >= 2:
            if gid in grouped_seen:
                continue
            grouped_seen.add(gid)
            grp_qs = [item for item in questions if str(item.get("group_id") or "").strip() == gid]
            start_no = display_no
            formatted = []
            for item in grp_qs:
                formatted.append(_format_question_for_client(item, display_no, points_override_map))
                display_no += 1
            end_no = display_no - 1
            sections.append(
                {
                    "section_type": "GROUP",
                    "range_label": f"{start_no}~{end_no}번",
                    "group_info": group_map[gid],
                    "questions": formatted,
                }
            )
        else:
            formatted = [_format_question_for_client(q, display_no, points_override_map)]
            display_no += 1
            sections.append(
                {
                    "section_type": "SINGLE",
                    "range_label": f"{display_no - 1}번",
                    "group_info": None,
                    "questions": formatted,
                }
            )
    return sections


def generate_exam_from_paper(paper_id: str) -> dict:
    p_res = supabase.table("exam_papers").select("*").eq("id", paper_id).execute()
    if not p_res.data:
        raise HTTPException(status_code=404, detail="해당 시험지를 찾을 수 없습니다.")

    paper = p_res.data[0]
    items = sorted(paper.get("items") or [], key=lambda x: x.get("order_no", 1))
    if not items:
        raise HTTPException(status_code=400, detail="시험지에 포함된 문항이 없습니다.")

    q_ids = [str(item["question_id"]) for item in items]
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
    points_map = {str(d["question_id"]): int(d.get("points") or d.get("max_points") or 10) for d in target_details}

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

    sorted_answers = sorted(req.answers, key=lambda a: a.display_no)
    detail_results = []
    earned_points = 0
    total_points = 0
    correct_count = 0

    for ans in sorted_answers:
        q = q_map.get(str(ans.question_id))
        if not q:
            continue

        max_pts = int(ans.points if ans.points is not None else (q.get("points") or 10))
        total_points += max_pts
        q_type = q.get("question_type", "MCQ")
        is_correct = False
        user_answer_label = "(미응답)"
        correct_answer_label = ""

        if q_type == "MCQ":
            choices = q.get("choices") or []
            choice_map = {str(c.get("id")): c.get("text") or f"보기 {c.get('id')}" for c in choices}
            correct_cid = str(q.get("correct_choice_id") or "")
            correct_answer_label = choice_map.get(correct_cid, correct_cid)

            if ans.selected_choice_id:
                sel_id = str(ans.selected_choice_id)
                user_answer_label = choice_map.get(sel_id, sel_id)
                if sel_id == correct_cid:
                    is_correct = True
        else:
            short_list = q.get("correct_short_answers") or []
            correct_answer_label = ", ".join(short_list)
            raw_user = (ans.short_answer_text or "").strip()
            if raw_user:
                user_answer_label = raw_user
                norm_user = _norm_answer(raw_user)
                if any(_norm_answer(ca) == norm_user for ca in short_list):
                    is_correct = True

        got_pts = max_pts if is_correct else 0
        if is_correct:
            correct_count += 1
            earned_points += got_pts

        detail_results.append(
            {
                "question_id": str(ans.question_id),
                "display_no": ans.display_no,
                "points": max_pts,
                "max_points": max_pts,
                "earned_points": got_pts,
                "is_correct": is_correct,
                "prompt_text": q.get("prompt_text", ""),
                "user_answer": user_answer_label,
                "correct_answer": correct_answer_label,
                "explanation": q.get("explanation", ""),
            }
        )

    total_q = len(detail_results)
    wrong_count = total_q - correct_count
    score = round((earned_points / total_points) * 100) if total_points > 0 else 0

    is_saved = False
    attempt_id = None
    series_id = req.series_id
    round_no = 1
    reward_tx = None

    if user:
        uid = str(user["id"])
        if not series_id:
            series_id = str(uuid.uuid4())
            round_no = 1
        else:
            prev = (
                supabase.table("exam_attempts")
                .select("round_no")
                .eq("series_id", series_id)
                .eq("user_id", uid)
                .execute()
                .data
                or []
            )
            round_no = max([int(r.get("round_no") or 1) for r in prev] + [0]) + 1

        payload = {
            "user_id": uid,
            "exam_title": req.exam_title,
            "series_id": series_id,
            "round_no": round_no,
            "attempt_mode": req.attempt_mode or "NEW",
            "time_limit_seconds": req.time_limit_seconds,
            "total_questions": total_q,
            "correct_count": correct_count,
            "wrong_count": wrong_count,
            "earned_points": earned_points,
            "total_points": total_points,
            "score": score,
            "elapsed_seconds": req.elapsed_seconds,
            "detail_results": detail_results,
        }
        ins = supabase.table("exam_attempts").insert(payload).execute()
        if ins.data:
            is_saved = True
            attempt_id = ins.data[0]["id"]

        if (req.attempt_mode or "NEW") == "NEW" and score >= 60:
            reward_tx = reward_module_completion(
                user=user,
                module_id="korean_exam",
                description=f"한국어 시험 합격 보상 ({score}점): {req.exam_title}",
                action_key="EXAM_PASS",
                ref_id=str(attempt_id or series_id),
            )

    return {
        "exam_title": req.exam_title,
        "total_questions": total_q,
        "correct_count": correct_count,
        "wrong_count": wrong_count,
        "earned_points": earned_points,
        "total_points": total_points,
        "score": score,
        "elapsed_seconds": req.elapsed_seconds,
        "is_saved": is_saved,
        "attempt_id": attempt_id,
        "series_id": series_id,
        "round_no": round_no,
        "attempt_mode": req.attempt_mode or "NEW",
        "reward_transaction": reward_tx,
        "detail_results": detail_results,
    }