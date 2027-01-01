"""Business management, dynamic crowd thresholds, service/counter CRUD & admin moderation."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from psycopg import AsyncConnection

from app.errors import AppError
from app.ml_predictor import model_cache
from app.modules.businesses.schemas import (
    CreateBusinessRewardRequest,
    CreateBusinessStaffRequest,
    CreateCounterRequest,
    CreateQueueServiceRequest,
    UpdateBusinessSettingsRequest,
)
from app.security import hash_password, is_platform_admin


def _cleanup_queue_models(queue_ids: list[UUID]) -> None:
    for qid in queue_ids:
        model_cache.model_file_path(qid).unlink(missing_ok=True)
        model_cache.evict(qid)


async def _assert_business_owner(
    conn: AsyncConnection, business_id: UUID, user: dict[str, Any]
) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT business_id, owner_id, name FROM businesses WHERE business_id = %s;",
            (business_id,),
        )
        biz = await cur.fetchone()
    if biz is None:
        raise AppError("NOT_FOUND", "Business not found.", 404)
    if not is_platform_admin(user) and biz["owner_id"] != user["user_id"]:
        raise AppError("FORBIDDEN", "You do not own this business.", 403)
    return dict(biz)


async def update_business_settings(
    conn: AsyncConnection,
    business_id: UUID,
    user: dict[str, Any],
    req: UpdateBusinessSettingsRequest,
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    updates: list[str] = []
    params: list[Any] = []

    field_map = {
        "is_open": req.is_open,
        "operating_hours": req.operating_hours.strip() if req.operating_hours is not None else None,
        "holiday_note": req.holiday_note.strip() if req.holiday_note is not None else None,
        "green_max_waiting": req.green_max_waiting,
        "green_max_wait_mins": req.green_max_wait_mins,
        "amber_max_waiting": req.amber_max_waiting,
        "amber_max_wait_mins": req.amber_max_wait_mins,
    }
    for col, val in field_map.items():
        if val is not None:
            updates.append(f"{col} = %s")
            params.append(val)

    if not updates:
        raise AppError("VALIDATION_ERROR", "No business settings fields provided.", 422)

    params.append(business_id)
    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            UPDATE businesses
            SET {", ".join(updates)}
            WHERE business_id = %s
            RETURNING business_id, name, category::text AS category, is_open, operating_hours,
                      holiday_note, approval_status, is_verified,
                      green_max_waiting, green_max_wait_mins, amber_max_waiting, amber_max_wait_mins;
            """,
            params,
        )
        row = await cur.fetchone()
    await conn.commit()
    return {
        "business": {
            "business_id": str(row["business_id"]),
            "name": row["name"],
            "category": row["category"],
            "is_open": bool(row["is_open"]),
            "operating_hours": row["operating_hours"],
            "holiday_note": row["holiday_note"],
            "approval_status": row["approval_status"],
            "is_verified": bool(row["is_verified"]),
            "green_max_waiting": int(row["green_max_waiting"]),
            "green_max_wait_mins": float(row["green_max_wait_mins"]),
            "amber_max_waiting": int(row["amber_max_waiting"]),
            "amber_max_wait_mins": float(row["amber_max_wait_mins"]),
        }
    }


async def add_queue_service(
    conn: AsyncConnection,
    business_id: UUID,
    user: dict[str, Any],
    req: CreateQueueServiceRequest,
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT COALESCE(MAX(queue_number), 0)::int AS max_q FROM queues;"
        )
        next_q_num = int((await cur.fetchone())["max_q"]) + 1

        await cur.execute(
            "SELECT COALESCE(MAX(service_type_code), 0)::int AS max_code FROM queues WHERE business_id = %s;",
            (business_id,),
        )
        next_code = int((await cur.fetchone())["max_code"]) + 1

        await cur.execute(
            """
            INSERT INTO queues (
                queue_number, business_id, service_type, service_type_code,
                default_service_mins, rolling_avg_service_mins,
                morning_slot_capacity, afternoon_slot_capacity
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING queue_id, queue_number, service_type, default_service_mins,
                      morning_slot_capacity, afternoon_slot_capacity;
            """,
            (
                next_q_num,
                business_id,
                req.service_type.strip(),
                next_code,
                req.default_service_mins,
                req.default_service_mins,
                req.morning_slot_capacity,
                req.afternoon_slot_capacity,
            ),
        )
        q_row = await cur.fetchone()

        await cur.execute(
            "SELECT COALESCE(MAX(counter_number), 0)::int AS max_c FROM counters WHERE business_id = %s;",
            (business_id,),
        )
        base_c = int((await cur.fetchone())["max_c"])

        counters = []
        for idx in range(1, req.num_counters + 1):
            c_num = base_c + idx
            label = f"Counter {c_num}"
            await cur.execute(
                """
                INSERT INTO counters (business_id, queue_id, counter_number, label, status)
                VALUES (%s, %s, %s, %s, 'ACTIVE')
                RETURNING counter_id, counter_number, label, status::text AS status;
                """,
                (business_id, q_row["queue_id"], c_num, label),
            )
            c_row = await cur.fetchone()
            counters.append(dict(c_row))

    await conn.commit()
    return {
        "queue": {
            "queue_id": str(q_row["queue_id"]),
            "queue_number": int(q_row["queue_number"]),
            "service_type": q_row["service_type"],
            "default_service_mins": float(q_row["default_service_mins"]),
            "morning_slot_capacity": int(q_row["morning_slot_capacity"]),
            "afternoon_slot_capacity": int(q_row["afternoon_slot_capacity"]),
        },
        "counters": counters,
    }


