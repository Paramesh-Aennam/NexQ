"""Owner analytics, business/sector creation & ML model retraining REST endpoints."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from psycopg import AsyncConnection
from pydantic import BaseModel, Field

from app.cache import invalidate_live_queue_caches, invalidate_sector_caches
from app.db import get_db
from app.errors import AppError
from app.modules.ml_engine import service
from app.security import is_platform_admin, require_role

router = APIRouter(prefix="/api/v1/owner", tags=["Owner & ML Retraining"])


class CreateBusinessRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    sector_name: str = Field(..., min_length=2, max_length=64)
    address: str = Field(..., min_length=3, max_length=300)
    lat: float = Field(17.3850, ge=-90.0, le=90.0)
    lng: float = Field(78.4867, ge=-180.0, le=180.0)
    operating_hours: str = Field("09:00 - 20:00", max_length=100)
    service_type: str = Field(..., min_length=2, max_length=120)
    default_service_mins: float = Field(6.0, gt=0.5, le=120.0)
    num_counters: int = Field(2, ge=1, le=10)
    owner_id: UUID | None = None


@router.get("/dashboard")
async def owner_dashboard(
    business_id: UUID | None = Query(None),
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.get_owner_dashboard(conn, user, business_id)


@router.post("/businesses", status_code=201)
async def create_business(
    req: CreateBusinessRequest,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    target_owner_id = user["user_id"]
    if req.owner_id is not None and req.owner_id != user["user_id"]:
        if not is_platform_admin(user):
            raise AppError("FORBIDDEN", "Only platform admins can assign businesses to another owner.", 403)
        target_owner_id = req.owner_id

    res = await service.create_owner_business(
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


@router.post("/queues/{queue_id}/retrain")
async def retrain_queue(
    queue_id: UUID,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.retrain_queue_model(conn, queue_id, user)
    invalidate_live_queue_caches()
    return res
