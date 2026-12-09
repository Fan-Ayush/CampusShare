"""CampusShare FastAPI backend.

Provides student/teacher registration and login (Argon2 + JWT) and public
profile viewing/editing APIs on top of the existing ``campusshare_db`` tables.

Run from this ``backend`` directory:
    uvicorn main:app --reload --port 8000
"""

import logging
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from auth import (
    clear_auth_cookie,
    create_access_token,
    get_current_user,
    hash_password,
    set_auth_cookie,
    verify_password,
)
from database import engine, get_db, ping, verify_schema
from models import User, UserProfile
from schemas import (
    AuthResponse,
    CurrentUserResponse,
    LoginRequest,
    MessageResponse,
    ProfileResponse,
    ProfileUpdate,
    RegisterRequest,
)

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("campusshare")

ALLOWED_ACCOUNT_TYPES = {"Student", "Teacher"}


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Check database availability and schema on startup (never modifies tables)."""
    try:
        ping()
        problems = verify_schema()
        if problems:
            for problem in problems:
                logger.warning("Schema check: %s", problem)
            logger.warning(
                "The backend is running, but some tables/columns do not match. "
                "Adjust models.py / database.py to match your existing tables."
            )
        else:
            logger.info("Database connection and schema verified.")
    except SQLAlchemyError as exc:
        logger.warning("Could not connect to the database at startup: %s", exc)
    yield


app = FastAPI(
    title="CampusShare API",
    version="1.0.0",
    description="Authentication and profile APIs for the CampusShare academic platform.",
    lifespan=lifespan,
)

_cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(SQLAlchemyError)
async def database_error_handler(request: Request, exc: SQLAlchemyError) -> JSONResponse:
    """Return a clear 503 when the database cannot be reached."""
    logger.error("Database error while handling %s: %s", request.url.path, exc)
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"detail": "The database is unavailable. Check the backend database configuration."},
    )


def to_profile_response(user: User) -> ProfileResponse:
    """Combine a ``users`` row with its ``user_profiles`` row for the API response."""
    profile = user.profile
    return ProfileResponse(
        id=user.id,
        display_name=profile.display_name if profile else user.username,
        username=user.username,
        account_type=user.account_type,
        college_name=profile.college_name if profile else None,
        branch_name=profile.branch_name if profile else None,
        semester=profile.semester if profile else None,
        bio=profile.bio if profile else None,
        profile_picture=profile.profile_picture if profile else None,
        average_rating=None,
    )


@app.get("/", tags=["meta"])
def root() -> dict:
    return {"service": "CampusShare API", "status": "ok", "docs": "/docs"}


@app.get("/health", tags=["meta"])
def health() -> dict:
    """Report API and database connectivity plus any schema mismatches."""
    try:
        ping()
        problems = verify_schema()
        return {"status": "ok" if not problems else "degraded", "database": "reachable", "schema_problems": problems}
    except SQLAlchemyError as exc:
        return {"status": "degraded", "database": "unreachable", "detail": str(exc)}


@app.post("/api/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED, tags=["auth"])
def register(payload: RegisterRequest, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    """Register a new student or teacher. Admin accounts cannot be created publicly."""
    existing = (
        db.query(User)
        .filter(
            or_(
                func.lower(User.email) == payload.email,
                func.lower(User.username) == payload.username.lower(),
            )
        )
        .first()
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with that email or username already exists.",
        )

    user = User(
        email=payload.email,
        username=payload.username,
        password_hash=hash_password(payload.password),
        account_type=payload.account_type,
    )
    user.profile = UserProfile(
        display_name=payload.display_name,
        college_name=payload.college_name,
        branch_name=payload.branch_name,
        semester=payload.semester,
        bio=None,
        profile_picture=None,
    )

    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with that email or username already exists.",
        )
    db.refresh(user)

    token = create_access_token(user.id, user.account_type)
    set_auth_cookie(response, token)
    return AuthResponse(access_token=token, user=to_profile_response(user))


@app.post("/api/auth/login", response_model=AuthResponse, tags=["auth"])
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    """Sign in with an email or username plus password."""
    identifier = payload.identifier.lower()
    user = (
        db.query(User)
        .filter(
            or_(
                func.lower(User.email) == identifier,
                func.lower(User.username) == identifier,
            )
        )
        .first()
    )

    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password.",
        )

    token = create_access_token(user.id, user.account_type)
    set_auth_cookie(response, token)
    return AuthResponse(access_token=token, user=to_profile_response(user))


@app.post("/api/auth/logout", response_model=MessageResponse, tags=["auth"])
def logout(response: Response) -> MessageResponse:
    clear_auth_cookie(response)
    return MessageResponse(message="Signed out.")


@app.get("/api/auth/me", response_model=CurrentUserResponse, tags=["auth"])
def read_current_user(current_user: User = Depends(get_current_user)) -> CurrentUserResponse:
    """Return the profile of the signed-in user."""
    return CurrentUserResponse(user=to_profile_response(current_user))


@app.get("/api/profiles", response_model=list[ProfileResponse], tags=["profiles"])
def list_profiles(
    search: str | None = Query(default=None, description="Match display name or username"),
    account_type: str | None = Query(default=None, description="Student or Teacher"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[ProfileResponse]:
    """List public profiles, optionally filtered by search text or account type."""
    query = db.query(User).join(UserProfile, UserProfile.user_id == User.id)

    if account_type:
        normalized = account_type.strip().capitalize()
        if normalized not in ALLOWED_ACCOUNT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="account_type must be either Student or Teacher.",
            )
        query = query.filter(User.account_type == normalized)

    if search:
        pattern = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(User.username).like(pattern),
                func.lower(UserProfile.display_name).like(pattern),
            )
        )

    users = query.order_by(func.lower(User.username)).offset(offset).limit(limit).all()
    return [to_profile_response(user) for user in users]


@app.patch("/api/profiles/me", response_model=ProfileResponse, tags=["profiles"])
def update_my_profile(
    payload: ProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProfileResponse:
    """Update the signed-in user's own profile."""
    profile = current_user.profile
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not found for this account.",
        )

    updates = payload.model_dump(exclude_unset=True)

    if current_user.account_type == "Student":
        next_semester = updates.get("semester", profile.semester)
        if not (next_semester or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Students must keep a semester value.",
            )
    else:
        # Teachers never have a semester.
        updates["semester"] = None

    for field, value in updates.items():
        setattr(profile, field, value)

    db.commit()
    db.refresh(profile)
    db.refresh(current_user)
    return to_profile_response(current_user)


@app.get("/api/profiles/{username}", response_model=ProfileResponse, tags=["profiles"])
def get_profile(username: str, db: Session = Depends(get_db)) -> ProfileResponse:
    """Fetch a single public profile by username (case-insensitive)."""
    user = (
        db.query(User)
        .join(UserProfile, UserProfile.user_id == User.id)
        .filter(func.lower(User.username) == username.strip().lower())
        .first()
    )
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not found.",
        )
    return to_profile_response(user)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
