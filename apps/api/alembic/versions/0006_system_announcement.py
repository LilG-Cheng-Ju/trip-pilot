"""system_announcement

Revision ID: 0006_system_announcement
Revises: 0005_expense_splits_and_members
Create Date: 2026-11-29 15:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006_system_announcement"
down_revision: str | None = "0005_expense_splits_and_members"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "system_announcements" not in tables:
        op.create_table(
            "system_announcements",
            sa.Column("id", sa.String(length=32), nullable=False),
            sa.Column(
                "is_active",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            ),
            sa.Column(
                "level",
                sa.String(length=16),
                nullable=False,
                server_default="INFO",
            ),
            sa.Column(
                "message",
                sa.String(length=500),
                nullable=False,
                server_default="",
            ),
            sa.Column("revision", sa.String(length=36), nullable=False),
            sa.Column("updated_by_user_id", sa.String(length=36), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(
                ["updated_by_user_id"], ["users.id"], ondelete="SET NULL"
            ),
            sa.PrimaryKeyConstraint("id"),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "system_announcements" in tables:
        op.drop_table("system_announcements")
