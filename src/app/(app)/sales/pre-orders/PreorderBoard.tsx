"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { MessageCircle, Phone, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { formatLkr } from "@/lib/format";
import { cn } from "@/lib/cn";
import {
  PREORDER_STAGES,
  ageLabel,
  ageTone,
  groupByProduct,
  paymentSummary,
  preorderMatches,
  stageCounts,
  summarizeOpen,
  type PreorderStage,
  type PreorderView,
} from "@/lib/preorders";
import { StageControl } from "./StageControl";

export function PreorderBoard({ orders }: { orders: PreorderView[] }) {
  const [stage, setStage] = useState<PreorderStage>("AWAITING_SHIPMENT");
  const [query, setQuery] = useState("");
  const [grouped, setGrouped] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, PreorderStage>>({});

  const withStage = useMemo(
    () =>
      orders.map((order) => ({
        ...order,
        stage: overrides[order.id] ?? order.stage,
      })),
    [orders, overrides],
  );

  const counts = stageCounts(withStage);
  const summary = summarizeOpen(withStage);
  const visible = withStage.filter(
    (order) => order.stage === stage && preorderMatches(order, query),
  );
  const groups = grouped ? groupByProduct(visible) : [];

  return (
    <div className="space-y-3">
      <section className="grid grid-cols-2 overflow-hidden rounded-2xl border border-zinc-200 bg-white sm:grid-cols-4">
        <Stat label="Waiting" value={String(summary.orders)} hint="Not delivered" />
        <Stat label="Units" value={String(summary.units)} hint="Still to source" />
        <Stat
          label="Balance due"
          value={formatLkr(summary.balance)}
          hint={`of ${formatLkr(summary.revenue)}`}
        />
        <Stat
          label="Oldest"
          value={summary.orders === 0 ? "—" : `${summary.oldest}d`}
          hint={summary.orders === 0 ? "Nothing open" : ageLabel(summary.oldest)}
        />
      </section>

      <div className="sticky top-14 z-10 -mx-4 space-y-2 border-b border-zinc-200/80 bg-[#f7f7f8]/90 px-4 py-2.5 backdrop-blur-xl md:-mx-6 md:px-6">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {PREORDER_STAGES.map((item) => {
            const selected = stage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setStage(item.id)}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium",
                  selected
                    ? "bg-zinc-950 text-white"
                    : "border border-zinc-200 bg-white text-zinc-700",
                )}
              >
                <span className="sm:hidden">{item.label}</span>
                <span className="hidden sm:inline">{item.full}</span>
                <span className={cn("tabular-nums", selected ? "text-zinc-300" : "text-zinc-400")}>
                  {counts[item.id]}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Customer, phone, Instagram, invoice, product"
              className="h-10 pl-9"
              aria-label="Search pre-orders"
            />
          </div>
          <button
            type="button"
            aria-pressed={grouped}
            onClick={() => setGrouped((value) => !value)}
            className={cn(
              "h-10 shrink-0 rounded-lg px-3 text-sm font-medium",
              grouped
                ? "bg-zinc-950 text-white"
                : "border border-zinc-200 bg-white text-zinc-800",
            )}
          >
            By product
          </button>
        </div>
      </div>

      {orders.length === 0 ? (
        <Empty
          title="No pre-orders yet"
          body="Turn on Pre-order when you invoice a customer who is paying ahead of stock."
        />
      ) : visible.length === 0 ? (
        <Empty
          title={query.trim() ? "No matches" : `Nothing ${PREORDER_STAGES.find((item) => item.id === stage)?.full.toLowerCase()}`}
          body={
            query.trim()
              ? "Try a name, phone number, Instagram handle, invoice, or product."
              : "Orders appear here as soon as you move them to this stage."
          }
        />
      ) : grouped ? (
        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.key} className="space-y-2">
              <div className="flex items-center gap-3 px-1">
                <Thumb src={group.imageUrl} alt="" />
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold text-zinc-950">{group.title}</h2>
                  <p className="truncate text-xs text-zinc-500">
                    {group.detail} · {group.rows.length}{" "}
                    {group.rows.length === 1 ? "order" : "orders"} · {group.units} units
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                {group.rows.map(({ order, item }) => (
                  <OrderCard
                    key={`${group.key}-${order.id}-${item.id}`}
                    order={order}
                    focusItem={item}
                    onStageChange={(next) =>
                      setOverrides((current) => ({ ...current, [order.id]: next }))
                    }
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              onStageChange={(next) =>
                setOverrides((current) => ({ ...current, [order.id]: next }))
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

function OrderCard({
  order,
  focusItem,
  onStageChange,
}: {
  order: PreorderView;
  focusItem?: PreorderView["items"][number];
  onStageChange: (next: PreorderStage) => void;
}) {
  const payment = paymentSummary(order);
  const items = focusItem ? [focusItem] : order.items;
  const handle = order.instagram
    ? `@${order.instagram.replace(/^@+/, "")}`
    : null;

  return (
    <article className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-[0_1px_2px_rgba(24,24,27,0.04)] sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold tracking-tight text-zinc-950">
            {order.customerName}
          </h3>
          <p className="truncate text-sm text-zinc-500">
            {[order.phone, handle].filter(Boolean).join(" · ") || "No phone yet"}
          </p>
        </div>
        <Badge tone={ageTone(order.ageDays)}>{ageLabel(order.ageDays)}</Badge>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Link href={order.href} className="font-medium text-zinc-800 hover:underline">
          {order.invoiceNo}
        </Link>
        <Badge tone={payment.tone}>{payment.label}</Badge>
        <span className="text-zinc-500">
          {order.balance > 0 ? `${formatLkr(order.balance)} due` : formatLkr(order.paid)}
        </span>
      </div>

      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.id} className="flex gap-3">
            <Thumb src={item.imageUrl} alt="" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium leading-snug text-zinc-950">{item.title}</div>
              <div className="text-xs text-zinc-600">{item.variantLabel}</div>
              <div className="font-mono text-[11px] text-zinc-400">{item.sku}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-xs text-zinc-500">{item.qty} ordered</div>
              {item.waiting > 0 ? (
                <Badge tone="warning" className="mt-1">
                  {item.waiting} waiting
                </Badge>
              ) : (
                <Badge tone="success" className="mt-1">
                  Ready
                </Badge>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Link
          href={order.href}
          className="inline-flex h-8 items-center rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
        >
          Open invoice
        </Link>
        {order.telHref ? (
          <a
            href={order.telHref}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <Phone className="h-3.5 w-3.5" />
            Call
          </a>
        ) : null}
        {order.whatsappHref ? (
          <a
            href={order.whatsappHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            WhatsApp
          </a>
        ) : null}
      </div>

      <div className="mt-3">
        <StageControl
          invoiceNo={order.invoiceNo}
          status={order.stage}
          onStageChange={onStageChange}
        />
      </div>
    </article>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="border-zinc-100 px-3 py-3 max-sm:border-b max-sm:[&:nth-child(2n)]:border-r-0 max-sm:[&:nth-child(n+3)]:border-b-0 max-sm:[&:nth-child(odd)]:border-r sm:border-r sm:last:border-r-0">
      <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">{label}</div>
      <div className="mt-1 truncate text-lg font-semibold tabular-nums tracking-tight text-zinc-950">
        {value}
      </div>
      <div className="truncate text-[11px] text-zinc-500">{hint}</div>
    </div>
  );
}

function Thumb({ src, alt }: { src: string | null; alt: string }) {
  if (!src) {
    return <div className="h-12 w-12 shrink-0 rounded-xl bg-zinc-100" aria-hidden />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className="h-12 w-12 shrink-0 rounded-xl border border-zinc-200 object-cover" />
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-4 py-10 text-center">
      <div className="text-sm font-medium text-zinc-950">{title}</div>
      <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">{body}</p>
    </div>
  );
}
