import type { ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BarChart3, Building2, LogOut, MapPin, ShieldCheck } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Badge, Button, ColdStartBanner, LanguageSwitcher, ThemeToggle } from "../ui";

export function WorkspaceLayout({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, logout, switchLanguage } = useAuth();
  const isAdmin = user?.role === "ADMIN" || Boolean(user?.is_admin);
  const isOwner = user?.role === "OWNER" || isAdmin;
  const homePath = isAdmin ? "/admin" : isOwner ? "/owner" : "/staff";

  return (
    <div className="app-shell">
      <header className="workspace-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          <Link to={homePath} className="brand-link">
            <div className="brand-badge">NQ</div>
            <div style={{ minWidth: 0 }}>
              <div className="brand-title" style={{ fontSize: 16 }}>
                NexQ <span style={{ color: "var(--text-muted)", fontWeight: 600 }}>· {title}</span>
              </div>
              {user && (
                <div className="brand-sub">
                  {user.name} ({isAdmin ? "ADMIN" : user.role})
                </div>
              )}
            </div>
          </Link>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div
            className="lang-switcher"
            role="group"
            aria-label="Workspace navigation"
          >
            <NavLink
              to="/"
              end
              className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
              style={{ minHeight: 38, padding: "0 10px", fontSize: 12 }}
            >
              <MapPin size={14} /> Discover Map
            </NavLink>
            <NavLink
              to="/staff"
              className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
              style={{ minHeight: 38, padding: "0 10px", fontSize: 12 }}
            >
              <Building2 size={14} /> Staff
            </NavLink>
            {isOwner && (
              <NavLink
                to="/owner"
                className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
                style={{ minHeight: 38, padding: "0 10px", fontSize: 12 }}
              >
                <BarChart3 size={14} /> Owner
              </NavLink>
            )}
            {isAdmin && (
              <NavLink
                to="/admin"
                className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
                style={{ minHeight: 38, padding: "0 10px", fontSize: 12 }}
              >
                <ShieldCheck size={14} /> Admin
              </NavLink>
            )}
          </div>

          {!isOwner && user && <Badge variant="blue">Staff Counter</Badge>}

          <LanguageSwitcher onChange={(lang) => void switchLanguage(lang)} />
          <ThemeToggle />

          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              logout();
              navigate("/login");
            }}
          >
            <LogOut size={15} /> {t("nav.signOut")}
          </Button>
        </div>
      </header>

      <ColdStartBanner />

      <main className="main-content" style={{ paddingBottom: 32 }}>
        {children}
      </main>
    </div>
  );
}
