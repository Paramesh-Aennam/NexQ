"""Integration tests for Individual Owner Isolation, Self-Service Business/Staff CRUD & Super-Admin Powers."""

from __future__ import annotations

import pytest

from tests.conftest import login_as


@pytest.mark.asyncio
async def test_individual_owner_isolation_and_cross_tenant_blocks(api_client):
    hospital_owner = await login_as(api_client, "owner@nexq.app")
    tech_owner = await login_as(api_client, "owner.tech@nexq.app")

    h_dash = (
        await api_client.get("/api/v1/owner/dashboard", headers=hospital_owner["headers"])
    ).json()
    t_dash = (
        await api_client.get("/api/v1/owner/dashboard", headers=tech_owner["headers"])
    ).json()

    assert len(h_dash["businesses"]) == 1
    assert "Apollo" in h_dash["businesses"][0]["name"]

    assert len(t_dash["businesses"]) == 1
    assert "iFix" in t_dash["businesses"][0]["name"]

    ifix_id = t_dash["businesses"][0]["business_id"]
    ifix_queue_id = t_dash["queues"][0]["queue_id"]

    # Hospital owner cannot view tech owner's dashboard, staff workspace, staff list, or counters
    assert (
        await api_client.get(
            f"/api/v1/owner/dashboard?business_id={ifix_id}",
            headers=hospital_owner["headers"],
        )
    ).status_code == 403
    assert (
        await api_client.get(
            f"/api/v1/staff/workspace?business_id={ifix_id}",
            headers=hospital_owner["headers"],
        )
    ).status_code == 403
    assert (
        await api_client.get(
            f"/api/v1/businesses/{ifix_id}/staff",
            headers=hospital_owner["headers"],
        )
    ).status_code == 403
    assert (
        await api_client.patch(
            f"/api/v1/businesses/{ifix_id}/settings",
            json={"is_open": False},
            headers=hospital_owner["headers"],
        )
    ).status_code == 403
    assert (
        await api_client.post(
            f"/api/v1/businesses/{ifix_id}/queues",
            json={"service_type": "Unauthorized Queue", "default_service_mins": 5.0},
            headers=hospital_owner["headers"],
        )
    ).status_code == 403
    assert (
        await api_client.patch(
            f"/api/v1/staff/queues/{ifix_queue_id}/gatekeeper",
            json={"is_paused": True},
            headers=hospital_owner["headers"],
        )
    ).status_code == 403
    assert (
        await api_client.post(
            f"/api/v1/owner/queues/{ifix_queue_id}/retrain",
            headers=hospital_owner["headers"],
        )
    ).status_code == 403
    assert (
        await api_client.delete(
            f"/api/v1/businesses/{ifix_id}",
            headers=hospital_owner["headers"],
        )
    ).status_code == 403

    # Owners manage their business rather than joining customer queues directly
    assert (
        await api_client.post(
            f"/api/v1/queues/{ifix_queue_id}/join",
            json={"is_priority_pass": False},
            headers=hospital_owner["headers"],
        )
    ).status_code == 403


@pytest.mark.asyncio
async def test_owner_self_signup_add_businesses_and_staff_crud(api_client):
    reg = await api_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Self Owner",
            "email": "self.owner@nexq.app",
            "phone": "+919877770001",
            "password": "Password123!",
            "role": "OWNER",
            "language": "EN",
        },
    )
    assert reg.status_code == 201, reg.text
    owner_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Unauthenticated self-registration as STAFF is rejected
    bad_staff_reg = await api_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Fake Staff",
            "email": "fake.staff@nexq.app",
            "phone": "+919877770099",
            "password": "Password123!",
            "role": "STAFF",
            "business_id": "00000000-0000-0000-0000-000000000001",
        },
    )
    assert bad_staff_reg.status_code == 403

    # New owner initially has 0 businesses
    empty_dash = (await api_client.get("/api/v1/owner/dashboard", headers=owner_headers)).json()
    assert empty_dash["businesses"] == []

    # Owner adds two businesses into their own profile
    b1 = await api_client.post(
        "/api/v1/owner/businesses",
        json={
            "name": "Peak Coffee Bar",
            "sector_name": "RESTAURANT",
            "address": "Jubilee Hills Rd 45",
            "lat": 17.43,
            "lng": 78.41,
            "operating_hours": "07:00 - 22:00",
            "service_type": "Pickup Counter",
            "default_service_mins": 4.0,
            "num_counters": 2,
        },
        headers=owner_headers,
    )
    assert b1.status_code == 201, b1.text
    b1_id = b1.json()["business"]["business_id"]

    b2 = await api_client.post(
        "/api/v1/owner/businesses",
        json={
            "name": "Peak Bakery",
            "sector_name": "RETAIL",
            "address": "Madhapur Hitech City",
            "lat": 17.44,
            "lng": 78.39,
            "operating_hours": "08:00 - 21:00",
            "service_type": "Cake & Pastry Desk",
            "default_service_mins": 5.0,
            "num_counters": 1,
        },
        headers=owner_headers,
    )
    assert b2.status_code == 201, b2.text
    b2_id = b2.json()["business"]["business_id"]

    dash = (await api_client.get("/api/v1/owner/dashboard", headers=owner_headers)).json()
    assert len(dash["businesses"]) == 2

    # Owner can switch between their authorized stores in Staff Workspace
    ws1 = await api_client.get(f"/api/v1/staff/workspace?business_id={b1_id}", headers=owner_headers)
    assert ws1.status_code == 200
    assert len(ws1.json()["accessible_businesses"]) == 2

    # Owner creates a staff account strictly scoped to Business 1
    st_res = await api_client.post(
        f"/api/v1/businesses/{b1_id}/staff",
        json={
            "name": "Barista Staff",
            "email": "barista.peak@nexq.app",
            "phone": "+919877770002",
            "password": "Password123!",
            "staff_role": "CASHIER",
        },
        headers=owner_headers,
    )
    assert st_res.status_code == 201, st_res.text
    staff_id = st_res.json()["staff"]["staff_id"]

    staff_login = await login_as(api_client, "barista.peak@nexq.app")
    assert (
        await api_client.get(
            f"/api/v1/staff/workspace?business_id={b1_id}",
            headers=staff_login["headers"],
        )
    ).status_code == 200
    assert (
        await api_client.get(
            f"/api/v1/staff/workspace?business_id={b2_id}",
            headers=staff_login["headers"],
        )
    ).status_code == 403

    # Owner removes staff and deletes Business 2
    assert (
        await api_client.delete(
            f"/api/v1/businesses/{b1_id}/staff/{staff_id}",
            headers=owner_headers,
        )
    ).status_code == 200
    assert (
        await api_client.delete(f"/api/v1/businesses/{b2_id}", headers=owner_headers)
    ).status_code == 200


