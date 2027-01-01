import type {
  AdminBusinessRow,
  AdminOverviewCounts,
  AdminQueueRow,
  AdminReviewRow,
  AdminRewardRow,
  AdminUserRow,
  AppointmentInfo,
  AuthResponse,
  BusinessCategory,
  BusinessReview,
  BusinessStaffMember,
  BusinessSummary,
  CounterStatus,
  GuestJoinResponse,
  OwnerDashboard,
  PublicQueueInfo,
  PushConfig,
  QRPass,
  QueueInfo,
  RedemptionItem,
  RetrainResult,
  RewardItem,
  SectorInfo,
  SlotAvailability,
  StaffWorkspace,
  StoreTvBoard,
  TicketInfo,
  UiLanguage,
  UserProfile,
  UserRole,
} from "../types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

// Cold-start slow-request detector (>4s in-flight notifies ColdStartBanner)
type SlowListener = (isSlow: boolean) => void;
const slowListeners = new Set<SlowListener>();
let activeSlowCount = 0;

function notifySlowListeners() {
  const isSlow = activeSlowCount > 0;
  slowListeners.forEach((fn) => fn(isSlow));
}

export function subscribeSlowApi(listener: SlowListener): () => void {
  slowListeners.add(listener);
  listener(activeSlowCount > 0);
  return () => {
    slowListeners.delete(listener);
  };
}

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let markedSlow = false;
  const slowTimer =
    typeof window !== "undefined"
      ? window.setTimeout(() => {
          markedSlow = true;
          activeSlowCount += 1;
          notifySlowListeners();
        }, 4000)
      : null;

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = body?.error;
      throw new ApiError(
        err?.code ?? "HTTP_ERROR",
        err?.message ?? `Request failed (${res.status})`,
        res.status
      );
    }
    return body as T;
  } finally {
    if (slowTimer !== null) window.clearTimeout(slowTimer);
    if (markedSlow) {
      activeSlowCount = Math.max(0, activeSlowCount - 1);
      notifySlowListeners();
    }
  }
}

