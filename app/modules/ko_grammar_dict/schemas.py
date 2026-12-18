from typing import List, Optional
from pydantic import BaseModel


class GrammarExample(BaseModel):
    ko: str
    id: str


class GrammarConjugationRule(BaseModel):
    condition: str
    rule: str
    example: str = ""


class GrammarCreateRequest(BaseModel):
    pattern: str
    meaning_id: str
    usage_rule: str = ""
    level: str = "초급"
    conjugation_rules: List[GrammarConjugationRule] = []
    examples: List[GrammarExample] = []
    tags: List[str] = []


class GrammarResponse(BaseModel):
    id: str
    pattern: str
    meaning_id: str
    usage_rule: str = ""
    level: str = "초급"
    conjugation_rules: List[dict] = []
    examples: List[dict] = []
    tags: List[str] = []
    quiz_count: int = 0
    created_at: Optional[str] = None


class PaginatedGrammarResponse(BaseModel):
    items: List[GrammarResponse]
    total: int
    page: int
    page_size: int
    total_pages: int