async def delete_queue_service(
    conn: AsyncConnection,
    business_id: UUID,
    queue_id: UUID,
    user: dict[str, Any],
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT queue_id FROM queues WHERE queue_id = %s AND business_id = %s;",
            (queue_id, business_id),
        )
        if await cur.fetchone() is None:
            raise AppError("NOT_FOUND", "Queue not found for this business.", 404)

        await cur.execute(
            """
            SELECT COUNT(*)::int AS active_cnt
            FROM queue_tickets
            WHERE queue_id = %s AND status IN ('WAITING', 'CALLED');
            """,
            (queue_id,),
        )
        if int((await cur.fetchone())["active_cnt"]) > 0:
            raise AppError(
                "COUNTER_BUSY",
                "Cannot delete a queue while tickets are still waiting or called.",
                409,
            )

        await cur.execute(
            "UPDATE counters SET current_ticket_id = NULL WHERE queue_id = %s;",
            (queue_id,),
        )
        await cur.execute("DELETE FROM queues WHERE queue_id = %s;", (queue_id,))
    await conn.commit()
    _cleanup_queue_models([queue_id])
    return {"deleted": True, "queue_id": str(queue_id)}


async def delete_business(
    conn: AsyncConnection,
    business_id: UUID,
    user: dict[str, Any],
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    is_admin = is_platform_admin(user)

    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT queue_id FROM queues WHERE business_id = %s;",
            (business_id,),
        )
        q_rows = await cur.fetchall()
        queue_ids = [r["queue_id"] for r in q_rows]

        if not is_admin:
            await cur.execute(
                """
                SELECT COUNT(*)::int AS active_cnt
                FROM queue_tickets qt
                JOIN queues q ON q.queue_id = qt.queue_id
                WHERE q.business_id = %s AND qt.status IN ('WAITING', 'CALLED');
                """,
                (business_id,),
            )
            if int((await cur.fetchone())["active_cnt"]) > 0:
                raise AppError(
                    "COUNTER_BUSY",
                    "Cannot delete business while tickets are still waiting or called.",
                    409,
                )

        await cur.execute(
            "UPDATE counters SET current_ticket_id = NULL WHERE business_id = %s;",
            (business_id,),
        )
        await cur.execute("DELETE FROM businesses WHERE business_id = %s;", (business_id,))
    await conn.commit()
    _cleanup_queue_models(queue_ids)
    return {"deleted": True, "business_id": str(business_id)}