export const api = {
  health: () =>
    request<{ status: string; db: string; postgis: string; ml_models_loaded: number }>(
      "/api/v1/health"
    ),

  login: (email: string, password: string) =>
    request<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
    role?: UserRole;
    language?: UiLanguage;
  }) =>
    request<AuthResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  me: (token: string) => request<{ user: UserProfile }>("/api/v1/auth/me", {}, token),

  createGuest: (payload?: { name?: string; language?: UiLanguage }) =>
    request<AuthResponse>("/api/v1/auth/guest", {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),

  upgradeGuest: (
    token: string,
    payload: { name: string; email: string; phone: string; password: string }
  ) =>
    request<AuthResponse>(
      "/api/v1/auth/upgrade-guest",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      token
    ),

  updateLanguage: (token: string, language: UiLanguage) =>
    request<{ user: UserProfile }>(
      "/api/v1/auth/language",
      {
        method: "PATCH",
        body: JSON.stringify({ language }),
      },
      token
    ),

  getSectors: () =>
    request<{ count: number; sectors: SectorInfo[] }>("/api/v1/sectors"),

  createSector: (token: string, payload: { name: string; default_service_mins: number }) =>
    request<{ sector: SectorInfo }>(
      "/api/v1/sectors",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      token
    ),

  discover: (params: {
    lat: number;
    lng: number;
    radius_km: number;
    category?: BusinessCategory | "";
    open_only?: boolean;
  }) => {
    const qs = new URLSearchParams({
      lat: String(params.lat),
      lng: String(params.lng),
      radius_km: String(params.radius_km),
    });
    if (params.category) qs.set("category", params.category);
    if (params.open_only) qs.set("open_only", "true");
    return request<{ count: number; businesses: BusinessSummary[] }>(
      `/api/v1/discover?${qs.toString()}`
    );
  },

  getBusinessDetail: (businessId: string) =>
    request<{
      business: BusinessSummary;
      queues: QueueInfo[];
      recent_reviews: BusinessReview[];
    }>(`/api/v1/businesses/${businessId}`),

  getBusinessBoard: (businessId: string) =>
    request<StoreTvBoard>(`/api/v1/businesses/${businessId}/board`),

  getPublicQueue: (queueId: string) =>
    request<{ queue: PublicQueueInfo }>(`/api/v1/queues/${queueId}/public`),

  guestJoinQueue: (
    queueId: string,
    payload: { name?: string; phone?: string; is_priority_pass?: boolean; language?: UiLanguage }
  ) =>
    request<GuestJoinResponse>(`/api/v1/queues/${queueId}/guest-join`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getTicketByToken: (ticketId: string, token: string) =>
    request<{ ticket: TicketInfo; qr_pass: QRPass | null }>(
      `/api/v1/tickets/${encodeURIComponent(ticketId)}`,
      {},
      token
    ),

  leaveTicketByToken: (ticketId: string, token: string) =>
    request<{ ticket: TicketInfo }>(
      `/api/v1/tickets/${encodeURIComponent(ticketId)}/leave`,
      { method: "POST" },
      token
    ),

  joinQueue: (token: string, queueId: string, isPriorityPass: boolean) =>
    request<{ ticket: TicketInfo; qr_pass: QRPass }>(
      `/api/v1/queues/${queueId}/join`,
      {
        method: "POST",
        body: JSON.stringify({ is_priority_pass: isPriorityPass }),
      },
      token
    ),

  myTickets: (token: string) =>
    request<{ tickets: TicketInfo[] }>("/api/v1/tickets/my", {}, token),

  leaveTicket: (token: string, ticketId: string) =>
    request<{ ticket: TicketInfo }>(
      `/api/v1/tickets/${ticketId}/leave`,
      { method: "POST" },
      token
    ),

  getQueueSlots: (queueId: string, slotDate: string) =>
    request<SlotAvailability>(`/api/v1/queues/${queueId}/slots?slot_date=${slotDate}`),

  bookAppointment: (
    token: string,
    payload: {
      queue_id: string;
      slot_date: string;
      slot_period: "MORNING" | "AFTERNOON";
      is_priority_pass: boolean;
    }
  ) =>
    request<{ appointment: AppointmentInfo; qr_pass: QRPass }>(
      "/api/v1/appointments",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      token
    ),

  myAppointments: (token: string) =>
    request<{ appointments: AppointmentInfo[] }>("/api/v1/appointments/my", {}, token),

  cancelAppointment: (token: string, appointmentId: string) =>
    request<{ appointment: { appointment_id: string; status: string } }>(
      `/api/v1/appointments/${appointmentId}/cancel`,
      { method: "POST" },
      token
    ),

  getRewards: (token?: string | null) =>
    request<{
      rewards: RewardItem[];
      customer_summary: {
        loyalty_points: number;
        on_time_streak: number;
        badges: string[];
        redemptions: RedemptionItem[];
      } | null;
    }>("/api/v1/rewards", {}, token),

  redeemReward: (token: string, rewardId: string) =>
    request<{ redemption: RedemptionItem; remaining_points: number }>(
      `/api/v1/rewards/${rewardId}/redeem`,
      { method: "POST" },
      token
    ),

  submitFeedback: (
    token: string,
    payload: { ticket_id: string; star_rating: number; comment: string }
  ) =>
    request<{
      log_id: string;
      points_awarded: number;
      new_loyalty_points: number;
      new_badges: string[];
      business_reputation_score: number;
    }>(
      "/api/v1/feedback",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      token
    ),

  staffWorkspace: (token: string, businessId?: string) => {
    const qs = businessId ? `?business_id=${businessId}` : "";
    return request<StaffWorkspace>(`/api/v1/staff/workspace${qs}`, {}, token);
  },

  updateCounterStatus: (token: string, counterId: number, status: CounterStatus) =>
    request<{ counter: unknown }>(
      `/api/v1/staff/counters/${counterId}/status`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      },
      token
    ),

  callNext: (token: string, counterId: number) =>
    request<{ counter: unknown; ticket: { ticket_id: string; customer_id: string } }>(
      `/api/v1/staff/counters/${counterId}/call-next`,
      { method: "POST" },
      token
    ),

  completeTicket: (token: string, counterId: number, ticketId?: string) =>
    request<{ ticket: { ticket_id: string }; rolling_avg_service_mins: number }>(
      `/api/v1/staff/counters/${counterId}/complete`,
      {
        method: "POST",
        body: JSON.stringify(ticketId ? { ticket_id: ticketId } : {}),
      },
      token
    ),

  markNoShow: (token: string, counterId: number, ticketId?: string) =>
    request<{ ticket: { ticket_id: string } }>(
      `/api/v1/staff/counters/${counterId}/no-show`,
      {
        method: "POST",
        body: JSON.stringify(ticketId ? { ticket_id: ticketId } : {}),
      },
      token
    ),

  toggleGatekeeper: (token: string, queueId: string, isPaused: boolean) =>
    request<{ queue: { queue_id: string; is_gatekeeper_paused: boolean } }>(
      `/api/v1/staff/queues/${queueId}/gatekeeper`,
      {
        method: "PATCH",
        body: JSON.stringify({ is_paused: isPaused }),
      },
      token
    ),

  verifyQR: (token: string, qrToken: string) =>
    request<{
      verified: boolean;
      subject_type: string;
      ticket_id: string | null;
      appointment_id: string | null;
      customer_name: string;
      points_awarded: number;
      new_loyalty_points: number;
      on_time_streak: number;
      new_badges: string[];
    }>(
      "/api/v1/qr/verify",
      {
        method: "POST",
        body: JSON.stringify({ qr_token: qrToken }),
      },
      token
    ),

  ownerDashboard: (token: string, businessId?: string) => {
    const qs = businessId ? `?business_id=${encodeURIComponent(businessId)}` : "";
    return request<OwnerDashboard>(`/api/v1/owner/dashboard${qs}`, {}, token);
  },

  createBusiness: (
    token: string,
    payload: {
      name: string;
      sector_name: string;
      address: string;
      lat: number;
      lng: number;
      operating_hours: string;
      service_type: string;
      default_service_mins: number;
      num_counters: number;
      owner_id?: string;
    }
  ) =>
    request<{
      business: { business_id: string; owner_id?: string; name: string; category: string };
      queue: { queue_id: string; queue_number: number; service_type: string };
      sector_code: string;
    }>(
      "/api/v1/owner/businesses",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      token
    ),

  deleteBusiness: (token: string, businessId: string) =>
    request<{ deleted: boolean; business_id: string }>(
      `/api/v1/businesses/${businessId}`,
      { method: "DELETE" },
      token
    ),

  listBusinessStaff: (token: string, businessId: string) =>
    request<{ business_id: string; staff: BusinessStaffMember[] }>(
      `/api/v1/businesses/${businessId}/staff`,
      {},
      token
    ),

  createBusinessStaff: (
    token: string,
    businessId: string,
    payload: {
      name: string;
      email: string;
      phone: string;
      password: string;
      staff_role: "CASHIER" | "MANAGER" | "SUPPORT";
    }
  ) =>
    request<{ staff: BusinessStaffMember }>(
      `/api/v1/businesses/${businessId}/staff`,
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  deleteBusinessStaff: (token: string, businessId: string, staffId: string) =>
    request<{ deleted: boolean; staff_id: string }>(
      `/api/v1/businesses/${businessId}/staff/${staffId}`,
      { method: "DELETE" },
      token
    ),

  deleteBusinessQueue: (token: string, businessId: string, queueId: string) =>
    request<{ deleted: boolean; queue_id: string }>(
      `/api/v1/businesses/${businessId}/queues/${queueId}`,
      { method: "DELETE" },
      token
    ),

  createBusinessReward: (
    token: string,
    businessId: string,
    payload: {
      name: string;
      points_required: number;
      type: "DISCOUNT" | "VOUCHER" | "PERK";
      description: string;
    }
  ) =>
    request<{ reward: RewardItem }>(
      `/api/v1/businesses/${businessId}/rewards`,
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  deleteBusinessReward: (token: string, businessId: string, rewardId: string) =>
    request<{ deleted: boolean; reward_id: string }>(
      `/api/v1/businesses/${businessId}/rewards/${rewardId}`,
      { method: "DELETE" },
      token
    ),

  retrainQueueModel: (token: string, queueId: string) =>
    request<RetrainResult>(
      `/api/v1/owner/queues/${queueId}/retrain`,
      { method: "POST" },
      token
    ),

  updateBusinessSettings: (
    token: string,
    businessId: string,
    payload: {
      is_open?: boolean;
      operating_hours?: string;
      holiday_note?: string;
      green_max_waiting?: number;
      green_max_wait_mins?: number;
      amber_max_waiting?: number;
      amber_max_wait_mins?: number;
    }
  ) =>
    request<{ business: Record<string, unknown> }>(
      `/api/v1/businesses/${businessId}/settings`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),

  createBusinessQueue: (
    token: string,
    businessId: string,
    payload: {
      service_type: string;
      default_service_mins?: number;
      num_counters?: number;
    }
  ) =>
    request<{ queue: Record<string, unknown>; counters: unknown[] }>(
      `/api/v1/businesses/${businessId}/queues`,
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  createBusinessCounter: (
    token: string,
    businessId: string,
    payload: { queue_id: string; label?: string }
  ) =>
    request<{ counter: Record<string, unknown> }>(
      `/api/v1/businesses/${businessId}/counters`,
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  adminOverview: (token: string) =>
    request<{ counts: AdminOverviewCounts }>("/api/v1/admin/overview", {}, token),

  adminListBusinesses: (token: string) =>
    request<{ count: number; businesses: AdminBusinessRow[] }>(
      "/api/v1/admin/businesses",
      {},
      token
    ),

  adminCreateBusiness: (
    token: string,
    payload: {
      owner_id?: string;
      name: string;
      sector_name: string;
      address: string;
      lat: number;
      lng: number;
      operating_hours: string;
      service_type: string;
      default_service_mins: number;
      num_counters: number;
    }
  ) =>
    request<{
      business: { business_id: string; name: string; category: string };
      queue: { queue_id: string; queue_number: number; service_type: string };
      sector_code: string;
    }>(
      "/api/v1/admin/businesses",
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  adminUpdateBusinessStatus: (
    token: string,
    businessId: string,
    payload: {
      approval_status: "APPROVED" | "PENDING" | "SUSPENDED";
      is_verified?: boolean;
      is_open?: boolean;
    }
  ) =>
    request<{ business: Record<string, unknown> }>(
      `/api/v1/admin/businesses/${businessId}/status`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),

  adminAssignBusinessOwner: (token: string, businessId: string, ownerId: string) =>
    request<{ business: Record<string, unknown> }>(
      `/api/v1/admin/businesses/${businessId}/owner`,
      { method: "PATCH", body: JSON.stringify({ owner_id: ownerId }) },
      token
    ),

  adminDeleteBusiness: (token: string, businessId: string) =>
    request<{ deleted: boolean; business_id: string }>(
      `/api/v1/admin/businesses/${businessId}`,
      { method: "DELETE" },
      token
    ),

  adminListQueues: (token: string) =>
    request<{ count: number; queues: AdminQueueRow[] }>("/api/v1/admin/queues", {}, token),

  adminDeleteQueue: (token: string, queueId: string) =>
    request<{ deleted: boolean; queue_id: string }>(
      `/api/v1/admin/queues/${queueId}`,
      { method: "DELETE" },
      token
    ),

  adminListUsers: (token: string, role?: string) => {
    const qs = role ? `?role=${encodeURIComponent(role)}` : "";
    return request<{ count: number; users: AdminUserRow[] }>(`/api/v1/admin/users${qs}`, {}, token);
  },

  adminCreateUser: (
    token: string,
    payload: {
      name: string;
      email: string;
      phone: string;
      password: string;
      role: UserRole;
      language?: UiLanguage;
      business_id?: string;
      staff_role?: "CASHIER" | "MANAGER" | "SUPPORT";
    }
  ) =>
    request<{ user: AdminUserRow }>(
      "/api/v1/admin/users",
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  adminUpdateUser: (
    token: string,
    userId: string,
    payload: { name?: string; role?: UserRole; is_active?: boolean }
  ) =>
    request<{ user: Record<string, unknown> }>(
      `/api/v1/admin/users/${userId}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),

  adminDeleteUser: (token: string, userId: string) =>
    request<{ deleted: boolean; user_id: string }>(
      `/api/v1/admin/users/${userId}`,
      { method: "DELETE" },
      token
    ),

  adminListRewards: (token: string) =>
    request<{ count: number; rewards: AdminRewardRow[] }>("/api/v1/admin/rewards", {}, token),

  adminCreateReward: (
    token: string,
    payload: {
      business_id?: string | null;
      name: string;
      points_required: number;
      type: "DISCOUNT" | "VOUCHER" | "PERK";
      description: string;
    }
  ) =>
    request<{ reward: AdminRewardRow }>(
      "/api/v1/admin/rewards",
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  adminDeleteReward: (token: string, rewardId: string) =>
    request<{ deleted: boolean; reward_id: string }>(
      `/api/v1/admin/rewards/${rewardId}`,
      { method: "DELETE" },
      token
    ),

  adminDeleteSector: (token: string, sectorCode: string) =>
    request<{ deleted: boolean; sector_code: string }>(
      `/api/v1/admin/sectors/${encodeURIComponent(sectorCode)}`,
      { method: "DELETE" },
      token
    ),

  adminListReviews: (token: string) =>
    request<{ count: number; reviews: AdminReviewRow[] }>("/api/v1/admin/reviews", {}, token),

  adminDeleteReview: (token: string, logId: string) =>
    request<{ deleted: boolean; log_id: string }>(
      `/api/v1/admin/reviews/${logId}`,
      { method: "DELETE" },
      token
    ),

  getPushConfig: () => request<PushConfig>("/api/v1/notifications/push/config"),

  subscribePush: (
    token: string | null | undefined,
    payload: {
      endpoint: string;
      keys: { p256dh: string; auth: string };
      user_agent?: string;
    }
  ) =>
    request<{ subscribed: boolean; subscription_id: string; vapid_configured: boolean }>(
      "/api/v1/notifications/push/subscribe",
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  unsubscribePush: (endpoint: string) =>
    request<{ unsubscribed: boolean }>("/api/v1/notifications/push/unsubscribe", {
      method: "DELETE",
      body: JSON.stringify({ endpoint }),
    }),
};
