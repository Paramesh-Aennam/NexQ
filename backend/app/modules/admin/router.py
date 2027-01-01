"""REST routes for platform-wide Super Admin controls."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from psycopg import AsyncConnection

from app.cache import invalidate_live_queue_caches, invalidate_sector_caches
from app.db import get_db
from app.modules.admin import service
from app.modules.admin.schemas import (
    AdminAssignOwnerRequest,
    AdminBusinessStatusRequest,
    AdminCreateBusinessRequest,
    AdminCreateRewardRequest,
    AdminCreateUserRequest,
    AdminUpdateUserRequest,
)
from app.modules.ml_engine.service import create_owner_business
from app.security import require_admin

router = APIRouter(prefix="/api/v1/admin", tags=["Platform Admin"])


@router.get("/overview")
async def admin_overview(
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.get_admin_overview(conn)


@router.get("/businesses")
async def list_all_businesses(
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.list_all_businesses(conn)


@router.post("/businesses", status_code=201)
async def create_business_for_owner(
    req: AdminCreateBusinessRequest,
    admin_user: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    target_owner_id = req.owner_id or admin_user["user_id"]
    res = await create_owner_business(
        conn=conn,
        owner_user_id=target_owner_id,
        name=req.name,
        sector_name=req.sector_name,
        address=req.address,
        lat=req.lat,
        lng=req.lng,
        operating_hours=req.operating_hours,
        service_type=req.service_type,
        default_service_mins=req.default_service_mins,
        num_counters=req.num_counters,
    )
    invalidate_sector_caches()
    invalidate_live_queue_caches()
    return res


@router.patch("/businesses/{business_id}/status")
async def moderate_business(
    business_id: UUID,
    req: AdminBusinessStatusRequest,
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.update_business_status(conn, business_id, req)
    invalidate_sector_caches()
    invalidate_live_queue_caches()
    return res


@router.patch("/businesses/{business_id}/owner")
async def reassign_business_owner(
    business_id: UUID,
    req: AdminAssignOwnerRequest,
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.assign_business_owner(conn, business_id, req.owner_id)
    invalidate_live_queue_caches()
    return res


@router.delete("/businesses/{business_id}")
async def delete_business_admin(
    business_id: UUID,
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.admin_delete_business(conn, business_id)
    invalidate_sector_caches()
    invalidate_live_queue_caches()
    return res


@router.get("/queues")
async def list_all_queues(
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.list_all_queues(conn)


@router.delete("/queues/{queue_id}")
async def delete_queue_admin(
    queue_id: UUID,
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.admin_delete_queue(conn, queue_id)
    invalidate_live_queue_caches()
    return res


@router.get("/users")
async def list_users_admin(
    role: str | None = Query(None),
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.list_all_users(conn, role)


@router.post("/users", status_code=201)
async def create_user_admin(
    req: AdminCreateUserRequest,
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.admin_create_user(conn, req)


@router.patch("/users/{user_id}")
async def update_user_admin(
    user_id: UUID,
    req: AdminUpdateUserRequest,
    admin_user: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.admin_update_user(conn, user_id, admin_user["user_id"], req)


@router.delete("/users/{user_id}")
async def delete_user_admin(
    user_id: UUID,
    admin_user: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.admin_delete_user(conn, user_id, admin_user["user_id"])
    invalidate_sector_caches()
    invalidate_live_queue_caches()
    return res


@router.get("/rewards")
async def list_rewards_admin(
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.list_all_rewards(conn)


@router.post("/rewards", status_code=201)
async def create_reward_admin(
    req: AdminCreateRewardRequest,
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.admin_create_reward(conn, req)


@router.delete("/rewards/{reward_id}")
async def delete_reward_admin(
    reward_id: UUID,
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.admin_delete_reward(conn, reward_id)


@router.delete("/sectors/{sector_code}")
async def delete_sector_admin(
    sector_code: str,
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.admin_delete_sector(conn, sector_code)
    invalidate_sector_caches()
    return res


@router.get("/reviews")
async def list_reviews_admin(
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.list_all_reviews(conn)


@router.delete("/reviews/{log_id}")
async def delete_review_admin(
    log_id: UUID,
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.admin_delete_review(conn, log_id)
    invalidate_live_queue_caches()
    return res
