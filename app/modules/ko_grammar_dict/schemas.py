from pydantic import BaseModel, Field
from typing import List, Optional


class GrammarExample(BaseModel):
    ko: str
    id: str


class GrammarCreateRequest(BaseModel):
    pattern: str = Field(..., min_length=1, description="문법 패턴 (예: -아/어서, -(으)려고)")
    meaning_id: str = Field(..., min_length=1, description="인도네시아어 의미/설명")
    usage_rule: str = Field("", description="결합 규칙 (예: 동사/형용사 어간 뒤)")
    level: str = Field("초급", description="난이도 (초급/중급/고급)")
    examples: List[GrammarExample] = Field(default_factory=list, description="예문 목록")
    tags: List[str] = Field(default_factory=list, description="태그 목록")


class GrammarResponse(BaseModel):
    id: str
    pattern: str
    meaning_id: str
    usage_rule: str = ""
    level: str = "초급"
    examples: List[dict] = []
    tags: List[str] = []
    created_at: Optional[str] = None


class PaginatedGrammarResponse(BaseModel):
    items: List[GrammarResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


# =========================================================
# 문법 시험(퀴즈) 스키마
# =========================================================
class GrammarQuizCreateRequest(BaseModel):
    grammar_id: Optional[str] = Field(None, description="연결할 문법 항목 UUID")
    question_sentence: str = Field(..., min_length=2, description="예: 학교(에/에서) 공부해요.")
    options: List[str] = Field(default_factory=list, description="비워두면 문장 내 (A/B) 괄호에서 자동 추출")
    correct_answer: str = Field(..., min_length=1, description="정답 텍스트 (예: 에서)")
    translation_id: str = Field("", description="인도네시아어 번역")
    explanation: str = Field("", description="문법 비교 해설")
    level: str = Field("초급", description="초급 | 중급 | 고급")


class GrammarQuizGenerateRequest(BaseModel):
    question_count: int = Field(10, ge=1, le=50)
    time_limit_seconds: int = Field(180, ge=10, le=3600)
    level: Optional[str] = Field(None, description="초급 | 중급 | 고급 (비우면 전체)")
    grammar_id: Optional[str] = Field(None, description="특정 문법만 집중 시험 시 UUID")


class GrammarQuizRetryRequest(BaseModel):
    attempt_id: Optional[str] = Field(None, description="저장된 이전 이력 ID (로그인 회원용)")
    quiz_ids: List[str] = Field(default_factory=list, description="직접 전달할 문항 UUID 목록 (비로그인용 포함)")
    series_id: Optional[str] = Field(None)
    quiz_title: Optional[str] = Field(None)
    retry_mode: str = Field("RETRY_WRONG", description="RETRY_WRONG | RETRY_ALL")
    round_no: int = Field(2, ge=2, description="다음 회차 번호")
    time_limit_seconds: Optional[int] = Field(None, ge=10, le=3600)


class GrammarQuizAnswerItem(BaseModel):
    quiz_id: str
    question_no: int
    selected_answer: Optional[str] = None


class GrammarQuizGradeRequest(BaseModel):
    quiz_title: str = Field("문법 실전 시험")
    elapsed_seconds: int = Field(0, ge=0)
    time_limit_seconds: int = Field(300, ge=0)
    series_id: Optional[str] = Field(None)
    round_no: int = Field(1, ge=1)
    attempt_mode: str = Field("NEW", description="NEW | RETRY_WRONG | RETRY_ALL")
    answers: List[GrammarQuizAnswerItem]