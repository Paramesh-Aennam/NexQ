import { useSearchParams } from "react-router-dom";
import { OwnerDashboard } from "../components/OwnerDashboard";
import { RoleGuard } from "../components/layout/RoleGuard";
import { WorkspaceLayout } from "../components/layout/WorkspaceLayout";
import { useAuth } from "../context/AuthContext";

export function OwnerPage() {
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const businessId = searchParams.get("business_id") ?? undefined;

  return (
    <RoleGuard allowedRoles={["OWNER", "ADMIN"]}>
      <WorkspaceLayout title="Owner Dashboard">
        {token && (
          <OwnerDashboard
            token={token}
            businessId={businessId}
            onSelectBusiness={(nextId) => {
              if (nextId) {
                setSearchParams({ business_id: nextId });
              } else {
                setSearchParams({});
              }
            }}
          />
        )}
      </WorkspaceLayout>
    </RoleGuard>
  );
}