async def list_business_staff(
    conn: AsyncConnection,
    business_id: UUID,
    user: dict[str, Any],
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT s.staff_id, s.user_id, s.name, s.role::text AS role, s.phone,
                   s.created_at, u.email, COALESCE(u.is_active, TRUE) AS is_active
            FROM staff s
            JOIN users u ON u.user_id = s.user_id
            WHERE s.business_id = %s
            ORDER BY s.created_at ASC;
            """,
            (business_id,),
        )
        rows = await cur.fetchall()
    return {
        "business_id": str(business_id),
        "staff": [
            {
                "staff_id": str(r["staff_id"]),
                "user_id": str(r["user_id"]),
                "name": r["name"],
                "email": r["email"],
                "phone": r["phone"],
                "role": r["role"],
                "is_active": bool(r["is_active"]),
                "created_at": r["created_at"].isoformat(),
            }
            for r in rows
        ],
    }


async def create_business_staff(
    conn: AsyncConnection,
    business_id: UUID,
    user: dict[str, Any],
    req: CreateBusinessStaffRequest,
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    email_clean = req.email.strip().lower()
    phone_clean = req.phone.strip()
    name_clean = req.name.strip()

    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT user_id FROM users WHERE LOWER(email) = LOWER(%s) OR phone = %s;",
            (email_clean, phone_clean),
        )
        if await cur.fetchone() is not None:
            raise AppError(
                "EMAIL_OR_PHONE_EXISTS",
                "An account with that email or phone number already exists.",
                409,
            )

        pw_hash = hash_password(req.password)
        await cur.execute(
            """
            INSERT INTO users (name, phone, email, password_hash, role, language)
            VALUES (%s, %s, %s, %s, 'STAFF'::user_role, 'EN'::ui_language)
            RETURNING user_id, created_at;
            """,
            (name_clean, phone_clean, email_clean, pw_hash),
        )
        u_row = await cur.fetchone()

        await cur.execute(
            """
            INSERT INTO staff (user_id, business_id, name, role, phone)
            VALUES (%s, %s, %s, %s::staff_role, %s)
            RETURNING staff_id, created_at;
            """,
            (u_row["user_id"], business_id, name_clean, req.staff_role, phone_clean),
        )
        s_row = await cur.fetchone()
    await conn.commit()
    return {
        "staff": {
            "staff_id": str(s_row["staff_id"]),
            "user_id": str(u_row["user_id"]),
            "name": name_clean,
            "email": email_clean,
            "phone": phone_clean,
            "role": req.staff_role,
            "is_active": True,
            "created_at": s_row["created_at"].isoformat(),
        }
    }


async def delete_business_staff(
    conn: AsyncConnection,
    business_id: UUID,
    staff_id: UUID,
    user: dict[str, Any],
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT staff_id, user_id FROM staff WHERE staff_id = %s AND business_id = %s;",
            (staff_id, business_id),
        )
        s_row = await cur.fetchone()
        if s_row is None:
            raise AppError("NOT_FOUND", "Staff member not found for this business.", 404)
        await cur.execute("UPDATE counters SET staff_id = NULL WHERE staff_id = %s;", (staff_id,))
        await cur.execute("DELETE FROM staff WHERE staff_id = %s;", (staff_id,))
        await cur.execute("DELETE FROM users WHERE user_id = %s;", (s_row["user_id"],))
    await conn.commit()
    return {"deleted": True, "staff_id": str(staff_id)}


async def create_business_reward(
    conn: AsyncConnection,
    business_id: UUID,
    user: dict[str, Any],
    req: CreateBusinessRewardRequest,
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            INSERT INTO rewards (business_id, name, points_required, type, description, is_active)
            VALUES (%s, %s, %s, %s::reward_type, %s, TRUE)
            RETURNING reward_id, business_id, name, points_required, type::text AS type, description;
            """,
            (business_id, req.name.strip(), req.points_required, req.type, req.description.strip()),
        )
        row = await cur.fetchone()
    await conn.commit()
    return {
        "reward": {
            "reward_id": str(row["reward_id"]),
            "business_id": str(row["business_id"]),
            "name": row["name"],
            "points_required": int(row["points_required"]),
            "type": row["type"],
            "description": row["description"],
        }
    }


async def delete_business_reward(
    conn: AsyncConnection,
    business_id: UUID,
    reward_id: UUID,
    user: dict[str, Any],
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT reward_id FROM rewards WHERE reward_id = %s AND business_id = %s;",
            (reward_id, business_id),
        )
        if await cur.fetchone() is None:
            raise AppError("NOT_FOUND", "Reward/offer not found for this business.", 404)
        await cur.execute("DELETE FROM rewards WHERE reward_id = %s;", (reward_id,))
    await conn.commit()
    return {"deleted": True, "reward_id": str(reward_id)}


async def add_counter(
    conn: AsyncConnection,
    business_id: UUID,
    user: dict[str, Any],
    req: CreateCounterRequest,
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT queue_id FROM queues WHERE queue_id = %s AND business_id = %s;",
            (req.queue_id, business_id),
        )
        if await cur.fetchone() is None:
            raise AppError("NOT_FOUND", "Queue not found for this business.", 404)

        await cur.execute(
            "SELECT COALESCE(MAX(counter_number), 0)::int AS max_c FROM counters WHERE business_id = %s;",
            (business_id,),
        )
        next_num = int((await cur.fetchone())["max_c"]) + 1
        label = (req.label or "").strip() or f"Counter {next_num}"

        await cur.execute(
            """
            INSERT INTO counters (business_id, queue_id, counter_number, label, status)
            VALUES (%s, %s, %s, %s, 'ACTIVE')
            RETURNING counter_id, queue_id, counter_number, label, status::text AS status;
            """,
            (business_id, req.queue_id, next_num, label),
        )
        row = await cur.fetchone()
    await conn.commit()
    return {
        "counter": {
            "counter_id": int(row["counter_id"]),
            "queue_id": str(row["queue_id"]),
            "counter_number": int(row["counter_number"]),
            "label": row["label"],
            "status": row["status"],
        }
    }
