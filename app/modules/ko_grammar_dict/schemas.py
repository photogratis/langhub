from typing import List, Optional
from pydantic import BaseModel


class GrammarExample(BaseModel):
    ko: str
    id: str


class GrammarCreateRequest(BaseModel):
    pattern: str
    meaning_id: str
    usage_rule: str = ""
    level: str = "초급"
    examples: List[GrammarExample] = []
    tags: List[str] = []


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