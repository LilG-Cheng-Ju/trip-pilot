"""add_mcp_oauth

Revision ID: 0008_add_mcp_oauth
Revises: 0007_trip_checklists_and_lists
Create Date: 2026-12-28 12:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008_add_mcp_oauth"
down_revision: str | None = "0007_trip_checklists_and_lists"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "oauth_clients" not in tables:
        op.create_table(
            "oauth_clients",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("client_id", sa.String(length=128), nullable=False),
            sa.Column("client_secret_hash", sa.String(length=64), nullable=True),
            sa.Column("client_name", sa.String(length=160), nullable=False),
            sa.Column("redirect_uris", sa.JSON(), nullable=False),
            sa.Column("grant_types", sa.JSON(), nullable=False),
            sa.Column("response_types", sa.JSON(), nullable=False),
            sa.Column(
                "token_endpoint_auth_method",
                sa.String(length=32),
                nullable=False,
                server_default="none",
            ),
            sa.Column("scopes", sa.JSON(), nullable=False),
            sa.Column(
                "is_dynamic",
                sa.Boolean(),
                nullable=False,
                server_default=sa.true(),
            ),
            sa.Column(
                "is_active",
                sa.Boolean(),
                nullable=False,
                server_default=sa.true(),
            ),
            sa.Column("created_by_user_id", sa.String(length=36), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(
                ["created_by_user_id"],
                ["users.id"],
                name=op.f("fk_oauth_clients_created_by_user_id_users"),
                ondelete="SET NULL",
            ),
            sa.PrimaryKeyConstraint("id", name=op.f("pk_oauth_clients")),
            sa.UniqueConstraint(
                "client_id", name=op.f("uq_oauth_clients_client_id")
            ),
        )
        op.create_index(
            op.f("ix_oauth_clients_created_by_user_id"),
            "oauth_clients",
            ["created_by_user_id"],
            unique=False,
        )

    if "oauth_auth_requests" not in tables:
        op.create_table(
            "oauth_auth_requests",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("client_id", sa.String(length=128), nullable=False),
            sa.Column("redirect_uri", sa.String(length=1024), nullable=False),
            sa.Column("state", sa.String(length=512), nullable=True),
            sa.Column("requested_scopes", sa.JSON(), nullable=False),
            sa.Column("resource", sa.String(length=512), nullable=True),
            sa.Column("code_challenge", sa.String(length=128), nullable=True),
            sa.Column("code_challenge_method", sa.String(length=16), nullable=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(
                ["client_id"],
                ["oauth_clients.client_id"],
                name=op.f("fk_oauth_auth_requests_client_id_oauth_clients"),
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id", name=op.f("pk_oauth_auth_requests")),
        )
        op.create_index(
            op.f("ix_oauth_auth_requests_client_id"),
            "oauth_auth_requests",
            ["client_id"],
            unique=False,
        )
        op.create_index(
            op.f("ix_oauth_auth_requests_expires_at"),
            "oauth_auth_requests",
            ["expires_at"],
            unique=False,
        )

    if "oauth_grants" not in tables:
        op.create_table(
            "oauth_grants",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("user_id", sa.String(length=36), nullable=False),
            sa.Column("client_id", sa.String(length=128), nullable=False),
            sa.Column("scopes", sa.JSON(), nullable=False),
            sa.Column("resource", sa.String(length=512), nullable=True),
            sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(
                ["client_id"],
                ["oauth_clients.client_id"],
                name=op.f("fk_oauth_grants_client_id_oauth_clients"),
                ondelete="CASCADE",
            ),
            sa.ForeignKeyConstraint(
                ["user_id"],
                ["users.id"],
                name=op.f("fk_oauth_grants_user_id_users"),
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id", name=op.f("pk_oauth_grants")),
        )
        op.create_index(
            op.f("ix_oauth_grants_client_id"),
            "oauth_grants",
            ["client_id"],
            unique=False,
        )
        op.create_index(
            op.f("ix_oauth_grants_user_id"),
            "oauth_grants",
            ["user_id"],
            unique=False,
        )

    if "oauth_authorization_codes" not in tables:
        op.create_table(
            "oauth_authorization_codes",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("code_hash", sa.String(length=64), nullable=False),
            sa.Column("client_id", sa.String(length=128), nullable=False),
            sa.Column("user_id", sa.String(length=36), nullable=False),
            sa.Column("grant_id", sa.String(length=36), nullable=True),
            sa.Column("redirect_uri", sa.String(length=1024), nullable=False),
            sa.Column("scopes", sa.JSON(), nullable=False),
            sa.Column("resource", sa.String(length=512), nullable=True),
            sa.Column("code_challenge", sa.String(length=128), nullable=True),
            sa.Column("code_challenge_method", sa.String(length=16), nullable=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(
                ["client_id"],
                ["oauth_clients.client_id"],
                name=op.f("fk_oauth_authorization_codes_client_id_oauth_clients"),
                ondelete="CASCADE",
            ),
            sa.ForeignKeyConstraint(
                ["grant_id"],
                ["oauth_grants.id"],
                name=op.f("fk_oauth_authorization_codes_grant_id_oauth_grants"),
                ondelete="SET NULL",
            ),
            sa.ForeignKeyConstraint(
                ["user_id"],
                ["users.id"],
                name=op.f("fk_oauth_authorization_codes_user_id_users"),
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint(
                "id", name=op.f("pk_oauth_authorization_codes")
            ),
        )
        op.create_index(
            op.f("ix_oauth_authorization_codes_client_id"),
            "oauth_authorization_codes",
            ["client_id"],
            unique=False,
        )
        op.create_index(
            op.f("ix_oauth_authorization_codes_code_hash"),
            "oauth_authorization_codes",
            ["code_hash"],
            unique=True,
        )
        op.create_index(
            op.f("ix_oauth_authorization_codes_grant_id"),
            "oauth_authorization_codes",
            ["grant_id"],
            unique=False,
        )
        op.create_index(
            op.f("ix_oauth_authorization_codes_user_id"),
            "oauth_authorization_codes",
            ["user_id"],
            unique=False,
        )
        op.create_index(
            op.f("ix_oauth_authorization_codes_expires_at"),
            "oauth_authorization_codes",
            ["expires_at"],
            unique=False,
        )

    if "oauth_tokens" not in tables:
        op.create_table(
            "oauth_tokens",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("grant_id", sa.String(length=36), nullable=False),
            sa.Column("token_type", sa.String(length=16), nullable=False),
            sa.Column("token_hash", sa.String(length=64), nullable=False),
            sa.Column("token_prefix", sa.String(length=16), nullable=False),
            sa.Column("scopes", sa.JSON(), nullable=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("rotated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(
                ["grant_id"],
                ["oauth_grants.id"],
                name=op.f("fk_oauth_tokens_grant_id_oauth_grants"),
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id", name=op.f("pk_oauth_tokens")),
        )
        op.create_index(
            op.f("ix_oauth_tokens_grant_id"),
            "oauth_tokens",
            ["grant_id"],
            unique=False,
        )
        op.create_index(
            op.f("ix_oauth_tokens_token_hash"),
            "oauth_tokens",
            ["token_hash"],
            unique=True,
        )
        op.create_index(
            op.f("ix_oauth_tokens_expires_at"),
            "oauth_tokens",
            ["expires_at"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "oauth_tokens" in tables:
        op.drop_index(op.f("ix_oauth_tokens_expires_at"), table_name="oauth_tokens")
        op.drop_index(op.f("ix_oauth_tokens_token_hash"), table_name="oauth_tokens")
        op.drop_index(op.f("ix_oauth_tokens_grant_id"), table_name="oauth_tokens")
        op.drop_table("oauth_tokens")

    if "oauth_authorization_codes" in tables:
        op.drop_index(
            op.f("ix_oauth_authorization_codes_expires_at"),
            table_name="oauth_authorization_codes",
        )
        op.drop_index(
            op.f("ix_oauth_authorization_codes_user_id"),
            table_name="oauth_authorization_codes",
        )
        op.drop_index(
            op.f("ix_oauth_authorization_codes_grant_id"),
            table_name="oauth_authorization_codes",
        )
        op.drop_index(
            op.f("ix_oauth_authorization_codes_code_hash"),
            table_name="oauth_authorization_codes",
        )
        op.drop_index(
            op.f("ix_oauth_authorization_codes_client_id"),
            table_name="oauth_authorization_codes",
        )
        op.drop_table("oauth_authorization_codes")

    if "oauth_grants" in tables:
        op.drop_index(op.f("ix_oauth_grants_user_id"), table_name="oauth_grants")
        op.drop_index(op.f("ix_oauth_grants_client_id"), table_name="oauth_grants")
        op.drop_table("oauth_grants")

    if "oauth_auth_requests" in tables:
        op.drop_index(
            op.f("ix_oauth_auth_requests_expires_at"),
            table_name="oauth_auth_requests",
        )
        op.drop_index(
            op.f("ix_oauth_auth_requests_client_id"),
            table_name="oauth_auth_requests",
        )
        op.drop_table("oauth_auth_requests")

    if "oauth_clients" in tables:
        op.drop_index(
            op.f("ix_oauth_clients_created_by_user_id"),
            table_name="oauth_clients",
        )
        op.drop_table("oauth_clients")
