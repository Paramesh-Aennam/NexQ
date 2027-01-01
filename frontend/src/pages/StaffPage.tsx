import { useSearchParams } from "react-router-dom";
import { StaffPortal } from "../components/StaffPortal";
import { RoleGuard } from "../components/layout/RoleGuard";
import { WorkspaceLayout } from "../components/layout/WorkspaceLayout";
import { useAuth } from "../context/AuthContext";

export function StaffPage() {
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const businessId = searchParams.get("business_id") ?? undefined;

  return (
    <RoleGuard allowedRoles={["STAFF", "OWNER", "ADMIN"]}>
      <WorkspaceLayout title="Counter Portal">
        {token && (
          <StaffPortal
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
