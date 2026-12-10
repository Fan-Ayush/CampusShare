"""Pydantic request/response schemas and validation for the CampusShare API."""

import re
from typing import Optional

from pydantic import BaseModel, ConfigDict, ValidationInfo, field_validator, model_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,32}$")
_SEMESTER_RE = re.compile(r"\d+")

# Only these account types can be created through public registration.
# Admin accounts are intentionally excluded and must be provisioned server-side.
_ALLOWED_ACCOUNT_TYPES = {"Student", "Teacher"}


def _coerce_semester_int(value: object) -> Optional[int]:
    """Convert the frontend's semester text into the DB integer.

    The React form sends values such as ``"Semester 5"``; the existing
    ``users.semester`` column is a SMALLINT, so the number is extracted here.
    """
    if value is None:
        return None
    if isinstance(value, bool):
        raise ValueError("Semester must be a number between 1 and 20.")
    if isinstance(value, int):
        number = value
    else:
        text = str(value).strip()
        if not text:
            return None
        match = _SEMESTER_RE.search(text)
        if not match:
            raise ValueError("Semester must be a number (for example 5 or 'Semester 5').")
        number = int(match.group(0))
    if not 1 <= number <= 20:
        raise ValueError("Semester must be between 1 and 20.")
    return number


class RegisterRequest(BaseModel):
    """Payload sent by the registration form."""

    email: str
    display_name: str
    username: str
    password: str
    confirm_password: str
    college_name: str
    branch_name: str
    semester: Optional[int] = None
    account_type: str

    @field_validator("email")
    @classmethod
    def _validate_email(cls, value: str) -> str:
        value = (value or "").strip().lower()
        if not _EMAIL_RE.match(value):
            raise ValueError("Enter a valid email address.")
        return value

    @field_validator("username")
    @classmethod
    def _validate_username(cls, value: str) -> str:
        value = (value or "").strip()
        if not _USERNAME_RE.match(value):
            raise ValueError(
                "Username must be 3-32 characters and use only letters, numbers or underscores."
            )
        return value

    @field_validator("display_name", "college_name", "branch_name")
    @classmethod
    def _validate_required_text(cls, value: str, info: ValidationInfo) -> str:
        label = info.field_name.replace("_", " ")
        value = (value or "").strip()
        if not value:
            raise ValueError(f"{label.capitalize()} is required.")
        if len(value) > 160:
            raise ValueError(f"{label.capitalize()} must be 160 characters or fewer.")
        return value

    @field_validator("password")
    @classmethod
    def _validate_password(cls, value: str) -> str:
        if not value or len(value) < 8:
            raise ValueError("Password must be at least 8 characters long.")
        if len(value) > 128:
            raise ValueError("Password must be 128 characters or fewer.")
        return value

    @field_validator("account_type")
    @classmethod
    def _validate_account_type(cls, value: str) -> str:
        normalized = (value or "").strip().capitalize()
        if normalized not in _ALLOWED_ACCOUNT_TYPES:
            raise ValueError("Account type must be either Student or Teacher.")
        return normalized

    @field_validator("semester", mode="before")
    @classmethod
    def _validate_semester(cls, value: object) -> Optional[int]:
        return _coerce_semester_int(value)

    @model_validator(mode="after")
    def _validate_consistency(self) -> "RegisterRequest":
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match.")

        if self.account_type == "Student":
            if self.semester is None:
                raise ValueError("Students must provide a semester.")
        else:
            # Teachers do not have a semester.
            self.semester = None

        return self


class LoginRequest(BaseModel):
    """Payload sent by the login form. ``identifier`` is an email or a username."""

    identifier: str
    password: str

    @field_validator("identifier")
    @classmethod
    def _validate_identifier(cls, value: str) -> str:
        value = (value or "").strip()
        if not value:
            raise ValueError("Enter your email or username.")
        return value

    @field_validator("password")
    @classmethod
    def _validate_password(cls, value: str) -> str:
        if not value:
            raise ValueError("Enter your password.")
        return value


class ProfileUpdate(BaseModel):
    """Fields a signed-in user may change on their own profile.

    Only the provided fields are applied.
    """

    display_name: Optional[str] = None
    college_name: Optional[str] = None
    branch_name: Optional[str] = None
    semester: Optional[int] = None
    bio: Optional[str] = None
    profile_picture: Optional[str] = None

    @field_validator("display_name", "college_name", "branch_name")
    @classmethod
    def _validate_required_text(cls, value: Optional[str], info: ValidationInfo) -> Optional[str]:
        if value is None:
            return value
        label = info.field_name.replace("_", " ")
        value = value.strip()
        if not value:
            raise ValueError(f"{label.capitalize()} cannot be empty.")
        if len(value) > 160:
            raise ValueError(f"{label.capitalize()} must be 160 characters or fewer.")
        return value

    @field_validator("semester", mode="before")
    @classmethod
    def _validate_semester(cls, value: object) -> Optional[int]:
        return _coerce_semester_int(value)

    @field_validator("bio")
    @classmethod
    def _validate_bio(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return value
        value = value.strip()
        if len(value) > 1200:
            raise ValueError("Bio must be 1200 characters or fewer.")
        return value or None

    @field_validator("profile_picture")
    @classmethod
    def _validate_profile_picture(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return value
        value = value.strip()
        if value and not value.lower().startswith(("http://", "https://", "/")):
            raise ValueError("Profile picture must be a URL or an absolute path.")
        return value or None


class ProfileResponse(BaseModel):
    """Public profile shape consumed by the React frontend."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    display_name: str
    username: str
    account_type: str
    college_name: Optional[str] = None
    branch_name: Optional[str] = None
    # Exposed as text ("Semester 5") to match the React frontend; stored as an
    # integer in the existing users.semester SMALLINT column.
    semester: Optional[str] = None
    bio: Optional[str] = None
    profile_picture: Optional[str] = None
    average_rating: Optional[float] = None


class ResourceResponse(BaseModel):
    """Public resource shape consumed by the React frontend."""

    id: str
    title: str
    description: Optional[str] = None
    subject: Optional[str] = None
    college_name: Optional[str] = None
    branch_name: Optional[str] = None
    # Exposed as text ("Semester 5"); stored as an integer in resources.semester.
    semester: Optional[str] = None
    resource_type: str
    uploader_name: Optional[str] = None
    uploader_username: Optional[str] = None
    upload_date: Optional[str] = None
    file_type: Optional[str] = None
    external_url: Optional[str] = None


class AuthResponse(BaseModel):
    """Returned after a successful registration or login."""

    access_token: str
    token_type: str = "bearer"
    user: ProfileResponse


class CurrentUserResponse(BaseModel):
    """Returned by the ``/api/auth/me`` endpoint."""

    user: ProfileResponse


class MessageResponse(BaseModel):
    message: str
