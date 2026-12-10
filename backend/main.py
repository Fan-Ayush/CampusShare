"""CampusShare FastAPI backend.

Provides student/teacher registration and login (Argon2 + JWT) and public
profile viewing/editing APIs on top of the existing ``campusshare_db`` tables.

Run from this ``backend`` directory:
    uvicorn main:app --reload --port 8000
"""

import logging
import os
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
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
from database import engine, ensure_resources_table, get_db, ping, verify_schema
from models import Resource, User, UserProfile
from schemas import (
    AuthResponse,
    CurrentUserResponse,
    LoginRequest,
    MessageResponse,
    ProfileResponse,
    ProfileUpdate,
    RegisterRequest,
    ResourceResponse,
    _coerce_semester_int,
)

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("campusshare")

ALLOWED_ACCOUNT_TYPES = {"Student", "Teacher"}

# Uploaded resource files are written here; only metadata lives in PostgreSQL.
UPLOAD_DIR = Path(__file__).resolve().parent / "uploads"
MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB, matching the upload form hint.

# The file types the resource manager accepts, mapped to their MIME type.
ALLOWED_FILE_EXTENSIONS = {".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".txt"}
EXTENSION_MIME_TYPES = {
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".txt": "text/plain",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Check database availability and schema on startup (never modifies tables)."""
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    try:
        ping()
        # Create only the backend-owned ``resources`` table if it is missing; the
        # existing ``users`` / ``user_profiles`` tables are never touched.
        ensure_resources_table()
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
    """Merge a ``users`` row with its ``user_profiles`` row for the API response."""
    profile = user.profile
    return ProfileResponse(
        id=user.id,
        display_name=user.display_name,
        username=user.username,
        # The DB stores the role lower-case ("student"); the API exposes "Student".
        account_type=(user.role or "").capitalize(),
        college_name=user.college_name,
        branch_name=user.branch_name,
        # Stored as a SMALLINT; the frontend expects text such as "Semester 5".
        semester=f"Semester {user.semester}" if user.semester is not None else None,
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
        # Log details server-side only; never return DB internals to the caller.
        logger.warning("Health check could not reach the database: %s", exc)
        return {"status": "degraded", "database": "unreachable"}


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
        display_name=payload.display_name,
        username=payload.username,
        password_hash=hash_password(payload.password),
        # The DB stores roles lower-case ("student" / "teacher").
        role=payload.account_type.lower(),
        college_name=payload.college_name,
        branch_name=payload.branch_name,
        semester=payload.semester,
    )
    user.profile = UserProfile(bio=None, profile_picture=None)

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

    token = create_access_token(user.id, user.role)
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

    token = create_access_token(user.id, user.role)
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
    query = db.query(User)

    if account_type:
        normalized = account_type.strip().capitalize()
        if normalized not in ALLOWED_ACCOUNT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="account_type must be either Student or Teacher.",
            )
        query = query.filter(User.role == normalized.lower())

    if search:
        pattern = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(User.username).like(pattern),
                func.lower(User.display_name).like(pattern),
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
    """Update the signed-in user's own account details and optional profile extras."""
    updates = payload.model_dump(exclude_unset=True)

    # Academic details live on the users row; bio/picture live on user_profiles.
    user_fields = {"display_name", "college_name", "branch_name", "semester"}
    profile_fields = {"bio", "profile_picture"}

    if (current_user.role or "").lower() == "student":
        next_semester = updates.get("semester", current_user.semester)
        if next_semester is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Students must keep a semester value.",
            )
    else:
        # Teachers never have a semester.
        updates["semester"] = None

    for field in user_fields:
        if field in updates:
            setattr(current_user, field, updates[field])

    profile = current_user.profile
    if profile is None:
        # Accounts created before this backend may not have a profile row yet.
        profile = UserProfile(user_id=current_user.id, bio=None, profile_picture=None)
        current_user.profile = profile

    for field in profile_fields:
        if field in updates:
            setattr(profile, field, updates[field])

    db.commit()
    db.refresh(current_user)
    return to_profile_response(current_user)


@app.get("/api/profiles/{username}", response_model=ProfileResponse, tags=["profiles"])
def get_profile(username: str, db: Session = Depends(get_db)) -> ProfileResponse:
    """Fetch a single public profile by username (case-insensitive)."""
    user = (
        db.query(User)
        .filter(func.lower(User.username) == username.strip().lower())
        .first()
    )
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not found.",
        )
    return to_profile_response(user)


def to_resource_response(resource: Resource) -> ResourceResponse:
    """Shape a ``resources`` row (with its uploader) for the API response."""
    uploader = resource.uploader
    return ResourceResponse(
        id=str(resource.id),
        title=resource.title,
        description=resource.description,
        subject=resource.subject,
        college_name=resource.college_name,
        branch_name=resource.branch_name,
        # Stored as a SMALLINT; the frontend expects text such as "Semester 5".
        semester=f"Semester {resource.semester}" if resource.semester is not None else None,
        resource_type=resource.resource_type,
        uploader_name=uploader.display_name if uploader is not None else None,
        uploader_username=uploader.username if uploader is not None else None,
        upload_date=resource.created_at.isoformat() if resource.created_at is not None else None,
        file_type=resource.file_type,
        external_url=resource.external_url,
    )


