"""Pydantic schemas for platform-wide Super Admin endpoints."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class AdminBusinessStatusRequest(BaseModel):
    approval_status: Literal["APPROVED", "PENDING", "SUSPENDED"]
    is_verified: bool | None = None
    is_open: bool | None = None


class AdminAssignOwnerRequest(BaseModel):
    owner_id: UUID


class AdminCreateBusinessRequest(BaseModel):
    owner_id: UUID | None = None
    name: str = Field(..., min_length=2, max_length=200)
    sector_name: str = Field(..., min_length=2, max_length=64)
    address: str = Field(..., min_length=3, max_length=300)
    lat: float = Field(17.3850, ge=-90.0, le=90.0)
    lng: float = Field(78.4867, ge=-180.0, le=180.0)
    operating_hours: str = Field("09:00 - 20:00", max_length=100)
    service_type: str = Field(..., min_length=2, max_length=120)
    default_service_mins: float = Field(6.0, gt=0.5, le=120.0)
    num_counters: int = Field(2, ge=1, le=10)


class AdminCreateUserRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: str = Field(..., min_length=6, max_length=30)
    password: str = Field(..., min_length=8, max_length=128)
    role: Literal["CUSTOMER", "OWNER", "STAFF", "ADMIN"] = "OWNER"
    language: Literal["EN", "HI", "TE"] = "EN"
    business_id: UUID | None = None
    staff_role: Literal["CASHIER", "MANAGER", "SUPPORT"] = "CASHIER"


class AdminUpdateUserRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    role: Literal["CUSTOMER", "OWNER", "STAFF", "ADMIN"] | None = None
    is_active: bool | None = None


class AdminCreateRewardRequest(BaseModel):
    business_id: UUID | None = None
    name: str = Field(..., min_length=2, max_length=150)
    points_required: int = Field(..., ge=1, le=100000)
    type: Literal["DISCOUNT", "VOUCHER", "PERK"] = "PERK"
    description: str = Field(..., min_length=2, max_length=400)
