import { PageHeader, RelativeTime } from "../../components/shared";
import {
  useFailedEvents,
  useLatestAudit,
  useModerationCount,
  useReturnsByStatus,
  useSellersWaiting,
} from "./api";
import { Metric, MetricGrid, Panel, PanelGrid, Row } from "./parts";

export default function AdminHome() {
  const moderation = useModerationCount(),
    sellers = useSellersWaiting(),
    disputed = useReturnsByStatus("DISPUTED"),
    requested = useReturnsByStatus("REQUESTED"),
    failedEvents = useFailedEvents(),
    audit = useLatestAudit();
  return (
    <>
      <PageHeader
        title="Admin home"
        description="What needs a decision, and how the system is doing."
      />
      <MetricGrid>
        <Metric
          label="Products to review"
          query={moderation}
          value={(d) => d.totalElements}
          to="/admin/marketplace/moderation"
        />
        <Metric
          label="Sellers waiting"
          query={sellers}
          value={(d) => d.totalElements}
          to="/admin/marketplace/sellers?status=UNDER_REVIEW"
        />
        <Metric
          label="Open returns"
          query={disputed}
          value={(d) => d.totalElements + (requested.data?.totalElements ?? 0)}
          detail={(d) => `${d.totalElements} disputed`}
          to="/admin/marketplace/returns"
        />
        <Metric
          label="System health"
          query={failedEvents}
          value={(d) => (d.totalElements === 0 ? "Healthy" : "Degraded")}
          detail={(d) =>
            d.totalElements === 0
              ? "No failed events"
              : `${d.totalElements} failed event${d.totalElements === 1 ? "" : "s"}`
          }
          to="/admin/events"
        />
      </MetricGrid>
      <PanelGrid>
        <Panel
          title="Moderation queue"
          to="/admin/marketplace/moderation"
          query={moderation}
          isEmpty={(d) => d.content.length === 0}
          emptyTitle="No products are waiting for review."
        >
          {(d) =>
            d.content.map((p) => (
              <Row
                key={p.id}
                to="/admin/marketplace/moderation"
                title={p.name}
                meta={p.seller?.name}
              />
            ))
          }
        </Panel>
        <Panel
          title="Disputed returns"
          to="/admin/marketplace/returns"
          query={disputed}
          isEmpty={(d) => d.content.length === 0}
          emptyTitle="No disputed returns."
        >
          {(d) =>
            d.content.map((r) => (
              <Row
                key={r.id}
                to={`/admin/marketplace/returns/${r.id}`}
                title={`${r.returnNumber} · ${r.customer.name}`}
                meta={`Order ${r.orderNumber} · ${r.seller.name}`}
              />
            ))
          }
        </Panel>
        <div className="lg:col-span-2">
          <Panel
            title="Latest audit entries"
            to="/admin/audit"
            query={audit}
            isEmpty={(d) => d.length === 0}
            emptyTitle="No audit entries yet."
            emptyIllustration="empty-statement"
          >
            {(d) =>
              d.map((e) => (
                <Row
                  key={e.id}
                  to="/admin/audit"
                  title={e.action}
                  meta={`${e.actor} · ${e.subject}`}
                  end={<RelativeTime value={e.createdAt} />}
                />
              ))
            }
          </Panel>
        </div>
      </PanelGrid>
    </>
  );
}
