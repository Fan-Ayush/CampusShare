"""SQLAlchemy models for the existing CampusShare tables.

IMPORTANT
---------
These models map onto tables that already exist in ``campusshare_db``:

* ``users``         -- credentials, role and academic details
                       (email, display_name, username, password_hash, role,
                        college_name, branch_name, semester, timestamps)
* ``user_profiles`` -- the optional bio and profile picture URL, linked to
                       ``users`` by user id
* ``resources``     -- uploaded academic resources (added by the backend; the
                       table is created once with ``checkfirst=True`` and never
                       drops or alters the existing tables)

The backend never runs ``create_all()``/``drop_all()``, so these definitions are
read/write mappings only and will not alter or recreate your tables. Column
names and types below match the live schema.
"""

from sqlalchemy import (
    BigInteger,
    Column,
    DateTime,
    ForeignKey,
    Identity,
    SmallInteger,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from database import Base


class User(Base):
    """A student or teacher account stored in the ``users`` table."""

    __tablename__ = "users"

    # BIGINT GENERATED ALWAYS AS IDENTITY: the database assigns the id.
    id = Column(BigInteger, Identity(always=True), primary_key=True)
    email = Column(String(255), nullable=False, unique=True)
    display_name = Column(String(100), nullable=False)
    username = Column(String(50), nullable=False, unique=True)
    password_hash = Column(Text, nullable=False)
    # Stored lower-case in the existing data ("student" / "teacher").
    role = Column(String(20), nullable=False)
    college_name = Column(String(200), nullable=True)
    branch_name = Column(String(150), nullable=True)
    # SMALLINT in the existing table (e.g. 5), not free text.
    semester = Column(SmallInteger, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    profile = relationship(
        "UserProfile",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )


class UserProfile(Base):
    """Optional profile extras stored in the ``user_profiles`` table.

    Holds only the free-form bio and the profile picture URL; the account's
    academic details live on the ``users`` row. Linked to ``users`` by user id.
    """

    __tablename__ = "user_profiles"

    user_id = Column(
        BigInteger,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    bio = Column(Text, nullable=True)
    # The existing column is ``profile_picture_url``; the Python attribute keeps
    # the API-facing name ``profile_picture`` so the frontend contract is intact.
    profile_picture = Column("profile_picture_url", Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="profile")


class Resource(Base):
    """An uploaded academic resource stored in the ``resources`` table.

    Resources are owned by the ``users`` row that uploaded them. Files are saved
    on disk (``backend/uploads``) and only the path/metadata is stored here.
    """

    __tablename__ = "resources"

    id = Column(BigInteger, Identity(always=True), primary_key=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    subject = Column(String(150), nullable=True)
    college_name = Column(String(200), nullable=True)
    branch_name = Column(String(150), nullable=True)
    # Stored as a number (e.g. 5); the API exposes it as "Semester 5".
    semester = Column(SmallInteger, nullable=True)
    resource_type = Column(String(50), nullable=False)
    # MIME type / extension of the uploaded file (e.g. "application/pdf").
    file_type = Column(String(100), nullable=True)
    # Path of the stored file, or an external link for link-type resources.
    file_path = Column(Text, nullable=True)
    external_url = Column(Text, nullable=True)
    uploader_id = Column(
        BigInteger,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    uploader = relationship("User")
