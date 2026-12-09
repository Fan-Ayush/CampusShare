"""Database engine, session factory and schema checks for CampusShare.

This module connects to the existing PostgreSQL database (``campusshare_db``)
with SQLAlchemy + psycopg. It never creates or drops tables: the existing
``users`` and ``user_profiles`` tables are used as-is.
"""

import logging
import os
from urllib.parse import quote_plus

from dotenv import load_dotenv
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

logger = logging.getLogger("campusshare.database")


def build_database_url() -> str:
    """Return the SQLAlchemy URL for the PostgreSQL database.

    ``DATABASE_URL`` takes priority. Otherwise the connection is assembled from
    the individual ``POSTGRES_*`` environment variables.
    """
    url = (os.getenv("DATABASE_URL") or "").strip()
    if url:
        return url

    user = os.getenv("POSTGRES_USER", "postgres")
    password = os.getenv("POSTGRES_PASSWORD", "")
    host = os.getenv("POSTGRES_HOST", "localhost")
    port = os.getenv("POSTGRES_PORT", "5432")
    name = os.getenv("POSTGRES_DB", "campusshare_db")
    return f"postgresql+psycopg://{quote_plus(user)}:{quote_plus(password)}@{host}:{port}/{name}"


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
    "users": {"id", "email", "username", "password_hash", "account_type"},
    "user_profiles": {
        "user_id",
        "display_name",
        "college_name",
        "branch_name",
        "semester",
        "bio",
        "profile_picture",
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
