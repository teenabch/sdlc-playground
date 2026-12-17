"""The CRM's request and reply models, and the messages for fields that fail their checks.

Beyond the required fields, the only checks are the ones R1.3 lists: whole, non-negative
values, probabilities from 0 to 100, and http or https websites (R12).

A 422 reply is {"detail": "...", "errors": {field: message}}, worded as in spec D2.4.
Times go out in UTC with a Z, because SQLite stores them without a zone (plan risk 10).
"""

import re
from datetime import UTC, date, datetime
from typing import Annotated
from urllib.parse import urlsplit

from fastapi.exceptions import RequestValidationError
from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, PlainSerializer

from accountable.crm.tables import ActivityType, StageKey, Status

# Messages for a field that's missing or the wrong type. A validator's own message wins.
FIELD_MESSAGES = {
    "name": "Enter a name.",
    "description": "Enter a description.",
    "organization_id": "Choose an organization.",
    "main_contact_id": "Choose a contact, or leave it as None.",
    "contact_id": "Choose a contact or a deal.",
    "deal_id": "Choose a contact or a deal.",
    "stage": "Choose a stage.",
    "status": "Choose a status.",
    "type": "Choose note, call or email.",
    "value": "Enter a value of zero or more, in whole dollars.",
    "probability": "Enter a probability from 0 to 100.",
    "close_date": "Enter a close date.",
    "occurred_at": "Enter when it happened.",
    "follow_up_date": "Enter a follow-up date, or leave it blank.",
    "follow_up_done": "Choose whether the follow-up is done.",
    "website": "Enter a website address starting with http:// or https://.",
}
CHECK_FIELDS = "Check the fields marked."


class FieldErrors(Exception):
    """Raised by a route for checks that need the database, such as a link that must exist."""

    def __init__(self, errors: dict[str, str]):
        super().__init__(errors)
        self.errors = errors


def field_errors(exc: RequestValidationError) -> dict[str, str] | None:
    """Field messages for a validation error, or None if the body itself is wrong."""
    errors: dict[str, str] = {}
    for error in exc.errors():
        if error["type"] == "json_invalid":
            return None
        location = error.get("loc", ())
        if len(location) < 2 or location[0] != "body":
            if location and location[0] == "body":
                return None
            continue
        field = str(location[1])
        if field in errors:
            continue
        if error["type"] == "value_error":
            errors[field] = str(error["ctx"]["error"])
        else:
            errors[field] = FIELD_MESSAGES.get(field, "Check this value.")
    return errors


def error_body(errors: dict[str, str]) -> dict:
    return {"detail": CHECK_FIELDS, "errors": errors}


# Field types


def _blank_to_none(value):
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


def _required_text(message: str):
    def check(value):
        if not isinstance(value, str) or not value.strip():
            raise ValueError(message)
        return value.strip()

    return check


def _not_null(field: str) -> BeforeValidator:
    """Refuses a null sent for a field that can be left out of an update but can't be blank.

    A field left out keeps its default of None without being checked, so this runs only
    on a value the request actually sent.

    Args:
        field: the field's name, for its message.

    Returns:
        The validator.
    """

    def check(value):
        if value is None:
            raise ValueError(FIELD_MESSAGES[field])
        return value

    return BeforeValidator(check)


SCHEME = re.compile(r"^([a-zA-Z][a-zA-Z0-9+.-]*):(.*)$", re.DOTALL)


def normalize_website(value: str | None) -> str | None:
    """Adds https:// when there's no scheme, and refuses anything but http and https."""
    if value is None:
        return None
    message = FIELD_MESSAGES["website"]
    if any(c.isspace() for c in value):
        raise ValueError(message)
    match = SCHEME.match(value)
    # "example.com:8080" is a host and port, not a scheme.
    has_scheme = match is not None and not match.group(2)[:1].isdigit()
    if has_scheme:
        if match.group(1).lower() not in ("http", "https") or not match.group(2).startswith("//"):
            raise ValueError(message)
    else:
        value = f"https://{value}"
    parts = urlsplit(value)
    if parts.scheme.lower() not in ("http", "https") or not parts.hostname:
        raise ValueError(message)
    return value


OptionalText = Annotated[str | None, BeforeValidator(_blank_to_none)]
Name = Annotated[str, BeforeValidator(_required_text(FIELD_MESSAGES["name"]))]
Description = Annotated[str, BeforeValidator(_required_text(FIELD_MESSAGES["description"]))]
Website = Annotated[str | None, BeforeValidator(_blank_to_none), AfterValidator(normalize_website)]
Value = Annotated[int, Field(ge=0)]
Probability = Annotated[int, Field(ge=0, le=100)]