def _resolve_stored_file(stored_name: str) -> Path:
    """Return the on-disk path for a stored file, guarding against traversal."""
    candidate = (UPLOAD_DIR / stored_name).resolve()
    if UPLOAD_DIR.resolve() not in candidate.parents:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource file not found.",
        )
    return candidate


@app.post(
    "/api/resources",
    response_model=ResourceResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["resources"],
)
def create_resource(
    title: str = Form(...),
    resource_type: str = Form(...),
    file: UploadFile = File(...),
    description: str | None = Form(default=None),
    subject: str | None = Form(default=None),
    college_name: str | None = Form(default=None),
    branch_name: str | None = Form(default=None),
    semester: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResourceResponse:
    """Upload a resource file (owner = the signed-in user) and store its metadata."""
    title = (title or "").strip()
    if not title:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A resource title is required.",
        )
    if len(title) > 200:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The resource title must be 200 characters or fewer.",
        )

    resource_type = (resource_type or "").strip()
    if not resource_type:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A resource type is required.",
        )

    extension = Path((file.filename or "").strip()).suffix.lower()
    if extension not in ALLOWED_FILE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Allowed: PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, TXT.",
        )

    content = file.file.read()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded file is empty.",
        )
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="The file is larger than the 25 MB limit.",
        )

    semester_value: int | None = None
    if semester and semester.strip():
        try:
            semester_value = _coerce_semester_int(semester)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            )

    # Store the file under a random name so uploads can never clash or overwrite.
    stored_name = f"{uuid.uuid4().hex}{extension}"
    stored_path = UPLOAD_DIR / stored_name
    stored_path.write_bytes(content)

    resource = Resource(
        title=title,
        description=(description or "").strip() or None,
        subject=(subject or "").strip() or None,
        college_name=(college_name or "").strip() or None,
        branch_name=(branch_name or "").strip() or None,
        semester=semester_value,
        resource_type=resource_type,
        file_type=EXTENSION_MIME_TYPES.get(extension, "application/octet-stream"),
        file_path=stored_name,
        external_url=None,
        uploader_id=current_user.id,
    )

    try:
        db.add(resource)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        # Do not leave an orphaned file behind if the insert failed.
        stored_path.unlink(missing_ok=True)
        raise
    db.refresh(resource)
    return to_resource_response(resource)


@app.get("/api/resources", response_model=list[ResourceResponse], tags=["resources"])
def list_resources(
    search: str | None = Query(default=None, description="Match title, subject or description"),
    resource_type: str | None = Query(default=None, description="Filter by resource category"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[ResourceResponse]:
    """List public resources with optional search and category filters."""
    query = db.query(Resource)

    if resource_type:
        query = query.filter(Resource.resource_type == resource_type.strip())

    if search:
        pattern = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(Resource.title).like(pattern),
                func.lower(func.coalesce(Resource.subject, "")).like(pattern),
                func.lower(func.coalesce(Resource.description, "")).like(pattern),
            )
        )

    resources = (
        query.order_by(Resource.created_at.desc(), Resource.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return [to_resource_response(resource) for resource in resources]


@app.get("/api/resources/{resource_id}", response_model=ResourceResponse, tags=["resources"])
def get_resource(resource_id: int, db: Session = Depends(get_db)) -> ResourceResponse:
    """Fetch a single public resource by id."""
    resource = db.get(Resource, resource_id)
    if resource is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource not found.",
        )
    return to_resource_response(resource)


@app.get("/api/resources/{resource_id}/download", tags=["resources"])
def download_resource(resource_id: int, db: Session = Depends(get_db)) -> FileResponse:
    """Download the stored file for a resource (public, like the listing)."""
    resource = db.get(Resource, resource_id)
    if resource is None or not resource.file_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource file not found.",
        )

    stored_path = _resolve_stored_file(resource.file_path)
    if not stored_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource file is no longer available.",
        )

    download_name = f"{resource.title}{stored_path.suffix}".replace('"', "")
    return FileResponse(
        stored_path,
        media_type=resource.file_type or "application/octet-stream",
        filename=download_name,
    )


@app.delete("/api/resources/{resource_id}", response_model=MessageResponse, tags=["resources"])
def delete_resource(
    resource_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Delete a resource. Only its owner, or an admin, may delete it."""
    resource = db.get(Resource, resource_id)
    if resource is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource not found.",
        )

    is_owner = resource.uploader_id == current_user.id
    is_admin = (current_user.role or "").lower() == "admin"
    if not (is_owner or is_admin):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete resources you uploaded.",
        )

    if resource.file_path:
        _resolve_stored_file(resource.file_path).unlink(missing_ok=True)

    db.delete(resource)
    db.commit()
    return MessageResponse(message="Resource deleted.")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
