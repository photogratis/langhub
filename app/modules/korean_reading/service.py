import re
from difflib import SequenceMatcher
from typing import Dict, List, Tuple


def compute_passage_stats(content: str) -> Tuple[int, int]:
    """지문의 공백 제외 음절 수와 어절 수를 계산합니다."""
    cleaned = (content or "").strip()
    if not cleaned:
        return 0, 0
    char_count = len(re.sub(r"\s+", "", cleaned))
    word_count = len(cleaned.split())
    return char_count, word_count


def _normalize_token(token: str) -> str:
    """문장부호를 제거하고 한글/영문/숫자만 남겨 비교용 토큰을 만듭니다."""
    return re.sub(r"[^가-힣a-zA-Z0-9]", "", token or "").lower()


def evaluate_reading_accuracy(
    target_text: str, recognized_text: str
) -> Tuple[float, List[Dict[str, str]]]:
    """원문 지문과 음성 인식 결과를 어절 단위로 비교하여 정확도(%)와 토큰별 판정을 반환합니다."""
    raw_target_words = (target_text or "").strip().split()
    if not raw_target_words:
        return 0.0, []

    target_norm = [_normalize_token(w) for w in raw_target_words]
    rec_norm = [
        _normalize_token(w)
        for w in (recognized_text or "").strip().split()
        if _normalize_token(w)
    ]

    if not rec_norm:
        return 0.0, [{"word": w, "status": "miss"} for w in raw_target_words]

    matcher = SequenceMatcher(None, target_norm, rec_norm)
    matched_indices = set()
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for idx in range(i1, i2):
                matched_indices.add(idx)

    diff_tokens: List[Dict[str, str]] = []
    valid_total = 0
    valid_matched = 0

    for idx, orig_word in enumerate(raw_target_words):
        norm_w = target_norm[idx]
        if not norm_w:
            diff_tokens.append({"word": orig_word, "status": "ok"})
            continue

        valid_total += 1
        if idx in matched_indices:
            valid_matched += 1
            diff_tokens.append({"word": orig_word, "status": "ok"})
        else:
            diff_tokens.append({"word": orig_word, "status": "miss"})

    if valid_total == 0:
        return 100.0, diff_tokens

    accuracy = round((valid_matched / valid_total) * 100, 1)
    return accuracy, diff_tokens