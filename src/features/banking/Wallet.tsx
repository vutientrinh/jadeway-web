import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Big from "big.js";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BanknoteArrowDown,
  CircleCheck,
  Eye,
  EyeOff,
  FileText,
  Gauge,
  Info,
  KeyRound,
  Landmark,
  QrCode as QrCodeIcon,
  ScanLine,
  Send as SendIcon,
  ShieldCheck,
  Users,
  WalletCards,
} from "lucide-react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { Button } from "../../components/ui/button";
import { InfoCard, InfoLine, WithAside } from "../../components/InfoCard";
import { Illustration } from "../../components/brand/Illustration";
import { ErrorState, Money, StatusBadge } from "../../components/shared";
import { ApiError, request } from "./client";
import type {
  Page,
  Recipient,
  TopUp,
  Transaction,
  Transfer,
  Wallet,
} from "./types";
import { Field } from "../../components/ui/field";
import { Input } from "../../components/ui/input";
import { DateField } from "../../components/ui/date-field";
import { Meter } from "../../components/ui/meter";
import { Select } from "../../components/ui/select";
import { OtpChallenge } from "./OtpChallenge";
import { useAuth } from "./AuthContext";
import { useBalanceVisibility } from "./useBalanceVisibility";
import { topUpHeadroom, topUpLimitMessage } from "./topUpLimit";
import { flushSync } from "react-dom";
import "./statement.css";
import { downloadReceipt, downloadImage } from "./download";
import { parsePayment, validAmount, paymentLink } from "./paymentLink";
const getWallet = () => request<Wallet>("/wallets/me");
/** Monthly outflow limit minus what is already used (whole VND strings, no floats). */
function monthlyLeft(wallet: Wallet) {
  return new Big(wallet.limits.monthlyOutflow)
    .minus(wallet.limits.monthlyOutflowUsed)
    .toFixed();
}
const getTransactions = (query = "") =>
  request<Page<Transaction>>(`/wallets/me/transactions${query}`);
