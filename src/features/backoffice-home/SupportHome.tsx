import { Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader, RelativeTime } from "../../components/shared";
import { Button } from "../../components/ui/button";
import { Card, CardHeader, CardTitle } from "../../components/ui/card";
import { SearchInput } from "../../components/ui/search-input";
import { SegmentedControl } from "../../components/ui/segmented-control";
import { useSupportSummary } from "../backoffice/api";
import { useReturnsByStatus, useStuckOrderList } from "./api";
import { Metric, MetricGrid, Panel, PanelGrid, Row } from "./parts";

const LOOKUPS = {
  customer: { label: "Customer", to: "/admin/marketplace/customers" },
  order: { label: "Order", to: "/admin/marketplace/orders" },
  return: { label: "Return", to: "/admin/marketplace/returns?status=ALL" },
} as const;

function QuickLookup() {
  const [kind, setKind] = useState<keyof typeof LOOKUPS>("customer");
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = q.trim();
    if (!text) return;
    const [path, query = ""] = LOOKUPS[kind].to.split("?");
    const params = new URLSearchParams(query);
    params.set("q", text);
    navigate(`${path}?${params}`);
  };
  return (
    <Card className="p-5">
      <CardHeader className="mb-3">
        <CardTitle className="text-base">Quick lookup</CardTitle>
      </CardHeader>
      <form onSubmit={submit} className="space-y-3">
        <SegmentedControl
          label="Look up a"
          value={kind}
          onValueChange={(v) => setKind(v as keyof typeof LOOKUPS)}
          segments={Object.entries(LOOKUPS).map(([value, { label }]) => ({
            value,
            label,
          }))}
        />
        <SearchInput
          aria-label={`Find a ${LOOKUPS[kind].label.toLowerCase()}`}
          placeholder={
            kind === "customer"
              ? "Name or phone"
              : kind === "order"
                ? "Order number"
                : "Return or order number"
          }
          value={q}
          onValueChange={setQ}
        />
        <Button type="submit" leadingIcon={<Search size={16} />}>
          Look up
        </Button>
      </form>
    </Card>
  );
}

export default function SupportHome() {
  const summary = useSupportSummary(),
    disputed = useReturnsByStatus("DISPUTED"),
    requested = useReturnsByStatus("REQUESTED"),
    stuck = useStuckOrderList();
  return (
    <>
      <PageHeader
        title="Support home"
        description="Customers waiting on you."
      />
      <MetricGrid>
        <Metric
          label="Open returns"
          query={summary}
          value={(d) => d.openReturns}
          to="/admin/marketplace/returns?status=ALL"
        />
        <Metric
          label="Disputes"
          query={summary}
          value={(d) => d.disputedReturns}
          to="/admin/marketplace/returns?status=DISPUTED"
        />
        <Metric
          label="Stuck orders"
          query={summary}
          value={(d) => d.stuckOrders}
          detail={() => "Paid, not shipped for over 24 h"}
          to="/admin/marketplace/orders?slaBreached=true"
        />
      </MetricGrid>
      <PanelGrid>
        <Panel
          title="Disputes and return requests"
          to="/admin/marketplace/returns"
          query={disputed}
          isEmpty={(d) =>
            d.content.length === 0 && !requested.data?.content.length
          }
          emptyTitle="No disputes right now."
        >
          {(d) =>
            [...d.content, ...(requested.data?.content ?? [])]
              .slice(0, 5)
              .map((r) => (
                <Row
                  key={r.id}
                  to={`/admin/marketplace/returns/${r.id}`}
                  title={`${r.returnNumber} · ${r.customer.name}`}
                  meta={`Order ${r.orderNumber} · ${r.status === "DISPUTED" ? "Disputed" : "Requested"}`}
                  end={<RelativeTime value={r.createdAt} />}
                />
              ))
          }
        </Panel>
        <Panel
          title="Stuck orders"
          to="/admin/marketplace/orders?slaBreached=true"
          query={stuck}
          isEmpty={(d) => d.content.length === 0}
          emptyTitle="No orders are stuck."
          emptyIllustration="empty-orders"
        >
          {(d) =>
            d.content.map((o) => (
              <Row
                key={o.id}
                to={`/admin/marketplace/orders/${o.id}`}
                title={`${o.orderNumber} · ${o.customer.name}`}
                meta={o.seller.name}
                end={<RelativeTime value={o.createdAt} />}
              />
            ))
          }
        </Panel>
        <QuickLookup />
      </PanelGrid>
    </>
  );
}
