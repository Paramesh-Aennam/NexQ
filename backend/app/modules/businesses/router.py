"""REST routes for business settings, service/counter/staff/reward CRUD."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends
from psycopg import AsyncConnection

from app.cache import invalidate_live_queue_caches, invalidate_sector_caches
from app.db import get_db
from app.modules.businesses import service
from app.modules.businesses.schemas import (
    CreateBusinessRewardRequest,
    CreateBusinessStaffRequest,
    CreateCounterRequest,
    CreateQueueServiceRequest,
    UpdateBusinessSettingsRequest,
)
from app.security import require_role

router = APIRouter(prefix="/api/v1", tags=["Businesses"])


@router.patch("/businesses/{business_id}/settings")
async def update_business_settings(
    business_id: UUID,
    req: UpdateBusinessSettingsRequest,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.update_business_settings(conn, business_id, user, req)
    invalidate_live_queue_caches()
    return res


@router.delete("/businesses/{business_id}")
async def delete_business(
    business_id: UUID,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.delete_business(conn, business_id, user)
    invalidate_sector_caches()
    invalidate_live_queue_caches()
    return res


@router.post("/businesses/{business_id}/queues", status_code=201)
async def create_business_queue(
    business_id: UUID,
    req: CreateQueueServiceRequest,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.add_queue_service(conn, business_id, user, req)
    invalidate_live_queue_caches()
    return res


@router.delete("/businesses/{business_id}/queues/{queue_id}")
async def delete_business_queue(
    business_id: UUID,
    queue_id: UUID,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.delete_queue_service(conn, business_id, queue_id, user)
    invalidate_live_queue_caches()
    return res


@router.post("/businesses/{business_id}/counters", status_code=201)
async def create_business_counter(
    business_id: UUID,
    req: CreateCounterRequest,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.add_counter(conn, business_id, user, req)
    invalidate_live_queue_caches()
    return res


@router.get("/businesses/{business_id}/staff")
async def list_business_staff(
    business_id: UUID,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.list_business_staff(conn, business_id, user)


@router.post("/businesses/{business_id}/staff", status_code=201)
async def create_business_staff(
    business_id: UUID,
    req: CreateBusinessStaffRequest,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.create_business_staff(conn, business_id, user, req)


@router.delete("/businesses/{business_id}/staff/{staff_id}")
async def delete_business_staff(
    business_id: UUID,
    staff_id: UUID,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.delete_business_staff(conn, business_id, staff_id, user)


@router.post("/businesses/{business_id}/rewards", status_code=201)
async def create_business_reward(
    business_id: UUID,
    req: CreateBusinessRewardRequest,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.create_business_reward(conn, business_id, user, req)


@router.delete("/businesses/{business_id}/rewards/{reward_id}")
async def delete_business_reward(
    business_id: UUID,
    reward_id: UUID,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.delete_business_reward(conn, business_id, reward_id, user)
