import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Tv } from "lucide-react";
import { Badge, Button, Card, EmptyState, ThemeToggle } from "../components/ui";

export function TvDisplayStubPage() {
  const { storeId } = useParams<{ storeId: string }>();

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 24,
        background: "var(--bg)",
      }}
    >
      <div style={{ position: "fixed", top: 16, right: 16 }}>
        <ThemeToggle />
      </div>
      <Card elevated padding="lg" style={{ maxWidth: 560, width: "100%" }}>
        <div style={{ textAlign: "center", marginBottom: 8 }}>
          <Badge variant="purple">Phase 2 Placeholder</Badge>
        </div>
        <EmptyState
          icon={<Tv size={30} />}
          title="Live Lobby TV Board"
          description={`Full-screen waiting room display for store "${storeId ?? "unknown"}" is reserved for Phase 2 (showing live now-serving tokens and upcoming queue).`}
          action={
            <Link to="/">
              <Button variant="primary">
                <ArrowLeft size={16} /> Back to NexQ
              </Button>
            </Link>
          }
        />
      </Card>
    </div>
  );
}
