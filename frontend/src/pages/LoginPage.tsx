import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, BarChart3, Building2, LogOut, MapPin, ShieldCheck, Ticket, User } from "lucide-react";
import { AuthPanel } from "../components/AuthPanel";
import { CustomerLayout } from "../components/layout/CustomerLayout";
import { Badge, Button, Card, LanguageSwitcher, ThemeToggle } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import type { AuthResponse } from "../types";

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, activeTicket, handleAuthSuccess, logout, switchLanguage } = useAuth();
  const from = (location.state as { from?: string } | null)?.from;

  const onSuccess = async (auth: AuthResponse) => {
    const loggedIn = await handleAuthSuccess(auth);
    const isAdmin = loggedIn.role === "ADMIN" || Boolean(loggedIn.is_admin);
    if (isAdmin) {
      navigate(from || "/admin", { replace: true });
    } else if (loggedIn.role === "OWNER") {
      navigate(from === "/staff" || from === "/" ? from : "/owner", { replace: true });
    } else if (loggedIn.role === "STAFF") {
      navigate(from === "/" ? "/" : "/staff", { replace: true });
    } else {
      navigate(
        from && !from.startsWith("/staff") && !from.startsWith("/owner") && !from.startsWith("/admin")
          ? from
          : "/",
        { replace: true }
      );
    }
  };

  const isAdmin = user?.role === "ADMIN" || Boolean(user?.is_admin);

  return (
    <CustomerLayout>
      {user ? (
        <div style={{ maxWidth: 480, margin: "20px auto" }}>
          <Card elevated padding="lg" style={{ display: "grid", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div className="empty-state-icon" style={{ width: 52, height: 52 }}>
                <User size={24} />
              </div>
              <div style={{ minWidth: 0 }}>
                <h2 style={{ margin: 0, fontSize: 20 }}>{user.name}</h2>
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>{user.email}</div>
                <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                  <Badge variant="blue">{isAdmin ? "ADMIN" : user.role}</Badge>
                  {(user.role === "CUSTOMER" || isAdmin) &&
                    user.loyalty_points !== null &&
                    user.loyalty_points !== undefined && (
                      <Badge variant="purple">{user.loyalty_points} pts</Badge>
                    )}
                </div>
              </div>
            </div>

            {(user.role === "CUSTOMER" || isAdmin) && activeTicket && (
              <Link to={`/ticket/${activeTicket.ticket_id}`}>
                <Button variant="primary" fullWidth>
                  <Ticket size={16} /> View Active Ticket ({activeTicket.ticket_id})
                </Button>
              </Link>
            )}

            {isAdmin && (
              <Link to="/admin">
                <Button variant="primary" fullWidth>
                  <ShieldCheck size={16} /> Open Platform Admin Console <ArrowRight size={16} />
                </Button>
              </Link>
            )}

            {(user.role === "OWNER" || isAdmin) && (
              <Link to="/owner">
                <Button variant={isAdmin ? "secondary" : "primary"} fullWidth>
                  <BarChart3 size={16} /> Open Owner Dashboard <ArrowRight size={16} />
                </Button>
              </Link>
            )}

            {(user.role === "STAFF" || user.role === "OWNER" || isAdmin) && (
              <>
                <Link to="/staff">
                  <Button variant={user.role === "STAFF" ? "primary" : "secondary"} fullWidth>
                    <Building2 size={16} /> Open Staff Counter Portal <ArrowRight size={16} />
                  </Button>
                </Link>
                <Link to="/">
                  <Button variant="secondary" fullWidth>
                    <MapPin size={16} /> Open Discover Map
                  </Button>
                </Link>
              </>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                paddingTop: 14,
                borderTop: "1px solid var(--border)",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <LanguageSwitcher onChange={(lang) => void switchLanguage(lang)} />
              <ThemeToggle />
            </div>

            <Button
              variant="danger"
              fullWidth
              onClick={() => {
                logout();
                navigate("/login");
              }}
            >
              <LogOut size={16} /> Sign Out
            </Button>
          </Card>
        </div>
      ) : (
        <AuthPanel onSuccess={(auth) => void onSuccess(auth)} />
      )}
    </CustomerLayout>
  );
}
