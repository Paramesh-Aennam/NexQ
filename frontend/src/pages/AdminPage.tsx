import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Ban,
  BarChart3,
  Building2,
  CheckCircle2,
  ExternalLink,
  Gift,
  Layers,
  MapPin,
  PauseCircle,
  PlayCircle,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Star,
  Tags,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { RoleGuard } from "../components/layout/RoleGuard";
import { WorkspaceLayout } from "../components/layout/WorkspaceLayout";
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { translateApiError } from "../i18n/errorCodes";
import type {
  AdminBusinessRow,
  AdminOverviewCounts,
  AdminQueueRow,
  AdminReviewRow,
  AdminRewardRow,
  AdminUserRow,
  SectorInfo,
  UserRole,
} from "../types";

type AdminTab = "overview" | "businesses" | "queues" | "users" | "moderation";

const ADMIN_TABS: Array<{ id: AdminTab; label: string; icon: typeof BarChart3 }> = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "businesses", label: "Businesses & Jump-In", icon: Building2 },
  { id: "queues", label: "Queues & ML", icon: Layers },
  { id: "users", label: "Users & Owners", icon: Users },
  { id: "moderation", label: "Rewards, Sectors & Reviews", icon: Gift },
];

export function AdminPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { token, user, authLoading } = useAuth();

  const [tab, setTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<AdminOverviewCounts | null>(null);
  const [businesses, setBusinesses] = useState<AdminBusinessRow[]>([]);
  const [queues, setQueues] = useState<AdminQueueRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [rewards, setRewards] = useState<AdminRewardRow[]>([]);
  const [sectors, setSectors] = useState<SectorInfo[]>([]);
  const [reviews, setReviews] = useState<AdminReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [bizSearch, setBizSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState<string>("ALL");
  const [ownerDraftByBiz, setOwnerDraftByBiz] = useState<Record<string, string>>({});

  // Create business for owner form
  const [showCreateBiz, setShowCreateBiz] = useState(false);
  const [newBizOwnerId, setNewBizOwnerId] = useState("");
  const [newBizName, setNewBizName] = useState("");
  const [newBizSector, setNewBizSector] = useState("HOSPITAL");
  const [newBizAddress, setNewBizAddress] = useState("Banjara Hills, Hyderabad");
  const [newBizService, setNewBizService] = useState("General Walk-In Desk");
  const [newBizMins, setNewBizMins] = useState(6);
  const [newBizCounters, setNewBizCounters] = useState(2);

  // Create user form
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPhone, setNewUserPhone] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("Password123!");
  const [newUserRole, setNewUserRole] = useState<UserRole>("OWNER");
  const [newUserBizId, setNewUserBizId] = useState("");

  // Create reward / promo form
  const [rewBizId, setRewBizId] = useState("");
  const [rewName, setRewName] = useState("");
  const [rewPoints, setRewPoints] = useState(50);
  const [rewType, setRewType] = useState<"DISCOUNT" | "VOUCHER" | "PERK">("PERK");
  const [rewDesc, setRewDesc] = useState("");

  const loadAll = async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ovRes, bizRes, qRes, uRes, rewRes, secRes, revRes] = await Promise.all([
        api.adminOverview(token),
        api.adminListBusinesses(token),
        api.adminListQueues(token),
        api.adminListUsers(token),
        api.adminListRewards(token),
        api.getSectors(),
        api.adminListReviews(token),
      ]);
      setOverview(ovRes.counts);
      setBusinesses(bizRes.businesses);
      setQueues(qRes.queues);
      setUsers(uRes.users);
      setRewards(rewRes.rewards);
      setSectors(secRes.sectors);
      setReviews(revRes.reviews);
      const nextOwnerMap: Record<string, string> = {};
      for (const b of bizRes.businesses) {
        nextOwnerMap[b.business_id] = b.owner_id;
      }
      setOwnerDraftByBiz(nextOwnerMap);
      const firstOwner = uRes.users.find((u) => u.role === "OWNER" || u.role === "ADMIN");
      if (firstOwner && !newBizOwnerId) {
        setNewBizOwnerId(firstOwner.user_id);
      }
      if (bizRes.businesses[0] && !newUserBizId) {
        setNewUserBizId(bizRes.businesses[0].business_id);
      }
    } catch (err) {
      setError(translateApiError(t, err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading) {
      void loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, authLoading]);

  const ownerCandidates = useMemo(
    () => users.filter((u) => u.role === "OWNER" || u.role === "ADMIN"),
    [users]
  );

  const filteredBusinesses = useMemo(() => {
    const q = bizSearch.trim().toLowerCase();
    if (!q) return businesses;
    return businesses.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.owner_name.toLowerCase().includes(q) ||
        b.owner_email.toLowerCase().includes(q)
    );
  }, [businesses, bizSearch]);

  const filteredUsers = useMemo(() => {
    if (userRoleFilter === "ALL") return users;
    return users.filter((u) => u.role === userRoleFilter);
  }, [users, userRoleFilter]);

  const handleModerateBusiness = async (
    businessId: string,
    approval_status: "APPROVED" | "PENDING" | "SUSPENDED",
    is_verified?: boolean,
    is_open?: boolean
  ) => {
    if (!token) return;
    setBusyKey(`biz-status-${businessId}`);
    setError(null);
    try {
      await api.adminUpdateBusinessStatus(token, businessId, {
        approval_status,
        is_verified,
        is_open,
      });
      setNotice("Updated store status.");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? translateApiError(t, err) : t("errors.HTTP_ERROR"));
    } finally {
      setBusyKey(null);
    }
  };

  const handleAssignOwner = async (businessId: string) => {
    if (!token) return;
    const targetOwnerId = ownerDraftByBiz[businessId];
    if (!targetOwnerId) return;
    setBusyKey(`biz-owner-${businessId}`);
    setError(null);
    try {
      await api.adminAssignBusinessOwner(token, businessId, targetOwnerId);
      setNotice("Reassigned business ownership cleanly.");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reassign owner.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteBusiness = async (businessId: string, name: string) => {
    if (!token) return;
    if (!window.confirm(`Permanently delete "${name}" and all its queues, counters, and logs?`)) {
      return;
    }
    setBusyKey(`biz-del-${businessId}`);
    setError(null);
    try {
      await api.adminDeleteBusiness(token, businessId);
      setNotice(`Deleted business "${name}".`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete business.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateBusinessForOwner = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusyKey("create-biz");
    setError(null);
    try {
      const res = await api.adminCreateBusiness(token, {
        owner_id: newBizOwnerId || undefined,
        name: newBizName,
        sector_name: newBizSector,
        address: newBizAddress,
        lat: 17.3925,
        lng: 78.484,
        operating_hours: "09:00 - 20:00",
        service_type: newBizService,
        default_service_mins: newBizMins,
        num_counters: newBizCounters,
      });
      setNotice(`Created "${res.business.name}" and assigned to selected owner.`);
      setNewBizName("");
      setShowCreateBiz(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create business.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleQueueGatekeeper = async (q: AdminQueueRow) => {
    if (!token) return;
    setBusyKey(`q-gk-${q.queue_id}`);
    setError(null);
    try {
      await api.toggleGatekeeper(token, q.queue_id, !q.is_gatekeeper_paused);
      setNotice(`Queue #${q.queue_number} gatekeeper updated.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to toggle gatekeeper.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleRetrainQueue = async (queueId: string) => {
    if (!token) return;
    setBusyKey(`q-ml-${queueId}`);
    setError(null);
    try {
      const res = await api.retrainQueueModel(token, queueId);
      setNotice(res.reason);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "ML retrain failed.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteQueue = async (q: AdminQueueRow) => {
    if (!token) return;
    if (!window.confirm(`Delete queue #${q.queue_number} (${q.service_type}) from ${q.business_name}?`)) {
      return;
    }
    setBusyKey(`q-del-${q.queue_id}`);
    setError(null);
    try {
      await api.adminDeleteQueue(token, q.queue_id);
      setNotice(`Deleted queue #${q.queue_number}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete queue.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusyKey("create-user");
    setError(null);
    try {
      await api.adminCreateUser(token, {
        name: newUserName,
        email: newUserEmail,
        phone: newUserPhone,
        password: newUserPassword,
        role: newUserRole,
        business_id: newUserRole === "STAFF" ? newUserBizId || undefined : undefined,
      });
      setNotice(`Created ${newUserRole} account (${newUserEmail}).`);
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPhone("");
      setShowCreateUser(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create user.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateUser = async (
    targetUserId: string,
    payload: { role?: UserRole; is_active?: boolean }
  ) => {
    if (!token) return;
    setBusyKey(`u-upd-${targetUserId}`);
    setError(null);
    try {
      await api.adminUpdateUser(token, targetUserId, payload);
      setNotice("Updated user account.");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update user.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteUser = async (u: AdminUserRow) => {
    if (!token) return;
    if (!window.confirm(`Delete user "${u.name}" (${u.email})? Any owned businesses will also be removed.`)) {
      return;
    }
    setBusyKey(`u-del-${u.user_id}`);
    setError(null);
    try {
      await api.adminDeleteUser(token, u.user_id);
      setNotice(`Deleted user ${u.email}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete user.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateReward = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusyKey("create-rew");
    setError(null);
    try {
      await api.adminCreateReward(token, {
        business_id: rewBizId || null,
        name: rewName,
        points_required: rewPoints,
        type: rewType,
        description: rewDesc,
      });
      setNotice(`Published reward/promo "${rewName}".`);
      setRewName("");
      setRewDesc("");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create reward/promo.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteReward = async (rewardId: string) => {
    if (!token) return;
    setBusyKey(`rew-del-${rewardId}`);
    setError(null);
    try {
      await api.adminDeleteReward(token, rewardId);
      setNotice("Deleted reward/promo.");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete reward/promo.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteSector = async (sectorCode: string) => {
    if (!token) return;
    setBusyKey(`sec-del-${sectorCode}`);
    setError(null);
    try {
      await api.adminDeleteSector(token, sectorCode);
      setNotice(`Deleted sector ${sectorCode}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete sector.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteReview = async (logId: string) => {
    if (!token) return;
    setBusyKey(`rev-del-${logId}`);
    setError(null);
    try {
      await api.adminDeleteReview(token, logId);
      setNotice("Removed visitor review and recalculated venue reputation.");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to remove review.");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <RoleGuard allowedRoles={["ADMIN"]}>
      <WorkspaceLayout title={t("admin.title")}>
        {loading ? (
          <div style={{ display: "grid", gap: 12 }}>
            <Skeleton height={60} />
            <div className="grid-4">
              <Skeleton height={88} />
              <Skeleton height={88} />
              <Skeleton height={88} />
              <Skeleton height={88} />
            </div>
            <Skeleton height={240} />
          </div>
        ) : (
          <div style={{ display: "grid", gap: 16 }}>
            <Card elevated>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <Badge variant="purple">
                      <ShieldCheck size={12} /> Super Admin Control
                    </Badge>
                    <Badge variant="blue">{businesses.length} Venues</Badge>
                    <Badge variant="neutral">{users.length} Users</Badge>
                  </div>
                  <h2 style={{ margin: 0, fontSize: 21 }}>Platform Admin Control Center</h2>
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
                    Jump into any store workspace, assign businesses to owners, moderate queues, manage users, or remove entities platform-wide.
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Link to="/">
                    <Button variant="secondary" size="sm">
                      <MapPin size={14} /> Discover Map
                    </Button>
                  </Link>
                  <Button variant="secondary" size="sm" onClick={() => void loadAll()}>
                    <RefreshCw size={14} /> Refresh
                  </Button>
                </div>
              </div>
            </Card>

            <div className="subtabs-scroll" role="tablist" aria-label="Admin sections">
              {ADMIN_TABS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  className={`subtab-btn ${tab === id ? "active" : ""}`}
                  onClick={() => setTab(id)}
                >
                  <Icon size={16} /> {label}
                </button>
              ))}
            </div>

            {error && (
              <ErrorState
                title={t("admin.accessTitle")}
                message={error}
                onRetry={() => void loadAll()}
              />
            )}

            {notice && (
              <div className="alert alert-success">
                <span>{notice}</span>
                <Button variant="secondary" size="sm" onClick={() => setNotice(null)}>
                  Dismiss
                </Button>
              </div>
            )}

            {/* 1. OVERVIEW */}
            {tab === "overview" && overview && (
              <div style={{ display: "grid", gap: 16 }}>
                <div className="grid-4">
                  <Card>
                    <div className="kpi-label">Businesses</div>
                    <div className="kpi-value">{overview.businesses}</div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                      {overview.approved_businesses} approved · {overview.suspended_businesses} suspended
                    </div>
                  </Card>
                  <Card>
                    <div className="kpi-label">Queues &amp; Active Waiting</div>
                    <div className="kpi-value" style={{ color: "var(--primary-text)" }}>
                      {overview.queues}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                      {overview.active_waiting} waiting · {overview.served_today} served today
                    </div>
                  </Card>
                  <Card>
                    <div className="kpi-label">Accounts &amp; Owners</div>
                    <div className="kpi-value">{overview.users}</div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                      {overview.owners} owners · {overview.staff} staff · {overview.customers} customers
                    </div>
                  </Card>
                  <Card>
                    <div className="kpi-label">Rewards, Sectors &amp; Reviews</div>
                    <div className="kpi-value">{overview.rewards}</div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                      {overview.sectors} sectors · {overview.reviews} reviews
                    </div>
                  </Card>
                </div>

                <Card>
                  <h3 style={{ margin: "0 0 10px", fontSize: 16 }}>Quick Jump Into Workspaces</h3>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <Button variant="primary" onClick={() => setTab("businesses")}>
                      <Building2 size={15} /> Manage Businesses &amp; Jump In
                    </Button>
                    <Button variant="secondary" onClick={() => setTab("users")}>
                      <Users size={15} /> Assign Owners &amp; Manage Users
                    </Button>
                    <Button variant="secondary" onClick={() => navigate("/owner")}>
                      <BarChart3 size={15} /> Open Owner Console
                    </Button>
                    <Button variant="secondary" onClick={() => navigate("/staff")}>
                      <Layers size={15} /> Open Staff Counter Portal
                    </Button>
                  </div>
                </Card>
              </div>
            )}

            {/* 2. BUSINESSES & JUMP-IN */}
            {tab === "businesses" && (
              <div style={{ display: "grid", gap: 16 }}>
                <Card>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 220, maxWidth: 380 }}
                      placeholder="Filter by business, sector, owner name or email…"
                      value={bizSearch}
                      onChange={(e) => setBizSearch(e.target.value)}
                    />
                    <Button variant="primary" onClick={() => setShowCreateBiz((p) => !p)}>
                      <PlusCircle size={15} /> {showCreateBiz ? "Close Form" : "Add Business for Owner"}
                    </Button>
                  </div>
                </Card>

                {showCreateBiz && (
                  <form onSubmit={handleCreateBusinessForOwner}>
                    <Card elevated style={{ display: "grid", gap: 12 }}>
                      <h4 style={{ margin: 0 }}>Create Business &amp; Assign to Owner</h4>
                      <div className="grid-3">
                        <div>
                          <label className="field-label">Assign to Owner</label>
                          <select
                            className="select"
                            value={newBizOwnerId}
                            onChange={(e) => setNewBizOwnerId(e.target.value)}
                          >
                            {ownerCandidates.map((o) => (
                              <option key={o.user_id} value={o.user_id}>
                                {o.name} ({o.email}) · {o.role}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="field-label">Business Name</label>
                          <input
                            className="input"
                            required
                            placeholder="e.g. City Care Diagnostics"
                            value={newBizName}
                            onChange={(e) => setNewBizName(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="field-label">Sector / Category</label>
                          <select
                            className="select"
                            value={newBizSector}
                            onChange={(e) => setNewBizSector(e.target.value)}
                          >
                            {sectors.map((s) => (
                              <option key={s.sector_code} value={s.sector_code}>
                                {s.display_name} ({s.sector_code})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="field-label">Address</label>
                          <input
                            className="input"
                            required
                            value={newBizAddress}
                            onChange={(e) => setNewBizAddress(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="field-label">Initial Queue Service</label>
                          <input
                            className="input"
                            required
                            value={newBizService}
                            onChange={(e) => setNewBizService(e.target.value)}
                          />
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                          <div>
                            <label className="field-label">Mins</label>
                            <input
                              className="input"
                              type="number"
                              min={1}
                              max={120}
                              step="0.5"
                              value={newBizMins}
                              onChange={(e) => setNewBizMins(Number(e.target.value))}
                            />
                          </div>
                          <div>
                            <label className="field-label">Counters</label>
                            <input
                              className="input"
                              type="number"
                              min={1}
                              max={10}
                              value={newBizCounters}
                              onChange={(e) => setNewBizCounters(Number(e.target.value))}
                            />
                          </div>
                        </div>
                      </div>
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                        <Button variant="secondary" onClick={() => setShowCreateBiz(false)}>
                          Cancel
                        </Button>
                        <Button type="submit" variant="primary" disabled={busyKey === "create-biz"}>
                          {busyKey === "create-biz" ? "Creating…" : "Create & Assign"}
                        </Button>
                      </div>
                    </Card>
                  </form>
                )}

                <Card padding="none">
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>{t("admin.colStore")}</th>
                          <th>Authorized Owner</th>
                          <th>{t("admin.colStatus")}</th>
                          <th>Jump Into Store</th>
                          <th>{t("admin.colActions")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredBusinesses.map((b) => (
                          <tr key={b.business_id}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{b.name}</div>
                              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                                {b.category} · {b.queue_count} queues · {b.counter_count ?? 0} counters ·{" "}
                                {b.staff_count ?? 0} staff · {b.waiting_count ?? 0} waiting
                              </div>
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                                <select
                                  className="select"
                                  style={{ minHeight: 34, padding: "4px 8px", fontSize: 12, minWidth: 185 }}
                                  value={ownerDraftByBiz[b.business_id] ?? b.owner_id}
                                  onChange={(e) =>
                                    setOwnerDraftByBiz((prev) => ({
                                      ...prev,
                                      [b.business_id]: e.target.value,
                                    }))
                                  }
                                >
                                  {ownerCandidates.map((o) => (
                                    <option key={o.user_id} value={o.user_id}>
                                      {o.name} ({o.email})
                                    </option>
                                  ))}
                                </select>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={
                                    busyKey === `biz-owner-${b.business_id}` ||
                                    (ownerDraftByBiz[b.business_id] ?? b.owner_id) === b.owner_id
                                  }
                                  onClick={() => void handleAssignOwner(b.business_id)}
                                >
                                  Assign
                                </Button>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                <Badge
                                  variant={
                                    b.approval_status === "APPROVED"
                                      ? "green"
                                      : b.approval_status === "PENDING"
                                        ? "amber"
                                        : "red"
                                  }
                                >
                                  {b.approval_status}
                                </Badge>
                                {b.is_verified && <Badge variant="blue">{t("admin.verified")}</Badge>}
                                <Badge variant={b.is_open ? "green" : "neutral"}>
                                  {b.is_open ? "Open" : "Closed"}
                                </Badge>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => navigate(`/owner?business_id=${b.business_id}`)}
                                >
                                  <BarChart3 size={13} /> Owner
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => navigate(`/staff?business_id=${b.business_id}`)}
                                >
                                  <Layers size={13} /> Staff
                                </Button>
                                <Link to={`/store/${b.business_id}`}>
                                  <Button size="sm" variant="ghost">
                                    <ExternalLink size={13} /> View
                                  </Button>
                                </Link>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                <Button
                                  size="sm"
                                  variant="success"
                                  disabled={
                                    busyKey === `biz-status-${b.business_id}` ||
                                    (b.approval_status === "APPROVED" && b.is_verified)
                                  }
                                  onClick={() => void handleModerateBusiness(b.business_id, "APPROVED", true)}
                                >
                                  <CheckCircle2 size={14} /> Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={busyKey === `biz-status-${b.business_id}` || b.approval_status === "SUSPENDED"}
                                  onClick={() => void handleModerateBusiness(b.business_id, "SUSPENDED", false)}
                                >
                                  <Ban size={14} /> Suspend
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={busyKey === `biz-del-${b.business_id}`}
                                  onClick={() => void handleDeleteBusiness(b.business_id, b.name)}
                                >
                                  <Trash2 size={14} /> Delete
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}

            {/* 3. QUEUES & ML */}
            {tab === "queues" && (
              <Card padding="none">
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Business &amp; Queue</th>
                        <th>Waiting / Counters</th>
                        <th>ML Model</th>
                        <th>Gatekeeper</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {queues.map((q) => (
                        <tr key={q.queue_id}>
                          <td>
                            <div style={{ fontWeight: 700 }}>{q.business_name}</div>
                            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                              #{q.queue_number} · {q.service_type} ({q.category})
                            </div>
                          </td>
                          <td>
                            <strong>{q.waiting_count}</strong> waiting · {q.active_counters} active ·{" "}
                            <span className="mono">{q.rolling_avg_service_mins}m</span>
                          </td>
                          <td>
                            <Badge variant="blue">{q.ml_algorithm}</Badge>
                          </td>
                          <td>
                            <Badge variant={q.is_gatekeeper_paused ? "red" : "green"}>
                              {q.is_gatekeeper_paused ? "Paused" : "Open"}
                            </Badge>
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              <Button
                                size="sm"
                                variant={q.is_gatekeeper_paused ? "success" : "amber"}
                                disabled={busyKey === `q-gk-${q.queue_id}`}
                                onClick={() => void handleToggleQueueGatekeeper(q)}
                              >
                                {q.is_gatekeeper_paused ? <PlayCircle size={13} /> : <PauseCircle size={13} />}
                                {q.is_gatekeeper_paused ? "Resume" : "Pause"}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busyKey === `q-ml-${q.queue_id}`}
                                onClick={() => void handleRetrainQueue(q.queue_id)}
                              >
                                <RefreshCw size={13} /> Retrain
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => navigate(`/staff?business_id=${q.business_id}`)}
                              >
                                Counters
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={busyKey === `q-del-${q.queue_id}`}
                                onClick={() => void handleDeleteQueue(q)}
                              >
                                <Trash2 size={13} /> Delete
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {/* 4. USERS & OWNERS */}
            {tab === "users" && (
              <div style={{ display: "grid", gap: 16 }}>
                <Card>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {["ALL", "OWNER", "STAFF", "CUSTOMER", "ADMIN"].map((r) => (
                        <button
                          key={r}
                          type="button"
                          className={`filter-chip ${userRoleFilter === r ? "active" : ""}`}
                          style={{ minHeight: 34, fontSize: 12 }}
                          onClick={() => setUserRoleFilter(r)}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                    <Button variant="primary" onClick={() => setShowCreateUser((p) => !p)}>
                      <UserPlus size={15} /> {showCreateUser ? "Close Form" : "Create User / Owner / Staff"}
                    </Button>
                  </div>
                </Card>

                {showCreateUser && (
                  <form onSubmit={handleCreateUser}>
                    <Card elevated style={{ display: "grid", gap: 12 }}>
                      <h4 style={{ margin: 0 }}>Create Account</h4>
                      <div className="grid-3">
                        <div>
                          <label className="field-label">Full Name</label>
                          <input
                            className="input"
                            required
                            value={newUserName}
                            onChange={(e) => setNewUserName(e.target.value)}
                            placeholder="Shop Owner Name"
                          />
                        </div>
                        <div>
                          <label className="field-label">Email</label>
                          <input
                            className="input"
                            type="email"
                            required
                            value={newUserEmail}
                            onChange={(e) => setNewUserEmail(e.target.value)}
                            placeholder="owner.new@nexq.app"
                          />
                        </div>
                        <div>
                          <label className="field-label">Phone</label>
                          <input
                            className="input"
                            required
                            value={newUserPhone}
                            onChange={(e) => setNewUserPhone(e.target.value)}
                            placeholder="+919800001234"
                          />
                        </div>
                        <div>
                          <label className="field-label">Password</label>
                          <input
                            className="input"
                            type="password"
                            required
                            minLength={8}
                            value={newUserPassword}
                            onChange={(e) => setNewUserPassword(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="field-label">Role</label>
                          <select
                            className="select"
                            value={newUserRole}
                            onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                          >
                            <option value="OWNER">OWNER</option>
                            <option value="STAFF">STAFF</option>
                            <option value="CUSTOMER">CUSTOMER</option>
                            <option value="ADMIN">ADMIN</option>
                          </select>
                        </div>
                        {newUserRole === "STAFF" && (
                          <div>
                            <label className="field-label">Assigned Store</label>
                            <select
                              className="select"
                              value={newUserBizId}
                              onChange={(e) => setNewUserBizId(e.target.value)}
                            >
                              {businesses.map((b) => (
                                <option key={b.business_id} value={b.business_id}>
                                  {b.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                        <Button variant="secondary" onClick={() => setShowCreateUser(false)}>
                          Cancel
                        </Button>
                        <Button type="submit" variant="primary" disabled={busyKey === "create-user"}>
                          {busyKey === "create-user" ? "Creating…" : "Create Account"}
                        </Button>
                      </div>
                    </Card>
                  </form>
                )}

                <Card padding="none">
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>User</th>
                          <th>Role</th>
                          <th>Authorized Stores / Assignment</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredUsers.map((u) => {
                          const isSelf = u.user_id === user?.user_id;
                          return (
                            <tr key={u.user_id}>
                              <td>
                                <div style={{ fontWeight: 700 }}>{u.name}</div>
                                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                                  {u.email} · {u.phone}
                                </div>
                              </td>
                              <td>
                                <select
                                  className="select"
                                  style={{ minHeight: 34, padding: "4px 8px", width: "auto", fontSize: 12 }}
                                  disabled={isSelf || busyKey === `u-upd-${u.user_id}`}
                                  value={u.role}
                                  onChange={(e) =>
                                    void handleUpdateUser(u.user_id, { role: e.target.value as UserRole })
                                  }
                                >
                                  <option value="OWNER">OWNER</option>
                                  <option value="STAFF">STAFF</option>
                                  <option value="CUSTOMER">CUSTOMER</option>
                                  <option value="ADMIN">ADMIN</option>
                                </select>
                              </td>
                              <td>
                                {u.owned_businesses.length > 0 ? (
                                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                                    {u.owned_businesses.map((ob) => (
                                      <Badge key={ob.business_id} variant="blue">
                                        {ob.name}
                                      </Badge>
                                    ))}
                                  </div>
                                ) : u.staff_business_name ? (
                                  <Badge variant="neutral">Staff @ {u.staff_business_name}</Badge>
                                ) : (
                                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>—</span>
                                )}
                              </td>
                              <td>
                                <Badge variant={u.is_active ? "green" : "red"}>
                                  {u.is_active ? "Active" : "Disabled"}
                                </Badge>
                              </td>
                              <td>
                                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                  {(u.role === "OWNER" || u.role === "ADMIN") && (
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={() => {
                                        setNewBizOwnerId(u.user_id);
                                        setShowCreateBiz(true);
                                        setTab("businesses");
                                      }}
                                    >
                                      + Add Business
                                    </Button>
                                  )}
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={isSelf || busyKey === `u-upd-${u.user_id}`}
                                    onClick={() =>
                                      void handleUpdateUser(u.user_id, { is_active: !u.is_active })
                                    }
                                  >
                                    {u.is_active ? "Disable" : "Enable"}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={isSelf || busyKey === `u-del-${u.user_id}`}
                                    onClick={() => void handleDeleteUser(u)}
                                  >
                                    <Trash2 size={13} /> Delete
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}

            {/* 5. REWARDS/PROMOS, SECTORS & REVIEWS */}
            {tab === "moderation" && (
              <div style={{ display: "grid", gap: 16 }}>
                <form onSubmit={handleCreateReward}>
                  <Card>
                    <h4 style={{ margin: "0 0 10px", display: "flex", alignItems: "center", gap: 6 }}>
                      <Gift size={16} color="var(--primary)" /> Publish Reward / Promotional Offer
                    </h4>
                    <div className="grid-3">
                      <div>
                        <label className="field-label">Store Scope</label>
                        <select
                          className="select"
                          value={rewBizId}
                          onChange={(e) => setRewBizId(e.target.value)}
                        >
                          <option value="">Platform-Wide (All Stores)</option>
                          {businesses.map((b) => (
                            <option key={b.business_id} value={b.business_id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="field-label">Offer / Reward Name</label>
                        <input
                          className="input"
                          required
                          placeholder="e.g. 20% Off Express Diagnostics"
                          value={rewName}
                          onChange={(e) => setRewName(e.target.value)}
                        />
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                        <div>
                          <label className="field-label">Points</label>
                          <input
                            className="input"
                            type="number"
                            min={1}
                            value={rewPoints}
                            onChange={(e) => setRewPoints(Number(e.target.value))}
                          />
                        </div>
                        <div>
                          <label className="field-label">Type</label>
                          <select
                            className="select"
                            value={rewType}
                            onChange={(e) => setRewType(e.target.value as "DISCOUNT" | "VOUCHER" | "PERK")}
                          >
                            <option value="PERK">PERK</option>
                            <option value="DISCOUNT">DISCOUNT</option>
                            <option value="VOUCHER">VOUCHER</option>
                          </select>
                        </div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                      <input
                        className="input"
                        style={{ flex: 1, minWidth: 220 }}
                        required
                        placeholder="Short promotional description…"
                        value={rewDesc}
                        onChange={(e) => setRewDesc(e.target.value)}
                      />
                      <Button type="submit" variant="primary" disabled={busyKey === "create-rew"}>
                        <PlusCircle size={15} /> Publish Offer
                      </Button>
                    </div>
                  </Card>
                </form>

                <Card padding="none">
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Reward / Offer</th>
                          <th>Store</th>
                          <th>Points &amp; Type</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rewards.map((r) => (
                          <tr key={r.reward_id}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{r.name}</div>
                              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{r.description}</div>
                            </td>
                            <td>{r.business_name ?? "Platform Global"}</td>
                            <td>
                              <Badge variant="purple">{r.points_required} pts</Badge>{" "}
                              <Badge variant="neutral">{r.type}</Badge>
                            </td>
                            <td>
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={busyKey === `rew-del-${r.reward_id}`}
                                onClick={() => void handleDeleteReward(r.reward_id)}
                              >
                                <Trash2 size={13} /> Delete
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>

                <Card>
                  <h4 style={{ margin: "0 0 10px", display: "flex", alignItems: "center", gap: 6 }}>
                    <Tags size={16} color="var(--primary)" /> Sectors ({sectors.length})
                  </h4>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {sectors.map((s) => (
                      <div
                        key={s.sector_code}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "6px 10px",
                          borderRadius: 999,
                          background: "var(--surface-alt)",
                          border: "1px solid var(--border)",
                          fontSize: 12,
                        }}
                      >
                        <span>
                          <strong>{s.display_name}</strong> ({s.venue_count})
                        </span>
                        {s.venue_count === 0 && (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ minWidth: 24, minHeight: 24, border: "none", background: "transparent" }}
                            aria-label={`Delete sector ${s.display_name}`}
                            disabled={busyKey === `sec-del-${s.sector_code}`}
                            onClick={() => void handleDeleteSector(s.sector_code)}
                          >
                            <Trash2 size={13} color="var(--crowd-red-dot)" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </Card>

                <Card padding="none">
                  <div className="discover-panel-header">
                    <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                      <Star size={16} color="#f59e0b" /> Customer Reviews Moderation ({reviews.length})
                    </div>
                  </div>
                  {reviews.length === 0 ? (
                    <EmptyState icon={<Star size={24} />} title="No visitor reviews" description="Reviews submitted after visits appear here." />
                  ) : (
                    <div className="table-scroll">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Venue &amp; Customer</th>
                            <th>Rating</th>
                            <th>Comment</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reviews.slice(0, 25).map((rv) => (
                            <tr key={rv.log_id}>
                              <td>
                                <div style={{ fontWeight: 700 }}>{rv.business_name}</div>
                                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{rv.customer_name}</div>
                              </td>
                              <td style={{ color: "#f59e0b", fontWeight: 700 }}>
                                {"★".repeat(rv.star_rating)}
                              </td>
                              <td style={{ whiteSpace: "normal", maxWidth: 360 }}>
                                {rv.comment ?? "—"}
                              </td>
                              <td>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={busyKey === `rev-del-${rv.log_id}`}
                                  onClick={() => void handleDeleteReview(rv.log_id)}
                                >
                                  <Trash2 size={13} /> Delete
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </div>
            )}
          </div>
        )}
      </WorkspaceLayout>
    </RoleGuard>
  );
}
