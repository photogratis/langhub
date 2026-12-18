import random
import re
from typing import List


def extract_options_from_sentence(sentence: str, explicit_options: List[str]) -> List[str]:
    cleaned = [o.strip() for o in (explicit_options or []) if o.strip()]
    if len(cleaned) >= 2:
        return cleaned

    match = re.search(r"\(([^()]+/[^()]+)\)", sentence)
    if match:
        parsed = [part.strip() for part in match.group(1).split("/") if part.strip()]
        if len(parsed) >= 2:
            return parsed
    return cleaned


def format_quiz_questions(rows: List[dict]) -> List[dict]:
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


def grade_quiz_answers(answers: list, quiz_map: dict) -> tuple[list, int]:
    results = []
    correct_count = 0

    for ans in answers:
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

    return results, correct_count