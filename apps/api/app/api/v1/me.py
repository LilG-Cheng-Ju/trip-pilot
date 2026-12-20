"""User profile and Personal API Token endpoints."""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    AuthContext,
    generate_personal_token,
    get_auth_context,
    require_member_human,
)
from app.core.database import get_db
from app.models import ApiToken
from app.schemas.auth import (
    ApiTokenCreate,
    ApiTokenCreatedResponse,
    ApiTokenResponse,
    UserProfileResponse,
    UserProfileUpdate,
)
from app.services.admin_service import get_active_system_announcement

router = APIRouter(tags=["account"])

CurrentAuth = Annotated[AuthContext, Depends(get_auth_context)]
MemberHumanAuth = Annotated[AuthContext, Depends(require_member_human)]
DbSession = Annotated[AsyncSession, Depends(get_db)]


@router.get("/me", response_model=UserProfileResponse)
async def get_me(auth_ctx: CurrentAuth, db: DbSession) -> UserProfileResponse:
    """Return the authenticated user's profile and active system announcement."""
    announcement = await get_active_system_announcement(db)
    return UserProfileResponse.model_validate(auth_ctx.user).model_copy(
        update={"system_announcement": announcement}
    )


_HTTP_UNPROCESSABLE = 422


@router.patch("/me", response_model=UserProfileResponse)
async def update_me(
    payload: UserProfileUpdate,
    auth_ctx: MemberHumanAuth,
    db: DbSession,
) -> UserProfileResponse:
    """Update the authenticated user's profile preferences."""
    user = auth_ctx.user
    updates = payload.model_dump(exclude_unset=True)
    for non_nullable in ("home_country_code", "home_currency"):
        if non_nullable in updates and updates[non_nullable] is None:
            raise HTTPException(
                status_code=_HTTP_UNPROCESSABLE,
                detail=f"{non_nullable} cannot be null",
            )
    for field, value in updates.items():
        setattr(user, field, value)
    await db.commit()
    await db.refresh(user)
    announcement = await get_active_system_announcement(db)
    return UserProfileResponse.model_validate(user).model_copy(
        update={"system_announcement": announcement}
    )


@router.get("/tokens", response_model=list[ApiTokenResponse])
async def list_tokens(
    auth_ctx: MemberHumanAuth,
    db: DbSession,
) -> list[ApiTokenResponse]:
    """List Personal API Tokens owned by the current user."""
    tokens = (
        await db.scalars(
            select(ApiToken)
            .where(ApiToken.user_id == auth_ctx.user.id)
            .order_by(ApiToken.created_at.desc())
        )
    ).all()
    return [ApiTokenResponse.model_validate(t) for t in tokens]


@router.post(
    "/tokens",
    response_model=ApiTokenCreatedResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_token(
    payload: ApiTokenCreate,
    auth_ctx: MemberHumanAuth,
    db: DbSession,
) -> ApiTokenCreatedResponse:
    """Mint a new Personal API Token (disallowed when authenticating via PAT)."""
    plaintext, prefix, token_hash = generate_personal_token()
    token = ApiToken(
        user_id=auth_ctx.user.id,
        name=payload.name,
        token_prefix=prefix,
        token_hash=token_hash,
        scopes=payload.scopes,
        expires_at=payload.expires_at,
    )
    db.add(token)
    await db.commit()
    await db.refresh(token)

    return ApiTokenCreatedResponse(
        **ApiTokenResponse.model_validate(token).model_dump(),
        plaintext_token=plaintext,
    )


@router.delete("/tokens/{token_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_token(
    token_id: str,
    auth_ctx: MemberHumanAuth,
    db: DbSession,
) -> None:
    """Revoke an existing Personal API Token owned by the caller."""
    token = await db.scalar(
        select(ApiToken).where(
            ApiToken.id == token_id,
            ApiToken.user_id == auth_ctx.user.id,
        )
    )
    if token is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Token not found",
        )
    token.revoked_at = datetime.now(UTC)
    await db.commit()