@pytest.mark.asyncio
async def test_super_admin_full_platform_control_and_owner_assignment(api_client):
    admin = await login_as(api_client, "admin@nexq.app")
    tech_owner = await login_as(api_client, "owner.tech@nexq.app")
    cust = await login_as(api_client, "customer@nexq.app")

    ov = await api_client.get("/api/v1/admin/overview", headers=admin["headers"])
    assert ov.status_code == 200, ov.text
    assert ov.json()["counts"]["businesses"] >= 29

    # Non-admin user cannot hit admin routes
    assert (await api_client.get("/api/v1/admin/users", headers=tech_owner["headers"])).status_code == 403

    # Admin creates a new store directly for tech_owner's profile
    created = await api_client.post(
        "/api/v1/admin/businesses",
        json={
            "owner_id": tech_owner["user"]["user_id"],
            "name": "iFix Kondapur Branch",
            "sector_name": "TECH",
            "address": "Kondapur Botanical Rd",
            "lat": 17.46,
            "lng": 78.36,
            "operating_hours": "10:00 - 20:00",
            "service_type": "Screen Replacement Desk",
            "default_service_mins": 8.0,
            "num_counters": 2,
        },
        headers=admin["headers"],
    )
    assert created.status_code == 201, created.text
    new_biz_id = created.json()["business"]["business_id"]
    new_q_id = created.json()["queue"]["queue_id"]

    # Tech owner now sees 2 stores
    t_dash = (await api_client.get("/api/v1/owner/dashboard", headers=tech_owner["headers"])).json()
    assert len(t_dash["businesses"]) == 2

    # Admin reassigns that store to Apollo owner -> tech_owner loses access, Apollo owner gains it
    apollo_owner = await login_as(api_client, "owner@nexq.app")
    reassign = await api_client.patch(
        f"/api/v1/admin/businesses/{new_biz_id}/owner",
        json={"owner_id": apollo_owner["user"]["user_id"]},
        headers=admin["headers"],
    )
    assert reassign.status_code == 200
    assert (
        await api_client.get(
            f"/api/v1/owner/dashboard?business_id={new_biz_id}",
            headers=tech_owner["headers"],
        )
    ).status_code == 403
    assert (
        await api_client.get(
            f"/api/v1/owner/dashboard?business_id={new_biz_id}",
            headers=apollo_owner["headers"],
        )
    ).status_code == 200

    # Admin can jump into ANY business's staff workspace, customer join, counter call-next & verify QR
    ws_admin = await api_client.get(
        f"/api/v1/staff/workspace?business_id={new_biz_id}",
        headers=admin["headers"],
    )
    assert ws_admin.status_code == 200
    c_id = ws_admin.json()["counters"][0]["counter_id"]

    # Admin acting as customer joins queue & cancels, then another customer joins and Admin serves them
    admin_join = await api_client.post(
        f"/api/v1/queues/{new_q_id}/join",
        json={"is_priority_pass": False},
        headers=admin["headers"],
    )
    assert admin_join.status_code == 201
    admin_tk = admin_join.json()["ticket"]["ticket_id"]
    assert (
        await api_client.post(f"/api/v1/tickets/{admin_tk}/leave", headers=admin["headers"])
    ).status_code == 200

    cust_join = await api_client.post(
        f"/api/v1/queues/{new_q_id}/join",
        json={"is_priority_pass": False},
        headers=cust["headers"],
    )
    assert cust_join.status_code == 201
    qr_tok = cust_join.json()["qr_pass"]["qr_token"]
    assert (
        await api_client.post("/api/v1/qr/verify", json={"qr_token": qr_tok}, headers=admin["headers"])
    ).status_code == 200
    assert (
        await api_client.post(f"/api/v1/staff/counters/{c_id}/call-next", headers=admin["headers"])
    ).status_code == 200

    # Admin creates & deletes a promotional reward, then deletes the queue & business completely
    rew = await api_client.post(
        "/api/v1/admin/rewards",
        json={
            "business_id": new_biz_id,
            "name": "Grand Opening Promo",
            "points_required": 20,
            "type": "DISCOUNT",
            "description": "20% off first visit",
        },
        headers=admin["headers"],
    )
    assert rew.status_code == 201
    rew_id = rew.json()["reward"]["reward_id"]
    assert (await api_client.delete(f"/api/v1/admin/rewards/{rew_id}", headers=admin["headers"])).status_code == 200

    assert (await api_client.delete(f"/api/v1/admin/queues/{new_q_id}", headers=admin["headers"])).status_code == 200
    assert (await api_client.delete(f"/api/v1/admin/businesses/{new_biz_id}", headers=admin["headers"])).status_code == 200
