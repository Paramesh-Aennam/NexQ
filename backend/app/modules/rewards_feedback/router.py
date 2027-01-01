"""Rewards and Feedback REST endpoints."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from psycopg import AsyncConnection

from app.db import get_db
from app.modules.notifications.hub import notification_hub
from app.modules.rewards_feedback import service
from app.modules.rewards_feedback.schemas import SubmitFeedbackRequest
from app.security import ensure_customer_profile, get_optional_user, is_platform_admin, require_role

router = APIRouter(prefix="/api/v1", tags=["Rewards & Feedback"])


@router.get("/rewards")
async def list_rewards(
    business_id: UUID | None = Query(None),
    user: dict[str, Any] | None = Depends(get_optional_user),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    customer_id = None
    if user and (user["role"] == "CUSTOMER" or is_platform_admin(user)):
        customer_id = await ensure_customer_profile(conn, user)
    return await service.get_rewards_overview(conn, customer_id, business_id)


@router.post("/rewards/{reward_id}/redeem")
async def redeem_reward(
    reward_id: UUID,
    user: dict[str, Any] = Depends(require_role("CUSTOMER")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    customer_id = await ensure_customer_profile(conn, user)
    return await service.redeem_reward(conn, customer_id, reward_id)


@router.post("/feedback")
async def submit_feedback(
    req: SubmitFeedbackRequest,
    user: dict[str, Any] = Depends(require_role("CUSTOMER")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    customer_id = await ensure_customer_profile(conn, user)
    result, queue_id = await service.submit_feedback(
        conn, customer_id, req.ticket_id, req.star_rating, req.comment
    )
    await notification_hub.publish(
        queue_id,
        "points_awarded",
        {
            "customer_id": str(customer_id),
            "points_awarded": result["points_awarded"],
            "new_loyalty_points": result["new_loyalty_points"],
            "new_badges": result["new_badges"],
        },
    )
    return result
