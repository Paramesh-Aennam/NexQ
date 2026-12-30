import type { ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Award, LogIn, LogOut, MapPin, Ticket, User } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Badge, Button, ConnectionBadge, LanguageSwitcher, ThemeToggle } from "../ui";

export function CustomerLayout({
  flush = false,
  children,
}: {
  flush?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    user,
    activeTicket,
    wsStatus,
    toast,
    setToast,
    logout,
    switchLanguage,
  } = useAuth();

  const ticketPath = activeTicket ? `/ticket/${activeTicket.ticket_id}` : "/ticket/active";
  const accountPath = "/login";

  return (
    <div className="app-shell">
      <header className="customer-topbar">
        <Link to="/" className="brand-link">
          <div className="brand-badge">NQ</div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">{t("appTitle")}</div>
            <div className="brand-sub desktop-only">{t("appTagline")}</div>
          </div>
        </Link>

        {/* Desktop top navigation — strictly customer-only tabs */}
        <nav className="desktop-nav-links" aria-label="Customer navigation">
          <NavLink
            to="/"
            end
            className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
          >
            <MapPin size={16} /> Discover
          </NavLink>
          <NavLink
            to={ticketPath}
            className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
          >
            <Ticket size={16} /> My Queue
            {activeTicket && (
              <Badge variant="green" className="mono">
                {activeTicket.ticket_id}
              </Badge>
            )}
          </NavLink>
          <NavLink
            to="/rewards"
            className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
          >
            <Award size={16} /> Rewards
          </NavLink>
        </nav>

        <div className="topbar-right">
          {activeTicket && (
            <div className="desktop-only">
              <ConnectionBadge status={wsStatus} />
            </div>
          )}

          <div className="desktop-only">
            <LanguageSwitcher onChange={(lang) => void switchLanguage(lang)} />
          </div>

          <ThemeToggle />

          {user ? (
            <div className="desktop-only" style={{ alignItems: "center", gap: 8 }}>
              <Badge variant="blue">
                {user.name}
                {user.role === "CUSTOMER" &&
                  user.loyalty_points !== null &&
                  user.loyalty_points !== undefined &&
                  ` · ${user.loyalty_points} pts`}
              </Badge>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  logout();
                  navigate("/");
                }}
              >
                <LogOut size={15} /> {t("nav.signOut")}
              </Button>
            </div>
          ) : (
            <Link to="/login" className="desktop-only">
              <Button variant="primary" size="sm">
                <LogIn size={15} /> {t("nav.signIn")}
              </Button>
            </Link>
          )}
        </div>
      </header>

      {toast && (
        <div className="toast-container" role="status" aria-live="polite">
          <div className="toast-banner">
            <span>{toast}</span>
            <Button variant="secondary" size="sm" onClick={() => setToast(null)}>
              OK
            </Button>
          </div>
        </div>
      )}

      <main className={flush ? "main-content-flush" : "main-content"}>{children}</main>

      {/* Mobile fixed bottom navigation bar — 4 labeled tabs */}
      <nav className="bottom-nav" aria-label="Mobile customer navigation">
        <NavLink
          to="/"
          end
          className={({ isActive }) => `bottom-nav-item ${isActive ? "active" : ""}`}
        >
          <MapPin size={20} />
          <span>Discover</span>
        </NavLink>
        <NavLink
          to={ticketPath}
          className={({ isActive }) => `bottom-nav-item ${isActive ? "active" : ""}`}
        >
          <Ticket size={20} />
          <span>My Queue</span>
          {activeTicket && <span className="bottom-nav-badge" aria-label="Active ticket" />}
        </NavLink>
        <NavLink
          to="/rewards"
          className={({ isActive }) => `bottom-nav-item ${isActive ? "active" : ""}`}
        >
          <Award size={20} />
          <span>Rewards</span>
        </NavLink>
        <NavLink
          to={accountPath}
          className={({ isActive }) => `bottom-nav-item ${isActive ? "active" : ""}`}
        >
          <User size={20} />
          <span>Account</span>
        </NavLink>
      </nav>
    </div>
  );
}
