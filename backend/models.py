"""SQLAlchemy models for the existing CampusShare tables.

IMPORTANT
---------
These models map onto tables that already exist in ``campusshare_db``:

* ``users``         -- login credentials and account type
* ``user_profiles`` -- public academic profile information

The backend never runs ``create_all()``/``drop_all()``, so these definitions are
read/write mappings only and will not alter or recreate your tables.

If your real column names differ, adjust the column names below (and the
``REQUIRED_COLUMNS`` map in ``database.py``). ``database.verify_schema()`` runs at
startup and logs the real column names to help you align them.
"""

import uuid
from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from database import Base


class User(Base):
    """A student or teacher account stored in the ``users`` table."""

    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), nullable=False, unique=True)
    username = Column(String(32), nullable=False, unique=True)
    password_hash = Column(String(255), nullable=False)
    account_type = Column(String(16), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    profile = relationship(
        "UserProfile",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )


class UserProfile(Base):
    """Public academic profile stored in the ``user_profiles`` table."""

    __tablename__ = "user_profiles"

    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    display_name = Column(String(120), nullable=False)
    college_name = Column(String(160), nullable=False)
    branch_name = Column(String(160), nullable=False)
    semester = Column(String(40), nullable=True)
    bio = Column(Text, nullable=True)
    profile_picture = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="profile")
