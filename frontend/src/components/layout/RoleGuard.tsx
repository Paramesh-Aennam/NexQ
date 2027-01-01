import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import type { UserRole } from "../../types";
import { Button, Card, EmptyState, Skeleton } from "../ui";

export function RoleGuard({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: ReactNode;
}) {
  const { user, token, authLoading } = useAuth();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="main-content" style={{ display: "grid", gap: 16 }}>
        <Skeleton height={64} />
        <div className="grid-3">
          <Skeleton height={120} />
          <Skeleton height={120} />
          <Skeleton height={120} />
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  const isAdmin = user.role === "ADMIN" || Boolean(user.is_admin);
  if (!isAdmin && !allowedRoles.includes(user.role)) {
    const fallbackPath =
      user.role === "OWNER" ? "/owner" : user.role === "STAFF" ? "/staff" : "/";
    const fallbackLabel =
      user.role === "OWNER"
        ? "Owner Dashboard"
        : user.role === "STAFF"
          ? "Staff Counter Portal"
          : "Discover Map";

    return (
      <div className="main-content" style={{ maxWidth: 520, paddingTop: 48 }}>
        <Card elevated padding="lg">
          <EmptyState
            icon={<ShieldAlert size={28} />}
            title="Restricted workspace"
            description={`You are signed in as ${user.role}. This page requires ${allowedRoles.join(" or ")} access.`}
            action={
              <Link to={fallbackPath}>
                <Button variant="primary">Go to {fallbackLabel}</Button>
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
