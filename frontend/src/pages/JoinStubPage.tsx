import { Link, useParams } from "react-router-dom";
import { ArrowLeft, QrCode } from "lucide-react";
import { CustomerLayout } from "../components/layout/CustomerLayout";
import { Badge, Button, Card, EmptyState } from "../components/ui";

export function JoinStubPage() {
  const { storeId } = useParams<{ storeId: string }>();

  return (
    <CustomerLayout>
      <div style={{ maxWidth: 520, margin: "24px auto" }}>
        <Card elevated padding="lg">
          <div style={{ textAlign: "center", marginBottom: 8 }}>
            <Badge variant="purple">Phase 2 Placeholder</Badge>
          </div>
          <EmptyState
            icon={<QrCode size={28} />}
            title="Walk-In QR Express Join"
            description={`This instant join route for store "${storeId ?? "unknown"}" is reserved for Phase 2 storefront QR posters.`}
            action={
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
                {storeId && (
                  <Link to={`/store/${storeId}`}>
                    <Button variant="primary">Open Store Page</Button>
                  </Link>
                )}
                <Link to="/">
                  <Button variant="secondary">
                    <ArrowLeft size={16} /> Back to Discover
                  </Button>
                </Link>
              </div>
            }
          />
        </Card>
      </div>
    </CustomerLayout>
  );
}