function AmountInput({
  value,
  onChange,
  error,
  disabled,
  optional = false,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  disabled?: boolean;
  optional?: boolean;
}) {
  return (
    <Field
      label="Amount (VND)"
      error={error && <span role="alert">{error}</span>}
    >
      <Input
        required={!optional}
        disabled={disabled}
        inputMode="numeric"
        fieldSize="lg"
        value={value.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        className="text-right text-lg tabular-nums"
        trailing="₫"
      />
    </Field>
  );
}
function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <ErrorState
      message={error instanceof Error ? error.message : "Unable to load data."}
      retry={retry}
    />
  );
}
function QrCode({ payload, label }: { payload: string; label: string }) {
  const [result, setResult] = useState<{ payload: string; svg: string }>();
  const [failure, setFailure] = useState<{
    payload: string;
    message: string;
  }>();
  useEffect(() => {
    let active = true;
    void import("qrcode")
      .then(({ default: QRCode }) =>
        QRCode.toString(payload, {
          type: "svg",
          errorCorrectionLevel: "M",
          margin: 2,
          width: 240,
        }),
      )
      .then((result) => {
        if (active) setResult({ payload, svg: result });
      })
      .catch(() => {
        if (active)
          setFailure({
            payload,
            message: "Could not create QR code. Copy the text below.",
          });
      });
    return () => {
      active = false;
    };
  }, [payload]);
  return (
    <div className="mt-5">
      {result?.payload === payload ? (
        <img
          className="h-60 w-60 rounded-md border border-border bg-card p-2"
          src={`data:image/svg+xml,${encodeURIComponent(result.svg)}`}
          alt={label}
          width={240}
          height={240}
        />
      ) : failure?.payload !== payload ? (
        <p role="status">Creating QR code…</p>
      ) : (
        <p role="alert" className="text-sm text-destructive">
          {failure.message}
        </p>
      )}
    </div>
  );
}
function transactionTitle(transaction: Transaction) {
  if (transaction.type === "TOP_UP") return "Top-up";
  if (transaction.type === "TRANSFER_OUT")
    return `Sent to ${transaction.counterparty?.maskedName ?? "recipient"}`;
  if (transaction.type === "TRANSFER_IN")
    return `Received from ${transaction.counterparty?.maskedName ?? "sender"}`;
  if (transaction.type === "PAYMENT") return "Payment";
  if (transaction.type === "REFUND") return "Refund";
  return "Withdrawal";
}
function transactionIcon(transaction: Transaction) {
  if (transaction.type === "TOP_UP") return BanknoteArrowDown;
  if (transaction.type === "TRANSFER_IN") return ArrowDownLeft;
  if (transaction.direction === "OUT") return ArrowUpRight;
  return WalletCards;
}
function TransactionRows({ items }: { items: Transaction[] }) {
  return (
    <ul className="divide-y divide-border">
      {items.map((transaction) => {
        const Icon = transactionIcon(transaction);
        const pending = transaction.status === "PENDING";
        return (
          <li key={transaction.id}>
            <Link
              to={
                transaction.status === "PENDING"
                  ? `/wallet/top-up/${transaction.id}`
                  : `/wallet/tx/${transaction.id}`
              }
              className="flex min-h-16 flex-wrap items-center justify-between gap-3 py-3"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span
                  className={`rounded-full bg-muted p-2 ${pending ? "text-muted-foreground" : transaction.direction === "IN" ? "text-status-completed" : "text-destructive"}`}
                >
                  <Icon size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <strong className="block truncate">
                    {transactionTitle(transaction)}
                  </strong>
                  <span className="text-sm text-muted-foreground">
                    <time dateTime={transaction.createdAt}>
                      {new Date(transaction.createdAt).toLocaleDateString()}
                    </time>{" "}
                    · {transaction.reference}
                  </span>
                </span>
              </span>
              <span className="ml-auto text-right">
                <span
                  className={`font-medium ${pending ? "text-muted-foreground" : transaction.direction === "IN" ? "text-status-completed" : "text-destructive"}`}
                >
                  {transaction.direction === "IN" ? "+" : "−"}
                  <Money amount={transaction.amount} />
                </span>
                <br />
                {transaction.status === "PENDING" ? (
                  <StatusBadge status="PENDING" />
                ) : (
                  <span className="text-sm text-muted-foreground">
                    Balance <Money amount={transaction.balanceAfter} />
                  </span>
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
function Transactions({
  items,
  groupByDay = false,
}: {
  items: Transaction[];
  groupByDay?: boolean;
}) {
  if (!items.length)
    return (
      <div className="py-5 text-center">
        <Illustration name="empty-statement" size="sm" className="mb-3" />
        <p className="text-muted-foreground">
          No transactions yet.{" "}
          <Link className="text-primary" to="/wallet/top-up">
            Top up your wallet
          </Link>
        </p>
      </div>
    );
  if (!groupByDay) return <TransactionRows items={items} />;
  const groups = new Map<string, Transaction[]>();
  for (const transaction of items) {
    const day = transaction.createdAt.slice(0, 10);
    groups.set(day, [...(groups.get(day) ?? []), transaction]);
  }
  return (
    <div className="space-y-5">
      {Array.from(groups, ([day, transactions]) => (
        <section key={day}>
          <h2 className="border-b border-border pb-2 text-sm font-semibold">
            {new Date(`${day}T00:00:00`).toLocaleDateString(undefined, {
              weekday: "long",
              year: "numeric",
              month: "short",
              day: "numeric",
            })}
          </h2>
          <TransactionRows items={transactions} />
        </section>
      ))}
    </div>
  );
}
export function WalletHome() {
  const [visible, setVisible] = useBalanceVisibility(),
    wallet = useQuery({ queryKey: ["wallet"], queryFn: getWallet }),
    transactions = useQuery({
      queryKey: ["wallet", "transactions", "recent"],
      queryFn: () => getTransactions("?size=5"),
    });
  if (wallet.isLoading) return <p role="status">Loading wallet…</p>;
  if (wallet.isError) {
    if (wallet.error instanceof ApiError && wallet.error.status === 404)
      return (
        <div>
          <h1 className="text-h2 font-semibold">Wallet</h1>
          <p className="my-4">Verify your identity to open a wallet.</p>
          <Link to="/me/verify" className="text-primary">
            Verify identity
          </Link>
        </div>
      );
    return <Failure error={wallet.error} retry={() => void wallet.refetch()} />;
  }
  const w = wallet.data!;
  const actions = [
    ["/wallet/top-up", "Top up", BanknoteArrowDown],
    ["/wallet/send", "Send", SendIcon],
    ["/wallet/statement", "Statement", FileText],
    ["/wallet/qr", "My QR", QrCodeIcon],
  ] as const;
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-h2 font-semibold">Wallet</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Verified · Tier {w.kycTier}
            {w.status === "FROZEN" ? " · Frozen" : ""}
          </p>
        </div>
        <Button
          variant="ghost"
          aria-label={visible ? "Hide balance" : "Show balance"}
          className="text-primary"
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
          leadingIcon={visible ? <EyeOff size={18} /> : <Eye size={18} />}
        >
          <span>{visible ? "Hide balance" : "Show balance"}</span>
        </Button>
      </div>
      <section
        aria-label="Wallet balances"
        className="my-6 border-y border-border py-6"
      >
        <p className="text-sm text-muted-foreground">Available balance</p>
        <p className="mt-2 text-display font-semibold tracking-tight">
          {visible ? (
            <Money amount={w.availableBalance} size="display" />
          ) : (
            "••••••"
          )}
        </p>
        <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <p>
            <span className="block text-muted-foreground">Ledger balance</span>
            {visible ? <Money amount={w.ledgerBalance} /> : "••••••"}
          </p>
          <p>
            <span className="block text-muted-foreground">Held</span>
            {visible ? <Money amount={w.heldAmount} /> : "••••••"}
          </p>
        </div>
      </section>
      <nav
        aria-label="Wallet actions"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        {actions.map(([url, label, Icon]) => (
          <Link
            key={url}
            to={url}
            className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-md border border-border bg-card px-3 py-3 text-sm font-medium text-primary hover:bg-muted"
          >
            <Icon size={20} aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
      <section className="mt-8">
        <h2 className="font-semibold">Monthly limit</h2>
        <p className="mt-2">
          <Money amount={w.limits.monthlyOutflowUsed} /> of{" "}
          <Money amount={w.limits.monthlyOutflow} /> used
        </p>
        <Meter
          className="mt-3 max-w-md"
          label="Monthly outflow used"
          valueText={`${w.limits.monthlyOutflowUsed} of ${w.limits.monthlyOutflow} used`}
          value={
            new Big(w.limits.monthlyOutflow).gt(0)
              ? new Big(w.limits.monthlyOutflowUsed)
                  .div(w.limits.monthlyOutflow)
                  .times(100)
                  .toNumber()
              : 0
          }
        />
      </section>
      <section className="mt-8">
        <div className="flex justify-between">
          <h2 className="font-semibold">Recent transactions</h2>
          <Link to="/wallet/statement" className="text-primary">
            View all
          </Link>
        </div>
        {transactions.isLoading ? (
          <p role="status">Loading transactions…</p>
        ) : transactions.isError ? (
          <Failure
            error={transactions.error}
            retry={() => void transactions.refetch()}
          />
        ) : (
          <Transactions items={transactions.data?.content ?? []} />
        )}
      </section>
    </div>
  );
}
export function TopUpForm() {
  const wallet = useQuery({ queryKey: ["wallet", "me"], queryFn: getWallet });
  const [params] = useSearchParams();
  const [amount, setAmount] = useState(() => {
    const initial = params.get("amount") ?? "";
    return !/\D/.test(initial) && /[1-9]/.test(initial)
      ? initial.replace(/^0+/, "")
      : "";
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const key = useRef(crypto.randomUUID());
  const navigate = useNavigate();
  const headroom = wallet.data
    ? topUpHeadroom(wallet.data.limits.maxBalance, wallet.data.ledgerBalance)
    : undefined;
  const overLimit =
    headroom !== undefined && amount !== "" && new Big(amount).gt(headroom);
  function changeAmount(value: string) {
    setAmount(value);
    setError("");
    key.current = crypto.randomUUID();
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (overLimit || submitting) return;
    setError("");
    setSubmitting(true);
    try {
      const topUp = await request<TopUp>("/wallets/me/top-ups", {
        method: "POST",
        headers: { "Idempotency-Key": key.current },
        body: JSON.stringify({ amount, method: "VIETQR" }),
      });
      navigate(`/wallet/top-up/${topUp.id}`);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to create top-up.",
      );
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <div>
      <h1 className="text-h2 font-semibold">Top up</h1>
      <p className="mt-2 text-muted-foreground">VietQR · Fee 0 ₫</p>
      <WithAside
        className="mt-6"
        aside={
          <>
            <InfoCard title="How top-up works">
              <InfoLine icon={QrCodeIcon}>
                <strong className="text-foreground">1.</strong> Create a VietQR
                code.
              </InfoLine>
              <InfoLine icon={Landmark}>
                <strong className="text-foreground">2.</strong> Pay it from any
                bank app. In this demo, use the Bank simulator.
              </InfoLine>
              <InfoLine icon={CircleCheck}>
                <strong className="text-foreground">3.</strong> Your balance
                updates as soon as the bank confirms.
              </InfoLine>
            </InfoCard>
            <InfoCard title="Limits">
              <dl className="space-y-2">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Fee</dt>
                  <dd className="font-medium">
                    <Money amount="0" />
                  </dd>
                </div>
                {wallet.data?.topUpTtlMinutes !== undefined && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Code valid for</dt>
                    <dd className="font-medium">
                      {wallet.data.topUpTtlMinutes} minutes
                    </dd>
                  </div>
                )}
                {headroom !== undefined && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">You can add up to</dt>
                    <dd className="font-medium">
                      <Money amount={headroom} />
                    </dd>
                  </div>
                )}
              </dl>
              {wallet.isLoading && (
                <p role="status" className="mt-2 text-sm text-muted-foreground">
                  Loading wallet limits…
                </p>
              )}
              {wallet.isError && (
                <Failure
                  error={wallet.error}
                  retry={() => void wallet.refetch()}
                />
              )}
            </InfoCard>
          </>
        }
      >
        <form
          onSubmit={(e) => void submit(e)}
          className="mt-6 max-w-xl space-y-4"
        >
          <AmountInput
            value={amount}
            onChange={changeAmount}
            disabled={submitting}
            error={
              error || (overLimit ? topUpLimitMessage(headroom) : undefined)
            }
          />
          <div className="flex flex-wrap gap-2">
            {["100000", "200000", "500000"].map((v) => (
              <Button
                variant="secondary"
                key={v}
                disabled={submitting}
                onClick={() => changeAmount(v)}
              >
                <Money amount={v} />
              </Button>
            ))}
          </div>
          <Button type="submit" loading={submitting}>
            Create top-up
          </Button>
        </form>
      </WithAside>
    </div>
  );
}
export function TopUpStatus() {
  const { id = "" } = useParams(),
    client = useQueryClient(),
    [clock, setClock] = useState(() => Date.now());
  const query = useQuery({
    queryKey: ["topup", id],
    queryFn: () => request<TopUp>(`/top-ups/${id}`),
    refetchInterval: (q) => (q.state.data?.status === "PENDING" ? 2000 : false),
  });
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (query.data?.status === "COMPLETED")
      void client.invalidateQueries({ queryKey: ["wallet"] });
  }, [query.data?.status, client]);
  if (query.isLoading) return <p role="status">Loading top-up…</p>;
  if (query.isError || !query.data)
    return <Failure error={query.error} retry={() => void query.refetch()} />;
  const t = query.data,
    seconds = Math.max(0, Math.ceil((Date.parse(t.expiresAt) - clock) / 1000));
  return (
    <div>
      <h1 className="text-h2 font-semibold">Top-up status</h1>
      <div className="mt-5">
        <StatusBadge status={t.status} />
        {t.status === "COMPLETED" && t.balanceAfter && (
          <p className="mt-3">
            New balance: <Money amount={t.balanceAfter} />
          </p>
        )}
      </div>
      <p className="mt-4 text-h1 font-semibold">
        <Money amount={t.amount} />
      </p>
      <p className="mt-4">
        Reference: <strong>{t.reference}</strong>
      </p>
      <Button
        variant="link"
        className="mt-2"
        onClick={() => void navigator.clipboard.writeText(t.reference)}
      >
        Copy reference
      </Button>
      {t.status === "PENDING" && (
        <QrCode payload={t.qrPayload} label={`Top-up QR for ${t.reference}`} />
      )}
      <p className="mt-3 break-all text-sm">QR payload: {t.qrPayload}</p>
      {t.status === "PENDING" && (
        <p className="mt-3">
          Expires in {Math.floor(seconds / 60)}:
          {String(seconds % 60).padStart(2, "0")}
        </p>
      )}
      <p className="mt-4 text-sm text-muted-foreground">
        Wallet credit follows bank confirmation.
      </p>
      <Link className="mt-5 inline-block text-primary" to="/bank-sim">
        Open bank simulator
      </Link>
    </div>
  );
}
export function Statement() {
  const [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState("");
  const [params, setParams] = useSearchParams(),
    query = useQuery({
      queryKey: ["wallet", "transactions", params.toString()],
      queryFn: () => getTransactions(`?${params.toString()}`),
    });
  function update(k: string, v: string) {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    n.delete("page");
    setParams(n);
  }
  const [printRows, setPrintRows] = useState<Transaction[] | null>(null);
  async function exportStatement(print = false) {
    if (!query.data) return;
    setExporting(true);
    setExportError("");
    try {
      const filters = new URLSearchParams(params);
      filters.set("size", "100");
      filters.set("page", "0");
      const all: Transaction[] = [];
      let page = 0,
        total = 1;
      while (page < total) {
        filters.set("page", String(page));
        const result = await getTransactions(`?${filters.toString()}`);
        all.push(...result.content);
        total = result.totalPages;
        page++;
      }
      if (print) {
        flushSync(() => setPrintRows(all));
        try {
          if (import.meta.env.MODE !== "test") window.print();
        } finally {
          setPrintRows(null);
        }
        return;
      }
      const rows = [
        ["Date", "Type", "Direction", "Amount VND", "Balance VND", "Reference"],
        ...all.map((t) => [
          t.createdAt,
          t.type,
          t.direction,
          t.amount,
          t.balanceAfter,
          t.reference,
        ]),
      ];
      const text = rows
        .map((row) =>
          row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","),
        )
        .join("\r\n");
      const url = URL.createObjectURL(
        new Blob([text], { type: "text/csv;charset=utf-8" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "wallet-statement.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError(
        e instanceof Error ? e.message : "Could not export statement.",
      );
    } finally {
      setExporting(false);
    }
  }
  return (
    <div className="statement">
      {printRows && (
        <section className="hidden print:block">
          <h1>Wallet statement</h1>
          <TransactionRows items={printRows} />
        </section>
      )}
      <div className="flex flex-wrap justify-between gap-3">
        <h1 className="text-h2 font-semibold">Statement</h1>
        <Button
          variant="secondary"
          disabled={exporting || !query.data?.totalElements}
          onClick={() => void exportStatement(true)}
        >
          Save as PDF
        </Button>
        <Button
          onClick={() => void exportStatement()}
          disabled={exporting || !query.data?.totalElements}
        >
          {exporting ? "Exporting…" : "Export CSV"}
        </Button>
      </div>
      {params.has("contact") && (
        <Button variant="link" onClick={() => update("contact", "")}>
          Clear contact filter
        </Button>
      )}
      {exportError && (
        <p role="alert" className="mt-3 text-destructive">
          {exportError}
        </p>
      )}
      <div className="my-5 flex flex-wrap gap-3">
        {["from", "to"].map((k) => (
          <Field key={k} label={k === "from" ? "From" : "To"}>
            <DateField
              value={params.get(k) ?? ""}
              onChange={(e) => update(k, e.target.value)}
            />
          </Field>
        ))}
        <Field label="Type">
          <Select
            value={params.get("type") ?? ""}
            onChange={(e) => update("type", e.target.value)}
          >
            <option value="">All</option>
            {[
              "TOP_UP",
              "TRANSFER_IN",
              "TRANSFER_OUT",
              "PAYMENT",
              "REFUND",
              "WITHDRAWAL",
            ].map((x) => (
              <option key={x} value={x}>
                {x.replaceAll("_", " ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Direction">
          <Select
            value={params.get("direction") ?? ""}
            onChange={(e) => update("direction", e.target.value)}
          >
            <option value="">All</option>
            <option value="IN">Incoming</option>
            <option value="OUT">Outgoing</option>
          </Select>
        </Field>
      </div>
      {query.isLoading ? (
        <p role="status">Loading statement…</p>
      ) : query.isError ? (
        <Failure error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          <section
            aria-label="Filtered statement totals"
            className="my-5 grid gap-3 rounded-md border border-border p-4 sm:grid-cols-3"
          >
            <p>
              <span className="block text-sm text-muted-foreground">
                Total in
              </span>
              <Money amount={query.data?.summary?.totalIn ?? "0"} />
            </p>
            <p>
              <span className="block text-sm text-muted-foreground">
                Total out
              </span>
              <Money amount={query.data?.summary?.totalOut ?? "0"} />
            </p>
            <p>
              <span className="block text-sm text-muted-foreground">Net</span>
              <Money
                amount={new Big(query.data?.summary?.totalIn ?? "0")
                  .minus(query.data?.summary?.totalOut ?? "0")
                  .toFixed()}
              />
            </p>
          </section>
          {!query.data?.content.length &&
          ["from", "to", "type", "direction"].some((key) => params.has(key)) ? (
            <p className="py-6">
              No transactions match these filters.{" "}
              <Button
                variant="link"
                onClick={() => setParams(new URLSearchParams())}
              >
                Clear filters
              </Button>
            </p>
          ) : (
            <Transactions items={query.data?.content ?? []} />
          )}
          <div className="flex justify-between py-4">
            <Button
              disabled={!query.data?.page}
              onClick={() => {
                const n = new URLSearchParams(params);
                n.set("page", String((query.data?.page ?? 0) - 1));
                setParams(n);
              }}
            >
              Previous
            </Button>
            <span>Page {(query.data?.page ?? 0) + 1}</span>
            <Button
              disabled={
                (query.data?.page ?? 0) + 1 >= (query.data?.totalPages ?? 0)
              }
              onClick={() => {
                const n = new URLSearchParams(params);
                n.set("page", String((query.data?.page ?? 0) + 1));
                setParams(n);
              }}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
export function TransactionDetail() {
  const { id = "" } = useParams(),
    query = useQuery({
      queryKey: ["wallet", "transaction", id],
      queryFn: () => request<Transaction>(`/wallets/me/transactions/${id}`),
    });
  if (query.isLoading) return <p role="status">Loading transaction…</p>;
  if (query.isError || !query.data)
    return <Failure error={query.error} retry={() => void query.refetch()} />;
  const t = query.data;
  return (
    <div>
      <Link to="/wallet/statement" className="text-primary">
        ← Statement
      </Link>
      <h1 className="mt-5 text-h2 font-semibold">{transactionTitle(t)}</h1>
      <p
        className={`mt-4 text-h1 ${t.direction === "IN" ? "text-status-completed" : "text-destructive"}`}
      >
        {t.direction === "IN" ? "+" : "−"}
        <Money amount={t.amount} />
      </p>
      <p className="mt-4">
        <StatusBadge status={t.status} />
      </p>
      <p className="mt-4">
        {t.counterparty?.maskedName} {t.counterparty?.maskedPhone}
      </p>
      <p>Reference: {t.reference}</p>
      <p>
        Balance after: <Money amount={t.balanceAfter} />
      </p>
      <p className="break-all">Journal: {t.journalId}</p>
      {(t.orderId || t.parentOrderId) && (
        <Link
          className="inline-block py-3 text-primary"
          to={
            t.orderId
              ? "/me/orders/" + encodeURIComponent(t.orderId)
              : "/orders/success/" + encodeURIComponent(t.parentOrderId!)
          }
        >
          View order
        </Link>
      )}
      {!!t.lines?.length && (
        <div className="overflow-x-auto">
          <table className="mt-5 w-full text-right text-sm">
            <caption className="mb-2 text-left font-semibold">
              Ledger entries
            </caption>
            <thead>
              <tr>
                <th scope="col" className="text-left">
                  Account
                </th>
                <th scope="col">Debit</th>
                <th scope="col">Credit</th>
              </tr>
            </thead>
            <tbody>
              {t.lines.map((line, i) => (
                <tr className="border-t border-border" key={i}>
                  <td className="py-3 text-left">{line.accountName}</td>
                  <td>
                    <Money amount={line.debit} />
                  </td>
                  <td>
                    <Money amount={line.credit} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {t.note && <p>Note: {t.note}</p>}
      <h2 className="mt-6 font-semibold">Timeline</h2>
      <ol className="mt-3 space-y-2">
        {t.timeline.map((item, index) => (
          <li key={`${item.createdAt}-${index}`}>
            <StatusBadge status={item.status} />{" "}
            <time dateTime={item.createdAt}>
              {new Date(item.createdAt).toLocaleString()}
            </time>
          </li>
        ))}
      </ol>
    </div>
  );
}
export function Receipt() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["wallet", "transaction", id],
    queryFn: () => request<Transaction>(`/wallets/me/transactions/${id}`),
  });
  const [message, setMessage] = useState("");
  if (query.isLoading) return <p role="status">Loading receipt…</p>;
  if (query.isError || !query.data)
    return <Failure error={query.error} retry={() => void query.refetch()} />;
  const tx = query.data;
  const sender = user?.phone ? "******" + user.phone.slice(-4) : "Masked";
  const receiptText = `Transfer receipt\nSender: ${sender}\nAmount: ${tx.amount} VND\nReference: ${tx.reference}\nRecipient: ${tx.counterparty?.maskedName ?? ""}\nNote: ${tx.note || "No note"}\nFee: 0 VND\nTime: ${new Date(tx.createdAt).toLocaleString()}`;
  const share = async () => {
    try {
      if (navigator.share)
        await navigator.share({ title: "Transfer receipt", text: receiptText });
      else await navigator.clipboard.writeText(receiptText);
      setMessage("Receipt details shared or copied.");
    } catch {
      setMessage("Unable to share receipt.");
    }
  };
  return (
    <div>
      <Link className="text-primary" to="/wallet">
        ← Wallet
      </Link>
      {tx.status === "COMPLETED" && (
        <Illustration name="success-transfer" size="md" className="mt-4" />
      )}
      <h1 className="mt-5 text-h2 font-semibold">Transfer receipt</h1>
      <p className="mt-4 text-h1 font-semibold">
        <Money amount={tx.amount} />
      </p>
      <p className="mt-3">
        <StatusBadge status={tx.status} />
      </p>
      <dl className="mt-5 space-y-3">
        <div>
          <dt className="text-muted-foreground">Recipient</dt>
          <dd>
            {tx.counterparty?.maskedName} · {tx.counterparty?.maskedPhone}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Sender</dt>
          <dd>{sender}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Note</dt>
          <dd>{tx.note || "No note"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Fee</dt>
          <dd>
            <Money amount="0" />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Reference</dt>
          <dd>{tx.reference}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Time</dt>
          <dd>{new Date(tx.createdAt).toLocaleString()}</dd>
        </div>
      </dl>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button
          onClick={() => {
            void navigator.clipboard
              .writeText(receiptText)
              .then(() => setMessage("Receipt copied."))
              .catch(() => setMessage("Could not copy receipt."));
          }}
        >
          Copy receipt
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            try {
              downloadReceipt(receiptText);
            } catch {
              setMessage("Could not download receipt.");
            }
          }}
        >
          Download image
        </Button>
        <Button
          className="border border-border bg-background text-foreground"
          onClick={() => void share()}
        >
          Share
        </Button>
      </div>
      {message && (
        <p role="status" className="mt-3">
          {message}
        </p>
      )}
    </div>
  );
}
export function MyQr() {
  const [message, setMessage] = useState("");
  const [amount, setAmount] = useState(""),
    [note, setNote] = useState("");
  const q = useQuery({
    queryKey: ["wallet", "qr"],
    queryFn: () =>
      request<{ payload: string; maskedName: string }>("/wallets/me/qr"),
  });
  const payload = q.data
    ? `${q.data.payload}${amount ? `|amount=${amount}` : ""}${note.trim() ? `|note=${encodeURIComponent(note.trim().replace(/\p{Cs}/gu, ""))}` : ""}`
    : "";
  return (
    <WithAside
      aside={
        <InfoCard title="How to use your QR">
          <InfoLine icon={ScanLine}>
            Anyone with a Jadeway wallet can scan this to pay you.
          </InfoLine>
          <InfoLine icon={QrCodeIcon}>
            Set an amount to make a code for that amount only.
          </InfoLine>
          {q.data?.maskedName && (
            <InfoLine icon={Info}>
              Others see your name as{" "}
              <strong className="text-foreground">{q.data.maskedName}</strong>.
            </InfoLine>
          )}
        </InfoCard>
      }
    >
      <h1 className="text-h2 font-semibold">My QR</h1>
      {q.isLoading ? (
        <p>Loading…</p>
      ) : q.isError ? (
        <Failure error={q.error} retry={() => void q.refetch()} />
      ) : (
        <>
          <p className="mt-4">{q.data?.maskedName}</p>
          <div className="mt-5 max-w-md space-y-4">
            <AmountInput
              value={amount}
              optional
              onChange={(value) => {
                setMessage("");
                setAmount(value);
              }}
            />
            <Field label="Note (optional)">
              <Input
                value={note}
                onChange={(event) => {
                  setMessage("");
                  setNote(event.target.value);
                }}
                maxLength={120}
              />
            </Field>
          </div>
          {parsePayment(payload) ? (
            <>
              <QrCode payload={payload} label="My wallet payment QR code" />
              {amount && (
                <p className="mt-3">
                  Amount: <Money amount={amount} />
                </p>
              )}
              <p className="mt-3 break-all text-sm">QR payload: {payload}</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(paymentLink(payload));
                      setMessage("Payment link copied.");
                    } catch {
                      setMessage("Could not copy payment link.");
                    }
                  }}
                >
                  Copy payment link
                </Button>
                <Button
                  variant="secondary"
                  onClick={async () => {
                    try {
                      const { default: qr } = await import("qrcode");
                      downloadImage(
                        await qr.toDataURL(payload, { width: 768 }),
                        "wallet-qr.png",
                      );
                    } catch {
                      setMessage("Could not download QR.");
                    }
                  }}
                >
                  Download QR
                </Button>
              </div>
              <p role="status">{message}</p>
            </>
          ) : (
            <p role="alert">
              Use a positive whole VND amount and a plain text note.
            </p>
          )}
        </>
      )}
    </WithAside>
  );
}
export function Send() {
  const { search, hash } = useLocation();
  return (
    <SendForm
      key={search + hash}
      initial={
        search ? window.location.origin + "/wallet/send" + search + hash : ""
      }
    />
  );
}
function SendForm({ initial }: { initial: string }) {
  const preset = parsePayment(initial);
  const [target, setTarget] = useState(preset?.recipient ?? "");
  const [step, setStep] = useState(1),
    [search, setSearch] = useState(initial),
    [amount, setAmount] = useState(preset?.amount ?? ""),
    [note, setNote] = useState(preset?.note ?? ""),
    [error, setError] = useState(
      initial && !preset ? "Invalid payment link." : "",
    ),
    [pending, setPending] = useState<Transfer | null>(null),
    [otp, setOtp] = useState<{
      otpId: string;
      resendAvailableAt: string;
      expiresAt: string;
    } | null>(null),
    [code, setCode] = useState(""),
    key = useRef(crypto.randomUUID()),
    confirmKey = useRef(crypto.randomUUID()),
    navigate = useNavigate(),
    client = useQueryClient();
  const wallet = useQuery({ queryKey: ["wallet"], queryFn: getWallet }),
    contacts = useQuery({
      queryKey: ["wallet", "contacts"],
      queryFn: () => request<Recipient[]>("/wallets/me/contacts"),
    });
  const lookup = useQuery({
    queryKey: ["wallet", "recipient", target],
    enabled: !!target,
    retry: false,
    queryFn: () =>
      request<Recipient>(
        "/wallets/recipients/lookup?q=" + encodeURIComponent(target),
      ),
  });
  const recipient = target ? lookup.data : null;
  const fixedAmount = parsePayment(search)?.amount;
  function find() {
    const payment = parsePayment(search);
    if (!payment && !/^0\d{9}$/.test(search)) {
      setError("Enter a phone number, wallet QR or payment link.");
      return;
    }
    setError("");
    key.current = crypto.randomUUID();
    setTarget(payment?.recipient ?? search);
    setAmount(payment?.amount ?? "");
    setNote(payment?.note ?? "");
  }
  function validTransfer() {
    if (
      !recipient ||
      !wallet.data ||
      !validAmount(amount) ||
      (fixedAmount && amount !== fixedAmount)
    ) {
      setError("Enter a positive whole VND amount.");
      return false;
    }
    const w = wallet.data;
    if (
      [w.availableBalance, w.limits.perTransaction, monthlyLeft(w)].some(
        (limit) => new Big(amount).gt(limit),
      )
    ) {
      setError("Amount exceeds your balance or transfer limit.");
      return false;
    }
    setError("");
    return true;
  }
  async function send() {
    if (!validTransfer()) return;
    setError("");
    try {
      const t = await request<Transfer>("/wallets/me/transfers", {
        method: "POST",
        headers: { "Idempotency-Key": key.current },
        body: JSON.stringify({
          recipientUserId: recipient?.userId,
          amount,
          note,
        }),
      });
      if (t.status === "OTP_REQUIRED") {
        setPending(t);
        if (t.otpId && t.resendAvailableAt && t.expiresAt)
          setOtp({
            otpId: t.otpId,
            resendAvailableAt: t.resendAvailableAt,
            expiresAt: t.expiresAt,
          });
        return;
      }
      await client.invalidateQueries({ queryKey: ["wallet"] });
      navigate(`/wallet/receipt/${t.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transfer failed.");
    }
  }
  async function confirm() {
    try {
      const t = await request<Transfer>(`/transfers/${pending?.id}/confirm`, {
        method: "POST",
        headers: { "Idempotency-Key": confirmKey.current },
        body: JSON.stringify({ otpId: otp?.otpId ?? pending?.otpId, code }),
      });
      await client.invalidateQueries({ queryKey: ["wallet"] });
      navigate(`/wallet/receipt/${t.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verification failed.");
    }
  }
  return (
    <WithAside
      aside={
        <InfoCard title="Before you send">
          <InfoLine icon={ShieldCheck}>
            Check the name before you send. Transfers cannot be undone.
          </InfoLine>
          {wallet.data && (
            <InfoLine icon={Gauge}>
              You can send up to{" "}
              <Money amount={wallet.data.limits.perTransaction} /> at once,{" "}
              <Money amount={monthlyLeft(wallet.data)} /> left this month.
            </InfoLine>
          )}
          {wallet.data?.otpThreshold &&
            new Big(wallet.data.otpThreshold).lt(
              wallet.data.limits.perTransaction,
            ) && (
              <InfoLine icon={KeyRound}>
                Amounts over <Money amount={wallet.data.otpThreshold} /> need a
                code.
              </InfoLine>
            )}
        </InfoCard>
      }
    >
      <h1 className="text-h2 font-semibold">Send money</h1>
      {wallet.isError && (
        <Failure error={wallet.error} retry={() => void wallet.refetch()} />
      )}
      <ol
        aria-label="Transfer progress"
        className="my-5 grid grid-cols-3 gap-2"
      >
        {["Recipient", "Amount", "Review"].map((label, index) => (
          <li
            key={label}
            aria-current={step === index + 1 ? "step" : undefined}
            className={`border-t-2 pt-2 text-sm ${step === index + 1 ? "border-primary font-semibold text-foreground" : step > index + 1 ? "border-status-completed text-status-completed" : "border-border text-muted-foreground"}`}
          >
            {index + 1}. {label}
          </li>
        ))}
      </ol>
      {step === 1 ? (
        <>
          <Field
            label="Recipient phone"
            hint="Or paste wallet QR text or a payment link."
          >
            <Input
              value={search}
              onChange={(e) => {
                setTarget("");
                setError("");
                setSearch(e.target.value);
              }}
            />
          </Field>
          <Button className="mt-3" onClick={find}>
            Find recipient
          </Button>
          {lookup.isLoading && <p role="status">Finding recipient...</p>}
          {lookup.isError && (
            <Failure error={lookup.error} retry={() => void lookup.refetch()} />
          )}
          <section className="mt-6">
            <h2 className="font-semibold">Recent contacts</h2>
            {contacts.isLoading ? (
              <p role="status" className="mt-2 text-sm">
                Loading recent contacts…
              </p>
            ) : contacts.isError ? (
              <Failure
                error={contacts.error}
                retry={() => void contacts.refetch()}
              />
            ) : contacts.data?.length ? (
              <ul className="mt-3 flex flex-wrap gap-2">
                {contacts.data.map((c) => (
                  <li key={c.userId}>
                    <Button
                      variant="secondary"
                      className="h-auto min-h-12 gap-3 rounded-full py-1.5 pl-1.5 pr-4 text-left font-normal"
                      onClick={() => {
                        key.current = crypto.randomUUID();
                        client.setQueryData(
                          ["wallet", "recipient", c.userId],
                          c,
                        );
                        setTarget(c.userId);
                        setAmount("");
                        setNote("");
                        setSearch("");
                        setError("");
                        setStep(2);
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
                      >
                        {c.maskedName.trim().charAt(0).toUpperCase()}
                      </span>
                      <span className="flex flex-col leading-tight">
                        <span className="font-medium">{c.maskedName}</span>
                        <span className="text-xs text-muted-foreground">
                          {c.maskedPhone}
                        </span>
                      </span>
                    </Button>
                    <Link
                      className="block py-3 text-center text-sm text-primary"
                      to={
                        "/wallet/statement?contact=" +
                        encodeURIComponent(c.userId)
                      }
                    >
                      History with {c.maskedName}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                <Users size={18} aria-hidden="true" />
                Your recent recipients will appear here after a transfer.
              </p>
            )}
          </section>
          {recipient && (
            <div className="mt-5">
              <p>
                {recipient.maskedName} · {recipient.maskedPhone}
              </p>
              <Button className="mt-3" onClick={() => setStep(2)}>
                Continue
              </Button>
            </div>
          )}
        </>
      ) : step === 2 ? (
        <>
          <p className="mb-4 rounded-sm bg-muted p-3 text-sm">
            Sending to <strong>{recipient?.maskedName}</strong> ·{" "}
            {recipient?.maskedPhone}
          </p>
          <AmountInput
            value={amount}
            disabled={!!fixedAmount}
            onChange={(v) => {
              setAmount(v);
              key.current = crypto.randomUUID();
            }}
          />
          {fixedAmount ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Amount set by the recipient.
            </p>
          ) : (
            <div
              className="mt-3 flex flex-wrap gap-2"
              aria-label="Amount presets"
            >
              {["50000", "100000", "200000", "500000"].map((value) => (
                <Button
                  key={value}
                  variant="secondary"
                  onClick={() => {
                    setAmount(value);
                    key.current = crypto.randomUUID();
                  }}
                >
                  <Money amount={value} />
                </Button>
              ))}
            </div>
          )}
          <p className="mt-2 text-sm">
            Available:{" "}
            {wallet.data && <Money amount={wallet.data.availableBalance} />} ·
            Monthly limit left:{" "}
            {wallet.data && (
              <Money
                amount={new Big(wallet.data.limits.monthlyOutflow)
                  .minus(wallet.data.limits.monthlyOutflowUsed)
                  .toFixed()}
              />
            )}
          </p>
          <Field label="Note" className="mt-4">
            <Input
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                key.current = crypto.randomUUID();
              }}
            />
          </Field>
          <Button
            className="mt-4"
            disabled={!wallet.data || !recipient}
            onClick={() => {
              if (validTransfer()) setStep(3);
            }}
          >
            Review transfer
          </Button>
        </>
      ) : (
        <>
          <section className="space-y-3 border-y border-border py-4">
            <h2 className="font-semibold">Review transfer</h2>
            <p>
              To: <strong>{recipient?.maskedName}</strong> ·{" "}
              {recipient?.maskedPhone}
            </p>
            <p>
              Amount: <Money amount={amount || "0"} />
            </p>
            <p>Note: {note.trim() || "No note"}</p>
            <p>
              Fee: <Money amount="0" />
            </p>
            {wallet.data && amount && (
              <p>
                Balance after:{" "}
                <Money
                  amount={new Big(wallet.data.availableBalance)
                    .minus(amount)
                    .toFixed()}
                />
              </p>
            )}
          </section>
          {pending ? (
            <>
              {otp && (
                <OtpChallenge
                  challenge={otp}
                  code={code}
                  onCodeChange={setCode}
                  onExpired={() => {
                    setPending(null);
                    setOtp(null);
                    setCode("");
                    setStep(2);
                    setError("Verification expired. Review and send again.");
                  }}
                  onChange={(next) => {
                    setOtp(next);
                    setPending((current) =>
                      current ? { ...current, otpId: next.otpId } : current,
                    );
                    setCode("");
                  }}
                />
              )}
              <Button className="mt-4" onClick={() => void confirm()}>
                Confirm code
              </Button>
            </>
          ) : (
            <Button disabled={!recipient} onClick={() => void send()}>
              Send money
            </Button>
          )}
        </>
      )}
      {step > 1 && !pending && (
        <Button
          variant="ghost"
          className="mt-4"
          onClick={() => setStep(step - 1)}
        >
          Back
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-4 text-destructive">
          {error}
        </p>
      )}
    </WithAside>
  );
}
