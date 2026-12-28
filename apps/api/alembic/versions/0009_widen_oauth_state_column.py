"""widen_oauth_state_column

Revision ID: 0009_widen_oauth_state_column
Revises: 0008_add_mcp_oauth
Create Date: 2026-12-28 22:21:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009_widen_oauth_state_column"
down_revision: str | None = "0008_add_mcp_oauth"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "oauth_auth_requests" not in inspector.get_table_names():
        return

    with op.batch_alter_table("oauth_auth_requests") as batch_op:
        batch_op.alter_column(
            "state",
            existing_type=sa.String(length=512),
            type_=sa.Text(),
            existing_nullable=True,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "oauth_auth_requests" not in inspector.get_table_names():
        return

    with op.batch_alter_table("oauth_auth_requests") as batch_op:
        batch_op.alter_column(
            "state",
            existing_type=sa.Text(),
            type_=sa.String(length=512),
            existing_nullable=True,
        )
