from typing import List, Optional
from pydantic import BaseModel, Field


class RoleConfig(BaseModel):
    name: str
    gender: str = "female"  # "male" | "female"
    voice_name: Optional[str] = None
    pitch: float = 1.0
    rate: float = 1.0


class ConversationLineIn(BaseModel):
    line_order: int
    speaker_name: str
    text_ko: str
    text_id: Optional[str] = ""


class ConversationGroupCreate(BaseModel):
    title: str
    title_id: Optional[str] = None
    level: str = "초급"
    description: Optional[str] = ""
    sort_order: int = 0


class ConversationDialogueCreate(BaseModel):
    group_id: Optional[str] = None
    title: str
    title_id: Optional[str] = None
    level: str = "초급"
    tags: List[str] = Field(default_factory=list)
    roles: List[RoleConfig] = Field(default_factory=list)
    lines: List[ConversationLineIn] = Field(default_factory=list)