def _to_utc(value: datetime) -> datetime:
    """A time from the browser, as stored: UTC without a zone. A time without a zone is UTC."""
    if value.tzinfo is not None:
        value = value.astimezone(UTC).replace(tzinfo=None)
    return value


def _utc_text(value: datetime) -> str:
    return value.replace(tzinfo=None, microsecond=0).isoformat() + "Z"


TimeIn = Annotated[datetime, AfterValidator(_to_utc)]
TimeOut = Annotated[datetime, PlainSerializer(_utc_text, return_type=str)]


class Request(BaseModel):
    model_config = ConfigDict(extra="ignore")


# Organizations


class OrganizationCreate(Request):
    name: Name
    website: Website = None
    industry: OptionalText = None
    notes: OptionalText = None


class OrganizationUpdate(Request):
    name: Annotated[Name | None, _not_null("name")] = None
    website: Website = None
    industry: OptionalText = None
    notes: OptionalText = None


# Contacts


class ContactCreate(Request):
    name: Name
    email: OptionalText = None
    phone: OptionalText = None
    job_title: OptionalText = None
    status: Status = "lead"
    organization_id: int | None = None


class ContactUpdate(Request):
    name: Annotated[Name | None, _not_null("name")] = None
    email: OptionalText = None
    phone: OptionalText = None
    job_title: OptionalText = None
    status: Annotated[Status | None, _not_null("status")] = None
    organization_id: int | None = None


# Deals


class DealCreate(Request):
    name: Name
    organization_id: int
    main_contact_id: int | None = None
    stage: StageKey
    value: Value
    probability: Probability | None = None
    close_date: date


class DealUpdate(Request):
    name: Annotated[Name | None, _not_null("name")] = None
    organization_id: int | None = None
    main_contact_id: int | None = None
    stage: Annotated[StageKey | None, _not_null("stage")] = None
    value: Annotated[Value | None, _not_null("value")] = None
    probability: Probability | None = None
    close_date: Annotated[date | None, _not_null("close_date")] = None


# Activities


class ActivityCreate(Request):
    type: ActivityType = "note"
    description: Description
    occurred_at: TimeIn | None = None
    follow_up_date: date | None = None
    follow_up_done: bool = False
    contact_id: int | None = None
    deal_id: int | None = None


class ActivityUpdate(Request):
    type: Annotated[ActivityType | None, _not_null("type")] = None
    description: Annotated[Description | None, _not_null("description")] = None
    occurred_at: Annotated[TimeIn | None, _not_null("occurred_at")] = None
    follow_up_date: date | None = None
    follow_up_done: Annotated[bool | None, _not_null("follow_up_done")] = None
    # Sent only to be refused: an activity's contact or deal can't change (R1.1).
    contact_id: int | None = None
    deal_id: int | None = None


def sent_fields(model: BaseModel, not_null: tuple[str, ...] = ()) -> dict:
    """The fields the request actually sent. A field in not_null can't be sent as null."""
    values = {name: getattr(model, name) for name in model.model_fields_set}
    errors = {name: FIELD_MESSAGES[name] for name in not_null if name in values and values[name] is None}
    if errors:
        raise FieldErrors(errors)
    return values


# Replies


class Reply(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Ref(Reply):
    id: int
    name: str


class Organization(Reply):
    id: int
    name: str
    website: str | None
    industry: str | None
    notes: str | None
    created_at: TimeOut
    updated_at: TimeOut


class OrganizationRow(Organization):
    contact_count: int
    open_deal_count: int
    open_value: int


class Contact(Reply):
    id: int
    name: str
    email: str | None
    phone: str | None
    job_title: str | None
    status: str
    organization_id: int | None
    organization_name: str | None
    created_at: TimeOut
    updated_at: TimeOut


class Deal(Reply):
    id: int
    name: str
    stage: str
    value: int
    probability: int
    expected_revenue: int
    close_date: date
    is_late: bool
    position: float
    organization_id: int | None
    organization_name: str | None
    main_contact_id: int | None
    main_contact_name: str | None
    created_at: TimeOut
    updated_at: TimeOut


class DealSaved(Deal):
    """A saved deal, and the main contact a move to Won made a customer, if any."""

    new_customer: Ref | None = None


class OrganizationDetail(Organization):
    contacts: list[Contact]
    deals: list[Deal]


class ContactDetail(Contact):
    deals: list[Deal]


class Activity(Reply):
    id: int
    type: str
    description: str
    occurred_at: TimeOut
    follow_up_date: date | None
    follow_up_done: bool
    contact_id: int | None
    deal_id: int | None
    created_at: TimeOut
    updated_at: TimeOut
