"""Export all ORM models so SQLAlchemy metadata and Alembic discover them."""

from app.models.checklist import ChecklistList, TripChecklistItem
from app.models.enums import (
    AnnouncementLevel,
    ChecklistGroup,
    ExpenseCategory,
    ExpenseSplitType,
    ItemType,
    RouteProfile,
    TripStatus,
    UserRole,
)
from app.models.oauth import (
    OAUTH_MODELS,
    OAuthAuthorizationCode,
    OAuthAuthRequest,
    OAuthClient,
    OAuthGrant,
    OAuthToken,
)
from app.models.system import SystemAnnouncement
from app.models.trip import (
    DayOption,
    Expense,
    ExpenseSplit,
    ItineraryItem,
    RouteSegment,
    Trip,
    TripDay,
    TripMember,
    TripSettlement,
    TripShare,
)
from app.models.user import ApiToken, InviteCode, User

__all__ = [
    "AnnouncementLevel",
    "ApiToken",
    "ChecklistGroup",
    "ChecklistList",
    "DayOption",
    "Expense",
    "ExpenseCategory",
    "ExpenseSplit",
    "ExpenseSplitType",
    "InviteCode",
    "ItemType",
    "ItineraryItem",
    "OAUTH_MODELS",
    "OAuthAuthRequest",
    "OAuthAuthorizationCode",
    "OAuthClient",
    "OAuthGrant",
    "OAuthToken",
    "RouteProfile",
    "RouteSegment",
    "SystemAnnouncement",
    "Trip",
    "TripChecklistItem",
    "TripDay",
    "TripMember",
    "TripSettlement",
    "TripShare",
    "TripStatus",
    "User",
    "UserRole",
]
