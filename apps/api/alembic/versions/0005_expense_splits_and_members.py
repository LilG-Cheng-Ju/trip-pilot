"""expense_splits_and_members

Revision ID: 0005_expense_splits_and_members
Revises: 0004_user_roles_and_invites
Create Date: 2026-11-29 02:15:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_expense_splits_and_members"
down_revision: str | None = "0004_user_roles_and_invites"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "trip_members" not in tables:
        op.create_table(
            "trip_members",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("trip_id", sa.String(length=36), nullable=False),
            sa.Column("name", sa.String(length=60), nullable=False),
            sa.Column(
                "is_default_self",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            ),
            sa.Column(
                "avatar_color",
                sa.String(length=16),
                nullable=False,
                server_default="#c4924c",
            ),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["trip_id"], ["trips.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(
            op.f("ix_trip_members_trip_id"),
            "trip_members",
            ["trip_id"],
            unique=False,
        )

    expense_cols = {col["name"] for col in inspector.get_columns("expenses")}
    expense_indexes = {ix["name"] for ix in inspector.get_indexes("expenses")}
    with op.batch_alter_table("expenses", schema=None) as batch_op:
        if "paid_by_member_id" not in expense_cols:
            batch_op.add_column(
                sa.Column("paid_by_member_id", sa.String(length=36), nullable=True)
            )
            batch_op.create_foreign_key(
                "fk_expenses_paid_by_member_id",
                "trip_members",
                ["paid_by_member_id"],
                ["id"],
                ondelete="SET NULL",
            )
        if "split_type" not in expense_cols:
            batch_op.add_column(
                sa.Column(
                    "split_type",
                    sa.String(length=16),
                    nullable=False,
                    server_default="PERSONAL",
                )
            )
        if op.f("ix_expenses_paid_by_member_id") not in expense_indexes:
            batch_op.create_index(
                op.f("ix_expenses_paid_by_member_id"),
                ["paid_by_member_id"],
                unique=False,
            )

    if "expense_splits" not in tables:
        op.create_table(
            "expense_splits",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("expense_id", sa.String(length=36), nullable=False),
            sa.Column("member_id", sa.String(length=36), nullable=False),
            sa.Column(
                "amount_original",
                sa.Numeric(precision=12, scale=2),
                nullable=False,
            ),
            sa.Column(
                "amount_home",
                sa.Numeric(precision=12, scale=2),
                nullable=False,
            ),
            sa.Column(
                "is_settled",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(
                ["expense_id"], ["expenses.id"], ondelete="CASCADE"
            ),
            sa.ForeignKeyConstraint(
                ["member_id"], ["trip_members.id"], ondelete="CASCADE"
            ),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint(
                "expense_id", "member_id", name="uq_expense_splits_expense_member"
            ),
        )
        op.create_index(
            op.f("ix_expense_splits_expense_id"),
            "expense_splits",
            ["expense_id"],
            unique=False,
        )
        op.create_index(
            op.f("ix_expense_splits_member_id"),
            "expense_splits",
            ["member_id"],
            unique=False,
        )

    if "trip_settlements" not in tables:
        op.create_table(
            "trip_settlements",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("trip_id", sa.String(length=36), nullable=False),
            sa.Column("from_member_id", sa.String(length=36), nullable=False),
            sa.Column("to_member_id", sa.String(length=36), nullable=False),
            sa.Column("amount_home", sa.Numeric(precision=12, scale=2), nullable=False),
            sa.Column("currency_home", sa.String(length=3), nullable=False),
            sa.Column("settled_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["trip_id"], ["trips.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(
                ["from_member_id"], ["trip_members.id"], ondelete="CASCADE"
            ),
            sa.ForeignKeyConstraint(
                ["to_member_id"], ["trip_members.id"], ondelete="CASCADE"
            ),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(
            op.f("ix_trip_settlements_trip_id"),
            "trip_settlements",
            ["trip_id"],
            unique=False,
        )
        op.create_index(
            op.f("ix_trip_settlements_from_member_id"),
            "trip_settlements",
            ["from_member_id"],
            unique=False,
        )
        op.create_index(
            op.f("ix_trip_settlements_to_member_id"),
            "trip_settlements",
            ["to_member_id"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "trip_settlements" in tables:
        op.drop_index(
            op.f("ix_trip_settlements_to_member_id"),
            table_name="trip_settlements",
        )
        op.drop_index(
            op.f("ix_trip_settlements_from_member_id"),
            table_name="trip_settlements",
        )
        op.drop_index(
            op.f("ix_trip_settlements_trip_id"),
            table_name="trip_settlements",
        )
        op.drop_table("trip_settlements")

    if "expense_splits" in tables:
        op.drop_index(
            op.f("ix_expense_splits_member_id"), table_name="expense_splits"
        )
        op.drop_index(
            op.f("ix_expense_splits_expense_id"), table_name="expense_splits"
        )
        op.drop_table("expense_splits")

    expense_cols = {col["name"] for col in inspector.get_columns("expenses")}
    expense_indexes = {ix["name"] for ix in inspector.get_indexes("expenses")}
    with op.batch_alter_table("expenses", schema=None) as batch_op:
        if op.f("ix_expenses_paid_by_member_id") in expense_indexes:
            batch_op.drop_index(op.f("ix_expenses_paid_by_member_id"))
        if "split_type" in expense_cols:
            batch_op.drop_column("split_type")
        if "paid_by_member_id" in expense_cols:
            batch_op.drop_constraint(
                "fk_expenses_paid_by_member_id", type_="foreignkey"
            )
            batch_op.drop_column("paid_by_member_id")

    if "trip_members" in tables:
        op.drop_index(op.f("ix_trip_members_trip_id"), table_name="trip_members")
        op.drop_table("trip_members")
