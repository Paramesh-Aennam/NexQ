import { Link, useParams } from "react-router-dom";
import { LogIn, Ticket } from "lucide-react";
import { LiveTicketPanel } from "../components/LiveTicketPanel";
import { CustomerLayout } from "../components/layout/CustomerLayout";
import { Button, Card, EmptyState, Skeleton } from "../components/ui";
import { useAuth } from "../context/AuthContext";

export function LiveTicketPage() {
  const { id } = useParams<{ id?: string }>();
  const {
    token,
    user,
    authLoading,
    tickets,
    appointments,
    wsStatus,
    chimesEnabled,
    setChimesEnabled,
    feedbackTicket,
    setFeedbackTicket,
    refreshCustomerState,
  } = useAuth();

  return (
    <CustomerLayout>
      {authLoading ? (
        <div style={{ maxWidth: 820, margin: "0 auto", display: "grid", gap: 16 }}>
          <Skeleton height={260} />
          <Skeleton height={120} />
        </div>
      ) : !token || !user || user.role !== "CUSTOMER" ? (
        <div style={{ maxWidth: 520, margin: "24px auto" }}>
          <Card elevated padding="lg">
            <EmptyState
              icon={<Ticket size={28} />}
              title="Sign in to view your queue"
              description="Your live digital boarding pass, real-time position updates, and single-use check-in QR live here."
              action={
                <Link to="/login" state={{ from: `/ticket/${id ?? "active"}` }}>
                  <Button variant="primary" size="lg">
                    <LogIn size={16} /> Sign In / Sign Up
                  </Button>
                </Link>
              }
            />
          </Card>
        </div>
      ) : (
        <LiveTicketPanel
          token={token}
          tickets={tickets}
          appointments={appointments}
          selectedTicketId={id}
          wsStatus={wsStatus}
          chimesEnabled={chimesEnabled}
          onToggleChimes={setChimesEnabled}
          feedbackTicket={feedbackTicket}
          onDismissFeedback={() => setFeedbackTicket(null)}
          onOpenFeedback={(tk) => setFeedbackTicket(tk)}
          onRefresh={() => refreshCustomerState()}
        />
      )}
    </CustomerLayout>
  );
}
