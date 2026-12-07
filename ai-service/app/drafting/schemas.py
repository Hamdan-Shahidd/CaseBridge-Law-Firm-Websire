from typing import Literal

from pydantic import BaseModel, Field

from app.schemas import UsageOut, Wire

TemplateName = Literal["legal_notice", "affidavit", "wakalatnama", "fee_agreement"]


class DraftContext(Wire):
    """Facts from the case record. Anything left empty is written as `[to be confirmed]`."""

    firm_name: str = Field(default="", max_length=120)
    firm_address: str = Field(default="", max_length=300)
    case_number: str = Field(default="", max_length=60)
    case_title: str = Field(default="", max_length=300)
    case_type: str = Field(default="", max_length=100)
    court: str = Field(default="", max_length=200)
    client_name: str = Field(default="", max_length=120)
    client_address: str = Field(default="", max_length=300)
    opposing_parties: list[str] = Field(default_factory=lambda: [], max_length=20)
    lawyer_name: str = Field(default="", max_length=120)
    summary: str = Field(default="", max_length=4000)
    today: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class DraftRequest(Wire):
    template: TemplateName
    context: DraftContext


class Section(Wire):
    heading: str
    paragraphs: list[str]


class DraftResponse(Wire):
    sections: list[Section]
    needs_review: Literal[True] = True
    # written: the model wrote the free parts. skipped: not allowed to send case facts.
    # none: the template has no free parts. failed: the model did not answer.
    ai_text: Literal["written", "skipped", "none", "failed"]
    placeholders: int
    usage: UsageOut


class NoticeText(BaseModel):
    facts: str = Field(description="Numbered paragraphs of facts, from the case summary only.")
    demand: str = Field(description="What the sender asks the recipient to do, from the summary.")


class AffidavitText(BaseModel):
    statements: list[str] = Field(description="Short factual statements, one per item.")
