"""trip_checklists_and_lists

Revision ID: 0007_trip_checklists_and_lists
Revises: 0006_system_announcement
Create Date: 2026-12-04 23:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_trip_checklists_and_lists"
down_revision: str | None = "0006_system_announcement"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "trip_checklist_items" not in tables:
        op.create_table(
            "trip_checklist_items",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("trip_id", sa.String(length=36), nullable=False),
            sa.Column(
                "group",
                sa.String(length=16),
                nullable=False,
                server_default="TODO",
            ),
            sa.Column("title", sa.String(length=160), nullable=False),
            sa.Column("due_date", sa.Date(), nullable=True),
            sa.Column(
                "is_done",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            ),
            sa.Column("notes", sa.String(length=280), nullable=True),
            sa.Column(
                "sort_order",
                sa.Integer(),
                nullable=False,
                server_default="0",
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(
                ["trip_id"],
                ["trips.id"],
                name=op.f("fk_trip_checklist_items_trip_id_trips"),
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id", name=op.f("pk_trip_checklist_items")),
            # "group" is a reserved SQL word, so the CHECK body quotes it explicitly.
            sa.CheckConstraint(
                "\"group\" IN ('TODO', 'PACKING')",
                name=op.f("ck_trip_checklist_items_group"),
            ),
        )
        op.create_index(
            op.f("ix_trip_checklist_items_trip_id"),
            "trip_checklist_items",
            ["trip_id"],
            unique=False,
        )

    if "checklist_lists" not in tables:
        op.create_table(
            "checklist_lists",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("user_id", sa.String(length=36), nullable=False),
            sa.Column("name", sa.String(length=80), nullable=False),
            sa.Column("items", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(
                ["user_id"],
                ["users.id"],
                name=op.f("fk_checklist_lists_user_id_users"),
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id", name=op.f("pk_checklist_lists")),
        )
        op.create_index(
            op.f("ix_checklist_lists_user_id"),
            "checklist_lists",
            ["user_id"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "checklist_lists" in tables:
        op.drop_index(
            op.f("ix_checklist_lists_user_id"), table_name="checklist_lists"
        )
        op.drop_table("checklist_lists")

    if "trip_checklist_items" in tables:
        op.drop_index(
            op.f("ix_trip_checklist_items_trip_id"),
            table_name="trip_checklist_items",
        )
        op.drop_table("trip_checklist_items")
