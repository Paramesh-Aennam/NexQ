"""Advance appointment slot booking & cancellation REST endpoints (backwards compatible)."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from psycopg import AsyncConnection

from app.db import get_db
from app.modules.appointments import service
from app.modules.appointments.schemas import BookAppointmentRequest
from app.security import ensure_customer_profile, require_role

router = APIRouter(prefix="/api/v1", tags=["Appointments"])


@router.get("/queues/{queue_id}/slots")
async def queue_slots(
    queue_id: UUID,
    slot_date: date = Query(default_factory=lambda: datetime.now(timezone.utc).date()),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.get_queue_slots(conn, queue_id, slot_date)


@router.post("/appointments", status_code=201)
async def create_appointment(
    req: BookAppointmentRequest,
    user: dict[str, Any] = Depends(require_role("CUSTOMER")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    customer_id = await ensure_customer_profile(conn, user)
    return await service.book_appointment(conn, customer_id, req)


@router.get("/appointments/my")
async def my_appointments(
    user: dict[str, Any] = Depends(require_role("CUSTOMER")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    customer_id = await ensure_customer_profile(conn, user)
    appointments = await service.list_my_appointments(conn, customer_id)
    return {"appointments": appointments}


@router.post("/appointments/{appointment_id}/cancel")
async def cancel_appointment(
    appointment_id: UUID,
    user: dict[str, Any] = Depends(require_role("CUSTOMER")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    customer_id = await ensure_customer_profile(conn, user)
    return await service.cancel_appointment(conn, customer_id, appointment_id)
