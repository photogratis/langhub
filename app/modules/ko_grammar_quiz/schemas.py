from typing import List, Optional
from pydantic import BaseModel


class GrammarQuizCreateRequest(BaseModel):
    grammar_id: Optional[str] = None
    question_sentence: str
    options: List[str] = []
    correct_answer: str
    translation_id: str = ""
    explanation: str = ""
    level: str = "초급"


class GrammarQuizGenerateRequest(BaseModel):
    grammar_id: Optional[str] = None
    tags: List[str] = []
    tag_match_mode: str = "ANY"  # ANY (하나라도 포함) | ALL (모두 포함)
    level: Optional[str] = None
    question_count: int = 10
    time_limit_seconds: int = 300


class GrammarQuizRetryRequest(BaseModel):
    attempt_id: Optional[str] = None
    quiz_ids: List[str] = []
    retry_mode: str = "RETRY_WRONG"
    series_id: Optional[str] = None
    round_no: Optional[int] = None
    quiz_title: Optional[str] = None
    time_limit_seconds: Optional[int] = None


class GrammarQuizAnswerItem(BaseModel):
    question_no: int
    quiz_id: str
    selected_answer: Optional[str] = None


class GrammarQuizGradeRequest(BaseModel):
    quiz_title: str = "문법 실전 시험"
    series_id: Optional[str] = None
    round_no: int = 1
    attempt_mode: str = "NEW"
    time_limit_seconds: int = 300
    elapsed_seconds: int = 0
    answers: List[GrammarQuizAnswerItem] = []