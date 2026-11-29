"""System-wide operational ORM models (broadcast announcements)."""

import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy import Boolean, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, utcnow
from app.models.enums import AnnouncementLevel


class SystemAnnouncement(Base):
    """Singleton admin broadcast banner shown below the authenticated topbar."""

    __tablename__ = "system_announcements"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default="global")
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=sa.false()
    )
    level: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default=AnnouncementLevel.INFO.value,
        server_default=AnnouncementLevel.INFO.value,
    )
    message: Mapped[str] = mapped_column(
        String(500), nullable=False, default="", server_default=""
    )
    revision: Mapped[str] = mapped_column(
        String(36), nullable=False, default=lambda: str(uuid.uuid4())
    )
    updated_by_user_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )
