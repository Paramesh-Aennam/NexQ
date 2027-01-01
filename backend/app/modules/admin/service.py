"""Platform Super Admin service functions: full control across businesses, owners, queues, users, rewards, sectors & reviews."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from psycopg import AsyncConnection

from app.errors import AppError
from app.ml_predictor import model_cache
from app.modules.admin.schemas import (
    AdminBusinessStatusRequest,
    AdminCreateRewardRequest,
    AdminCreateUserRequest,
    AdminUpdateUserRequest,
)
from app.security import hash_password


def _cleanup_queue_models(queue_ids: list[UUID]) -> None:
    for qid in queue_ids:
        model_cache.model_file_path(qid).unlink(missing_ok=True)
        model_cache.evict(qid)


async def get_admin_overview(conn: AsyncConnection) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                COUNT(*)::int AS total_users,
                COUNT(*) FILTER (WHERE role = 'OWNER')::int AS owners_count,
                COUNT(*) FILTER (WHERE role = 'STAFF')::int AS staff_count,
                COUNT(*) FILTER (WHERE role = 'CUSTOMER')::int AS customers_count,
                COUNT(*) FILTER (WHERE role = 'ADMIN')::int AS admins_count
            FROM users
            WHERE is_guest = FALSE;
            """
        )
        u_stats = await cur.fetchone()

        await cur.execute(
            """
            SELECT
                COUNT(*)::int AS businesses_count,
                COUNT(*) FILTER (WHERE approval_status = 'APPROVED')::int AS approved_businesses,
                COUNT(*) FILTER (WHERE approval_status = 'SUSPENDED')::int AS suspended_businesses
            FROM businesses;
            """
        )
        b_stats = await cur.fetchone()

        await cur.execute(
            """
            SELECT
                COUNT(*)::int AS queues_count,
                COALESCE(SUM(waiting_count), 0)::int AS active_waiting
            FROM queues;
            """
        )
        q_stats = await cur.fetchone()

        await cur.execute(
            """
            SELECT COUNT(*)::int AS served_today
            FROM queue_tickets
            WHERE status = 'COMPLETED' AND completed_at >= CURRENT_DATE;
            """
        )
        t_stats = await cur.fetchone()

        await cur.execute("SELECT COUNT(*)::int AS rewards_count FROM rewards WHERE is_active = TRUE;")
        r_count = int((await cur.fetchone())["rewards_count"])

        await cur.execute("SELECT COUNT(*)::int AS sectors_count FROM sectors;")
        s_count = int((await cur.fetchone())["sectors_count"])

        await cur.execute(
            "SELECT COUNT(*)::int AS reviews_count FROM service_logs_and_feedback WHERE star_rating IS NOT NULL;"
        )
        rev_count = int((await cur.fetchone())["reviews_count"])

    return {
        "counts": {
            "users": int(u_stats["total_users"]),
            "owners": int(u_stats["owners_count"]),
            "staff": int(u_stats["staff_count"]),
            "customers": int(u_stats["customers_count"]),
            "admins": int(u_stats["admins_count"]),
            "businesses": int(b_stats["businesses_count"]),
            "approved_businesses": int(b_stats["approved_businesses"]),
            "suspended_businesses": int(b_stats["suspended_businesses"]),
            "queues": int(q_stats["queues_count"]),
            "active_waiting": int(q_stats["active_waiting"]),
            "served_today": int(t_stats["served_today"]),
            "rewards": r_count,
            "sectors": s_count,
            "reviews": rev_count,
        }
    }


async def list_all_businesses(conn: AsyncConnection) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT b.business_id, b.owner_id, b.name, b.category::text AS category, b.address,
                   b.is_open, b.operating_hours, b.approval_status, b.is_verified,
                   b.reputation_score, b.total_ratings, b.created_at,
                   u.name AS owner_name, u.email AS owner_email,
                   COALESCE(qc.queue_count, 0)::int AS queue_count,
                   COALESCE(qc.waiting_count, 0)::int AS waiting_count,
                   COALESCE(cc.counter_count, 0)::int AS counter_count,
                   COALESCE(sc.staff_count, 0)::int AS staff_count
            FROM businesses b
            JOIN users u ON u.user_id = b.owner_id
            LEFT JOIN (
                SELECT business_id, COUNT(*)::int AS queue_count,
                       COALESCE(SUM(waiting_count), 0)::int AS waiting_count
                FROM queues
                GROUP BY business_id
            ) qc ON qc.business_id = b.business_id
            LEFT JOIN (
                SELECT business_id, COUNT(*)::int AS counter_count
                FROM counters
                GROUP BY business_id
            ) cc ON cc.business_id = b.business_id
            LEFT JOIN (
                SELECT business_id, COUNT(*)::int AS staff_count
                FROM staff
                GROUP BY business_id
            ) sc ON sc.business_id = b.business_id
            ORDER BY b.created_at DESC;
            """
        )
        rows = await cur.fetchall()
    return {
        "count": len(rows),
        "businesses": [
            {
                "business_id": str(r["business_id"]),
                "owner_id": str(r["owner_id"]),
                "name": r["name"],
                "category": r["category"],
                "address": r["address"],
                "is_open": bool(r["is_open"]),
                "operating_hours": r["operating_hours"],
                "approval_status": r["approval_status"],
                "is_verified": bool(r["is_verified"]),
                "reputation_score": float(r["reputation_score"]),
                "total_ratings": int(r["total_ratings"]),
                "owner_name": r["owner_name"],
                "owner_email": r["owner_email"],
                "queue_count": int(r["queue_count"]),
                "counter_count": int(r["counter_count"]),
                "staff_count": int(r["staff_count"]),
                "waiting_count": int(r["waiting_count"]),
                "created_at": r["created_at"].isoformat(),
            }
            for r in rows
        ],
    }


async def update_business_status(
    conn: AsyncConnection,
    business_id: UUID,
    req: AdminBusinessStatusRequest,
) -> dict[str, Any]:
    sets = ["approval_status = %s"]
    params: list[Any] = [req.approval_status]
    if req.is_verified is not None:
        sets.append("is_verified = %s")
        params.append(req.is_verified)
    if req.is_open is not None:
        sets.append("is_open = %s")
        params.append(req.is_open)
    params.append(business_id)

    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            UPDATE businesses
            SET {", ".join(sets)}
            WHERE business_id = %s
            RETURNING business_id, name, category::text AS category, approval_status, is_verified, is_open;
            """,
            params,
        )
        row = await cur.fetchone()
    if row is None:
        raise AppError("NOT_FOUND", "Business not found.", 404)
    await conn.commit()
    return {
        "business": {
            "business_id": str(row["business_id"]),
            "name": row["name"],
            "category": row["category"],
            "approval_status": row["approval_status"],
            "is_verified": bool(row["is_verified"]),
            "is_open": bool(row["is_open"]),
        }
    }


async def assign_business_owner(
    conn: AsyncConnection,
    business_id: UUID,
    owner_id: UUID,
) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT user_id, name, email, role::text AS role FROM users WHERE user_id = %s;",
            (owner_id,),
        )
        owner = await cur.fetchone()
        if owner is None:
            raise AppError("NOT_FOUND", "Target owner user not found.", 404)
        if owner["role"] not in ("OWNER", "ADMIN"):
            raise AppError(
                "VALIDATION_ERROR",
                "Target user must have OWNER or ADMIN role to control a business.",
                422,
            )

        await cur.execute(
            """
            UPDATE businesses
            SET owner_id = %s
            WHERE business_id = %s
            RETURNING business_id, name;
            """,
            (owner_id, business_id),
        )
        biz = await cur.fetchone()
    if biz is None:
        raise AppError("NOT_FOUND", "Business not found.", 404)
    await conn.commit()
    return {
        "business": {
            "business_id": str(biz["business_id"]),
            "name": biz["name"],
            "owner_id": str(owner["user_id"]),
            "owner_name": owner["name"],
            "owner_email": owner["email"],
        }
    }


async def admin_delete_business(conn: AsyncConnection, business_id: UUID) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT business_id FROM businesses WHERE business_id = %s;",
            (business_id,),
        )
        if await cur.fetchone() is None:
            raise AppError("NOT_FOUND", "Business not found.", 404)
        await cur.execute("SELECT queue_id FROM queues WHERE business_id = %s;", (business_id,))
        queue_ids = [r["queue_id"] for r in await cur.fetchall()]
        await cur.execute(
            "UPDATE counters SET current_ticket_id = NULL WHERE business_id = %s;",
            (business_id,),
        )
        await cur.execute("DELETE FROM businesses WHERE business_id = %s;", (business_id,))
    await conn.commit()
    _cleanup_queue_models(queue_ids)
    return {"deleted": True, "business_id": str(business_id)}


async def list_all_queues(conn: AsyncConnection) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT q.queue_id, q.queue_number, q.business_id, b.name AS business_name,
                   b.category::text AS category, q.service_type, q.waiting_count,
                   q.is_gatekeeper_paused, q.rolling_avg_service_mins,
                   COALESCE(ac.cnt, 0)::int AS active_counters,
                   COALESCE(m.algorithm, 'ColdStart') AS ml_algorithm
            FROM queues q
            JOIN businesses b ON b.business_id = q.business_id
            LEFT JOIN (
                SELECT queue_id, COUNT(*) AS cnt FROM counters WHERE status = 'ACTIVE' GROUP BY queue_id
            ) ac ON ac.queue_id = q.queue_id
            LEFT JOIN per_queue_regression_models m ON m.queue_id = q.queue_id
            ORDER BY q.queue_number ASC;
            """
        )
        rows = await cur.fetchall()
    return {
        "count": len(rows),
        "queues": [
            {
                "queue_id": str(r["queue_id"]),
                "queue_number": int(r["queue_number"]),
                "business_id": str(r["business_id"]),
                "business_name": r["business_name"],
                "category": r["category"],
                "service_type": r["service_type"],
                "waiting_count": int(r["waiting_count"]),
                "active_counters": int(r["active_counters"]),
                "is_gatekeeper_paused": bool(r["is_gatekeeper_paused"]),
                "rolling_avg_service_mins": round(float(r["rolling_avg_service_mins"]), 2),
                "ml_algorithm": r["ml_algorithm"],
            }
            for r in rows
        ],
    }


async def admin_delete_queue(conn: AsyncConnection, queue_id: UUID) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute("SELECT queue_id FROM queues WHERE queue_id = %s;", (queue_id,))
        if await cur.fetchone() is None:
            raise AppError("NOT_FOUND", "Queue not found.", 404)
        await cur.execute(
            "UPDATE counters SET current_ticket_id = NULL WHERE queue_id = %s;",
            (queue_id,),
        )
        await cur.execute("DELETE FROM queues WHERE queue_id = %s;", (queue_id,))
    await conn.commit()
    _cleanup_queue_models([queue_id])
    return {"deleted": True, "queue_id": str(queue_id)}


async def list_all_users(
    conn: AsyncConnection,
    role_filter: str | None = None,
) -> dict[str, Any]:
    where_sql = ""
    params: list[Any] = []
    if role_filter:
        where_sql = "WHERE u.role = %s::user_role"
        params.append(role_filter.upper())

    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT u.user_id, u.name, u.email, u.phone, u.role::text AS role,
                   u.is_guest, COALESCE(u.is_active, TRUE) AS is_active, u.created_at,
                   s.business_id AS staff_business_id,
                   sb.name AS staff_business_name
            FROM users u
            LEFT JOIN staff s ON s.user_id = u.user_id
            LEFT JOIN businesses sb ON sb.business_id = s.business_id
            {where_sql}
            ORDER BY
                CASE u.role::text
                    WHEN 'ADMIN' THEN 0
                    WHEN 'OWNER' THEN 1
                    WHEN 'STAFF' THEN 2
                    ELSE 3
                END,
                u.created_at DESC;
            """,
            params,
        )
        users = await cur.fetchall()

        await cur.execute(
            "SELECT owner_id, business_id, name FROM businesses ORDER BY created_at ASC;"
        )
        biz_rows = await cur.fetchall()

    by_owner: dict[UUID, list[dict[str, str]]] = {}
    for b in biz_rows:
        by_owner.setdefault(b["owner_id"], []).append(
            {"business_id": str(b["business_id"]), "name": b["name"]}
        )

    return {
        "count": len(users),
        "users": [
            {
                "user_id": str(u["user_id"]),
                "name": u["name"],
                "email": u["email"],
                "phone": u["phone"],
                "role": u["role"],
                "is_guest": bool(u["is_guest"]),
                "is_active": bool(u["is_active"]),
                "staff_business_id": str(u["staff_business_id"]) if u["staff_business_id"] else None,
                "staff_business_name": u["staff_business_name"],
                "owned_businesses": by_owner.get(u["user_id"], []),
                "created_at": u["created_at"].isoformat(),
            }
            for u in users
        ],
    }


async def admin_create_user(
    conn: AsyncConnection,
    req: AdminCreateUserRequest,
) -> dict[str, Any]:
    if req.role == "STAFF" and req.business_id is None:
        raise AppError("VALIDATION_ERROR", "business_id is required when creating a STAFF user.", 422)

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
            INSERT INTO users (name, phone, email, password_hash, role, language, is_active)
            VALUES (%s, %s, %s, %s, %s::user_role, %s::ui_language, TRUE)
            RETURNING user_id, created_at;
            """,
            (name_clean, phone_clean, email_clean, pw_hash, req.role, req.language),
        )
        u_row = await cur.fetchone()
        uid = u_row["user_id"]

        if req.role in ("CUSTOMER", "ADMIN"):
            await cur.execute(
                """
                INSERT INTO customer_profiles (user_id, on_time_streak, loyalty_points, badges, preferences)
                VALUES (%s, 0, 0, '[]'::jsonb, '{"audio_chime": true}'::jsonb)
                ON CONFLICT (user_id) DO NOTHING;
                """,
                (uid,),
            )
        elif req.role == "STAFF":
            await cur.execute(
                "SELECT business_id FROM businesses WHERE business_id = %s;",
                (req.business_id,),
            )
            if await cur.fetchone() is None:
                raise AppError("NOT_FOUND", "Target business_id not found.", 404)
            await cur.execute(
                """
                INSERT INTO staff (user_id, business_id, name, role, phone)
                VALUES (%s, %s, %s, %s::staff_role, %s);
                """,
                (uid, req.business_id, name_clean, req.staff_role, phone_clean),
            )

    await conn.commit()
    return {
        "user": {
            "user_id": str(uid),
            "name": name_clean,
            "email": email_clean,
            "phone": phone_clean,
            "role": req.role,
            "is_active": True,
            "created_at": u_row["created_at"].isoformat(),
        }
    }


async def admin_update_user(
    conn: AsyncConnection,
    target_user_id: UUID,
    actor_user_id: UUID,
    req: AdminUpdateUserRequest,
) -> dict[str, Any]:
    if target_user_id == actor_user_id:
        if req.is_active is False or (req.role is not None and req.role != "ADMIN"):
            raise AppError(
                "FORBIDDEN",
                "Cannot deactivate or demote your own active admin account.",
                409,
            )

    sets: list[str] = []
    params: list[Any] = []
    if req.name is not None:
        sets.append("name = %s")
        params.append(req.name.strip())
    if req.role is not None:
        sets.append("role = %s::user_role")
        params.append(req.role)
    if req.is_active is not None:
        sets.append("is_active = %s")
        params.append(req.is_active)

    if not sets:
        raise AppError("VALIDATION_ERROR", "No user fields provided to update.", 422)

    params.append(target_user_id)
    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            UPDATE users
            SET {", ".join(sets)}
            WHERE user_id = %s
            RETURNING user_id, name, email, phone, role::text AS role, COALESCE(is_active, TRUE) AS is_active;
            """,
            params,
        )
        row = await cur.fetchone()
        if row is None:
            raise AppError("NOT_FOUND", "User not found.", 404)
        if row["role"] in ("CUSTOMER", "ADMIN"):
            await cur.execute(
                """
                INSERT INTO customer_profiles (user_id, on_time_streak, loyalty_points, badges, preferences)
                VALUES (%s, 0, 0, '[]'::jsonb, '{"audio_chime": true}'::jsonb)
                ON CONFLICT (user_id) DO NOTHING;
                """,
                (target_user_id,),
            )
    await conn.commit()
    return {
        "user": {
            "user_id": str(row["user_id"]),
            "name": row["name"],
            "email": row["email"],
            "phone": row["phone"],
            "role": row["role"],
            "is_active": bool(row["is_active"]),
        }
    }


async def admin_delete_user(
    conn: AsyncConnection,
    target_user_id: UUID,
    actor_user_id: UUID,
) -> dict[str, Any]:
    if target_user_id == actor_user_id:
        raise AppError("FORBIDDEN", "Cannot delete your own active admin account.", 409)

    async with conn.cursor() as cur:
        await cur.execute("SELECT user_id FROM users WHERE user_id = %s;", (target_user_id,))
        if await cur.fetchone() is None:
            raise AppError("NOT_FOUND", "User not found.", 404)
        await cur.execute(
            """
            SELECT q.queue_id
            FROM queues q
            JOIN businesses b ON b.business_id = q.business_id
            WHERE b.owner_id = %s;
            """,
            (target_user_id,),
        )
        queue_ids = [r["queue_id"] for r in await cur.fetchall()]
        await cur.execute(
            """
            UPDATE counters SET current_ticket_id = NULL
            WHERE business_id IN (SELECT business_id FROM businesses WHERE owner_id = %s);
            """,
            (target_user_id,),
        )
        await cur.execute("DELETE FROM users WHERE user_id = %s;", (target_user_id,))
    await conn.commit()
    _cleanup_queue_models(queue_ids)
    return {"deleted": True, "user_id": str(target_user_id)}


async def list_all_rewards(conn: AsyncConnection) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT r.reward_id, r.business_id, b.name AS business_name,
                   r.name, r.points_required, r.type::text AS type,
                   r.description, r.is_active, r.created_at
            FROM rewards r
            LEFT JOIN businesses b ON b.business_id = r.business_id
            ORDER BY r.created_at DESC;
            """
        )
        rows = await cur.fetchall()
    return {
        "count": len(rows),
        "rewards": [
            {
                "reward_id": str(r["reward_id"]),
                "business_id": str(r["business_id"]) if r["business_id"] else None,
                "business_name": r["business_name"],
                "name": r["name"],
                "points_required": int(r["points_required"]),
                "type": r["type"],
                "description": r["description"],
                "is_active": bool(r["is_active"]),
                "created_at": r["created_at"].isoformat(),
            }
            for r in rows
        ],
    }


async def admin_create_reward(
    conn: AsyncConnection,
    req: AdminCreateRewardRequest,
) -> dict[str, Any]:
    async with conn.cursor() as cur:
        if req.business_id is not None:
            await cur.execute(
                "SELECT business_id FROM businesses WHERE business_id = %s;",
                (req.business_id,),
            )
            if await cur.fetchone() is None:
                raise AppError("NOT_FOUND", "Target business not found.", 404)
        await cur.execute(
            """
            INSERT INTO rewards (business_id, name, points_required, type, description, is_active)
            VALUES (%s, %s, %s, %s::reward_type, %s, TRUE)
            RETURNING reward_id, business_id, name, points_required, type::text AS type, description;
            """,
            (req.business_id, req.name.strip(), req.points_required, req.type, req.description.strip()),
        )
        row = await cur.fetchone()
    await conn.commit()
    return {
        "reward": {
            "reward_id": str(row["reward_id"]),
            "business_id": str(row["business_id"]) if row["business_id"] else None,
            "name": row["name"],
            "points_required": int(row["points_required"]),
            "type": row["type"],
            "description": row["description"],
        }
    }


async def admin_delete_reward(conn: AsyncConnection, reward_id: UUID) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute("DELETE FROM rewards WHERE reward_id = %s RETURNING reward_id;", (reward_id,))
        if await cur.fetchone() is None:
            raise AppError("NOT_FOUND", "Reward/promo not found.", 404)
    await conn.commit()
    return {"deleted": True, "reward_id": str(reward_id)}


async def admin_delete_sector(conn: AsyncConnection, sector_code: str) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute("SELECT sector_code FROM sectors WHERE sector_code = %s;", (sector_code,))
        if await cur.fetchone() is None:
            raise AppError("NOT_FOUND", "Sector not found.", 404)
        await cur.execute(
            "SELECT COUNT(*)::int AS cnt FROM businesses WHERE category = %s;",
            (sector_code,),
        )
        cnt = int((await cur.fetchone())["cnt"])
        if cnt > 0:
            raise AppError(
                "SECTOR_IN_USE",
                f"Cannot delete sector '{sector_code}' while {cnt} businesses still use it.",
                409,
            )
        await cur.execute("DELETE FROM sectors WHERE sector_code = %s;", (sector_code,))
    await conn.commit()
    return {"deleted": True, "sector_code": sector_code}


async def list_all_reviews(conn: AsyncConnection) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT sl.log_id, sl.business_id, b.name AS business_name,
                   u.name AS customer_name, sl.star_rating, sl.comment, sl.created_at
            FROM service_logs_and_feedback sl
            JOIN businesses b ON b.business_id = sl.business_id
            JOIN customer_profiles cp ON cp.customer_id = sl.customer_id
            JOIN users u ON u.user_id = cp.user_id
            WHERE sl.star_rating IS NOT NULL
            ORDER BY sl.created_at DESC
            LIMIT 100;
            """
        )
        rows = await cur.fetchall()
    return {
        "count": len(rows),
        "reviews": [
            {
                "log_id": str(r["log_id"]),
                "business_id": str(r["business_id"]),
                "business_name": r["business_name"],
                "customer_name": r["customer_name"],
                "star_rating": int(r["star_rating"]),
                "comment": r["comment"],
                "created_at": r["created_at"].isoformat(),
            }
            for r in rows
        ],
    }


async def admin_delete_review(conn: AsyncConnection, log_id: UUID) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            UPDATE service_logs_and_feedback
            SET star_rating = NULL, comment = NULL
            WHERE log_id = %s AND star_rating IS NOT NULL
            RETURNING business_id;
            """,
            (log_id,),
        )
        row = await cur.fetchone()
        if row is None:
            raise AppError("NOT_FOUND", "Review not found.", 404)
        biz_id = row["business_id"]
        await cur.execute(
            """
            UPDATE businesses
            SET
                reputation_score = COALESCE((
                    SELECT ROUND(AVG(star_rating)::numeric, 2)::float
                    FROM service_logs_and_feedback
                    WHERE business_id = %s AND star_rating IS NOT NULL
                ), 4.5),
                total_ratings = (
                    SELECT COUNT(*)::int
                    FROM service_logs_and_feedback
                    WHERE business_id = %s AND star_rating IS NOT NULL
                )
            WHERE business_id = %s;
            """,
            (biz_id, biz_id, biz_id),
        )
    await conn.commit()
    return {"deleted": True, "log_id": str(log_id)}
