"""Database engine, session factory and schema checks for CampusShare.

This module connects to the existing PostgreSQL database (``campusshare_db``)
with SQLAlchemy + psycopg. The existing ``users`` and ``user_profiles`` tables
are used as-is and are never altered. The backend's own ``resources`` table is
created once (if missing) by ``ensure_resources_table``.
"""

import logging
import os
from pathlib import Path
from urllib.parse import quote

from dotenv import load_dotenv
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

# Load backend/.env by absolute path so the values are read no matter which
# directory the server is started from.
load_dotenv(Path(__file__).resolve().parent / ".env")

logger = logging.getLogger("campusshare.database")


# Tokens that mark a value as "still a placeholder" in .env. A DATABASE_URL that
# still contains one of these is ignored, so the POSTGRES_* variables are used.
_URL_PLACEHOLDERS = ("CHANGE_ME", "YOUR_PASSWORD", "your_password", "USER:PASSWORD")


def _is_configured(url: str) -> bool:
    """True when ``DATABASE_URL`` is set and no longer a placeholder."""
    return bool(url) and not any(token in url for token in _URL_PLACEHOLDERS)


def build_database_url() -> str:
    """Return the SQLAlchemy URL for the PostgreSQL database.

    A fully configured ``DATABASE_URL`` takes priority. Otherwise the connection
    is assembled from the individual ``POSTGRES_*`` variables, whose values are
    percent-encoded so passwords containing special characters still work.
    """
    url = (os.getenv("DATABASE_URL") or "").strip()
    if _is_configured(url):
        return url

    user = os.getenv("POSTGRES_USER", "postgres")
    password = os.getenv("POSTGRES_PASSWORD", "")
    host = os.getenv("POSTGRES_HOST", "localhost")
    port = os.getenv("POSTGRES_PORT", "5432")
    name = os.getenv("POSTGRES_DB", "campusshare_db")
    # Percent-encode reserved characters in the username/password (e.g. @ : / #
    # ? % and spaces) so credentials containing special characters still connect.
    return (
        f"postgresql+psycopg://{quote(user, safe='')}:{quote(password, safe='')}"
        f"@{host}:{port}/{name}"
    )


DATABASE_URL = build_database_url()

engine = create_engine(DATABASE_URL, pool_pre_ping=True, future=True)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
    future=True,
)

Base = declarative_base()


def get_db():
    """FastAPI dependency that yields a database session and closes it after use."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Columns the backend relies on. If any are missing the models must be adjusted
# to match the real tables (or the tables extended) before the API can work.
REQUIRED_COLUMNS = {
    "users": {
        "id",
        "email",
        "display_name",
        "username",
        "password_hash",
        "role",
        "college_name",
        "branch_name",
        "semester",
    },
    "user_profiles": {
        "user_id",
        "bio",
        # The existing column is named profile_picture_url (the model exposes it
        # as the profile_picture attribute, but the DB column keeps its name).
        "profile_picture_url",
    },
    "resources": {
        "id",
        "title",
        "resource_type",
        "file_path",
        "uploader_id",
    },
}


def verify_schema() -> list[str]:
    """Return a list of human-readable schema problems (empty when everything matches)."""
    problems: list[str] = []
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())

    for table, required in REQUIRED_COLUMNS.items():
        if table not in existing_tables:
            problems.append(f"missing table '{table}'")
            continue
        columns = {column["name"] for column in inspector.get_columns(table)}
        missing = required - columns
        if missing:
            problems.append(
                f"table '{table}' is missing columns {sorted(missing)} "
                f"(available: {sorted(columns)})"
            )
    return problems


def ping() -> None:
    """Raise if the database cannot be reached."""
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))


def ensure_resources_table() -> None:
    """Create the backend-owned ``resources`` table when it does not exist.

    Only ``resources`` is created (``checkfirst=True``); the existing ``users``
    and ``user_profiles`` tables are never created, altered or dropped. The model
    is imported lazily so this module stays free of a circular import.
    """
    from models import Resource

    Resource.__table__.create(bind=engine, checkfirst=True)
