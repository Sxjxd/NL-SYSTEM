"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Boxes, CircleAlert, HandCoins, PackageX, Truck, Wallet } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { percentDelta } from "@/lib/dashboard";
import { formatLkr, formatLkrCompact, formatPct } from "@/lib/format";
import type { SalesBreakdown, SalesReport } from "@/lib/sales-report";
import { cn } from "@/lib/cn";

const METHOD_COLOR: Record<string, string> = {
  CASH: "#18181b",
  BANK: "#0369a1",
  CARD: "#6d28d9",
  COD: "#b45309",
  KOKO: "#047857",
  OTHER: "#71717a",
};

type OpenRow = { invoiceNo: string; customer: string; balance: number };
type StockRow = { sku: string; label: string; onHand: number; incoming: number; reorderPoint: number; value?: number };

export function SalesDashboard({
  showProfit,
  current,
  prior,
  outstanding,
  preOrderDeposits,
  preOrderDue,
  supplierOwed,
  stockValue,
  openRows,
  lowStock,
  deadStock,
  detailsHref,
}: {
  showProfit: boolean;
  current: SalesReport;
  prior: SalesReport;
  outstanding: number;
  preOrderDeposits: number;
  preOrderDue: number;
  supplierOwed: number | null;
  stockValue: number | null;
  openRows: OpenRow[];
  lowStock: StockRow[];
  deadStock: StockRow[];
  detailsHref: string;
}) {
  const series = useMemo(() => {
    if (!showProfit) {
      return current.trend.map((day) => ({
        day: day.day,
        label: day.day.slice(5),
        revenue: day.revenue,
        orders: day.orders,
      }));
    }
    const share = current.expenses / Math.max(1, current.trend.length);
    return current.trend.map((day) => ({
      ...day,
      label: day.day.slice(5),
      net: day.grossProfit - share,
    }));
  }, [current.expenses, current.trend, showProfit]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Kpi label="Revenue" value={current.revenue} prior={prior.revenue} series={series} dataKey="revenue" color="#3f3f46" />
        {showProfit ? (
          <Kpi
            label="Gross profit"
            value={current.grossProfit}
            prior={prior.grossProfit}
            series={series}
            dataKey="grossProfit"
            color="#047857"
            hint={current.margin == null ? "Margin —" : formatPct(current.margin)}
            badge={current.missingCostUnits > 0 ? "Cost missing" : undefined}
            unavailable={current.missingCostUnits > 0}
          />
        ) : null}
        {showProfit ? (
          <Kpi
            label="Net profit"
            value={current.netProfit}
            prior={prior.netProfit}
            series={series}
            dataKey="net"
            color={current.netProfit < 0 ? "#be123c" : "#047857"}
            unavailable={current.missingCostUnits > 0}
          />
        ) : (
          <Kpi label="Collected" value={current.collected} prior={prior.collected} series={series} dataKey="revenue" color="#0369a1" />
        )}
        <Kpi
          label="Orders"
          value={current.orders}
          prior={prior.orders}
          series={series}
          dataKey="orders"
          color="#3f3f46"
          money={false}
          hint={`${formatLkrCompact(current.averageOrderValue)} average`}
        />
      </div>

      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500">
        <span title={formatLkr(current.units)}>{current.units} units</span>
        {showProfit ? <span title={formatLkr(current.expenses)}>Expenses {formatLkrCompact(current.expenses)}</span> : null}
        <span title={formatLkr(current.refunds)}>Refunds {formatLkrCompact(current.refunds)}</span>
        <span title={formatLkr(current.collected)}>Collected {formatLkrCompact(current.collected)}</span>
        {current.voidedCollected > 0 ? (
          <span title={formatLkr(current.voidedCollected)}>Removed payments excluded</span>
        ) : null}
      </p>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Tile href="/sales?status=pending" icon={Wallet} label="Customers owe" value={outstanding} />
        <Tile href="/sales/pre-orders" icon={HandCoins} label="Deposits held" value={preOrderDeposits} hint={`${formatLkrCompact(preOrderDue)} still due`} />
        {showProfit && supplierOwed != null ? (
          <Tile href="/inventory/purchase-orders" icon={Truck} label="Owed to suppliers" value={supplierOwed} />
        ) : null}
        {showProfit && stockValue != null ? (
          <Tile href="/inventory" icon={Boxes} label="Stock at cost" value={stockValue} />
        ) : null}
      </div>

      <div className="grid gap-3 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader className="py-2.5">
            <CardTitle>Daily revenue{showProfit ? " and profit" : ""}</CardTitle>
          </CardHeader>
          <CardContent className="h-52 pb-3">
            {current.revenue === 0 ? (
              <p className="flex h-full items-center justify-center text-sm text-zinc-500">No sales in this period.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#f4f4f5" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#71717a" }} axisLine={false} tickLine={false} minTickGap={24} />
                  <YAxis tickFormatter={axisMoney} tick={{ fontSize: 11, fill: "#71717a" }} axisLine={false} tickLine={false} width={36} />
                  <Tooltip content={<MoneyTooltip showProfit={showProfit} />} />
                  <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#3f3f46" fill="#3f3f46" fillOpacity={0.12} strokeWidth={2} />
                  {showProfit && current.missingCostUnits === 0 ? (
                    <Line type="monotone" dataKey="grossProfit" name="Gross profit" stroke="#047857" strokeWidth={2} dot={false} />
                  ) : null}
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader className="py-2.5">
            <CardTitle>Cash collected</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            {current.collected === 0 ? (
              <p className="py-8 text-center text-sm text-zinc-500">No payments in this period.</p>
            ) : (
              <div className="flex items-center gap-3">
                <div className="h-36 w-36 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={current.collectedByMethod} dataKey="amount" nameKey="label" innerRadius={42} outerRadius={62} paddingAngle={2} stroke="none">
                        {current.collectedByMethod.map((method) => (
                          <Cell key={method.method} fill={METHOD_COLOR[method.method] ?? "#71717a"} />
                        ))}
                      </Pie>
                      <Tooltip content={<MoneyTooltip showProfit={false} />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="min-w-0 flex-1 space-y-1.5">
                  {current.collectedByMethod.map((method) => (
                    <li key={method.method} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: METHOD_COLOR[method.method] ?? "#71717a" }} />
                        <span className="truncate text-zinc-600">{method.method === "KOKO" ? "KOKO" : method.label}</span>
                      </span>
                      <span className="shrink-0 font-medium tabular-nums" title={formatLkr(method.amount)}>
                        {formatLkrCompact(method.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <BestSellers report={current} showProfit={showProfit} />
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader className="py-2.5">
            <CardTitle>Needs attention</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pb-3">
            <Attention href="/inventory" icon={CircleAlert} label="Low after incoming orders" count={lowStock.length} />
            <Attention href={detailsHref} icon={PackageX} label="Dead stock" count={deadStock.length} />
            <Attention href="/sales?status=pending" icon={Wallet} label="Still to collect" count={openRows.length} />
            {showProfit && current.missingCostUnits > 0 ? (
              <Link href={detailsHref} className="block text-xs text-amber-800 hover:underline">
                {current.missingCostUnits} sold {current.missingCostUnits === 1 ? "unit has" : "units have"} no cost
              </Link>
            ) : null}
            <ul className="space-y-1.5">
              {openRows.slice(0, 3).map((row) => (
                <li key={row.invoiceNo} className="flex items-center justify-between gap-2 text-sm">
                  <Link href={`/sales/${encodeURIComponent(row.invoiceNo.replace("#", ""))}`} className="truncate hover:underline">
                    {row.invoiceNo}
                    {row.customer ? <span className="text-zinc-500"> · {row.customer}</span> : null}
                  </Link>
                  <span className="shrink-0 tabular-nums text-amber-800" title={formatLkr(row.balance)}>
                    {formatLkrCompact(row.balance)}
                  </span>
                </li>
              ))}
            </ul>
            {openRows.length > 3 ? (
              <Link href={detailsHref} className="text-xs font-medium text-zinc-600 hover:underline">
                View all {openRows.length}
              </Link>
            ) : null}
            {lowStock.length === 0 && deadStock.length === 0 && openRows.length === 0 && current.missingCostUnits === 0 ? (
              <p className="text-sm text-zinc-500">Nothing needs attention.</p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <SplitBar inStock={current.inStock.revenue} preOrder={current.preOrder.revenue} />
    </div>
  );
}

function BestSellers({ report, showProfit }: { report: SalesReport; showProfit: boolean }) {
  const [dimension, setDimension] = useState<"products" | "brands" | "categories" | "sizes" | "channels">("products");
  const [metric, setMetric] = useState<"revenue" | "grossProfit" | "qty">("revenue");
  const tabs = [
    ["products", "Product"],
    ["brands", "Brand"],
    ["categories", "Sport"],
    ["sizes", "Size"],
    ["channels", "Channel"],
  ] as const;
  const metrics = [
    ["revenue", "Revenue"],
    ...(showProfit ? ([["grossProfit", "Profit"]] as const) : []),
    ["qty", "Units"],
  ] as const;
  const rows = [...report[dimension]].sort((a, b) => metricValue(b, metric) - metricValue(a, metric)).slice(0, 5);
  const peak = Math.max(1, ...rows.map((row) => metricValue(row, metric)));

  return (
    <>
      <CardHeader className="flex-wrap gap-2 py-2.5">
        <CardTitle>Best sellers</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 overflow-x-auto">
            {tabs.map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setDimension(value)}
                className={cn(
                  "rounded-md px-2 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950",
                  dimension === value ? "bg-zinc-950 text-white" : "text-zinc-500 hover:bg-zinc-100",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-md bg-zinc-100 p-0.5">
            {metrics.map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setMetric(value)}
                className={cn(
                  "rounded px-2 py-0.5 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950",
                  metric === value ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-500",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5 pb-3">
        {rows.length === 0 ? (
          <p className="py-6 text-sm text-zinc-500">No sales in this period.</p>
        ) : (
          rows.map((row) => {
            const value = metricValue(row, metric);
            return (
              <div key={row.key} className="flex items-center gap-2">
                {dimension === "products" ? <Thumb label={row.label} imageUrl={row.imageUrl} /> : null}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate font-medium">
                      {row.label}
                      {row.missingCostUnits > 0 ? <span className="ml-1 text-[10px] font-medium text-amber-800">Cost missing</span> : null}
                    </span>
                    <span className="shrink-0 tabular-nums" title={metric === "qty" ? String(value) : formatLkr(value)}>
                      {metric === "qty" ? value : formatLkrCompact(value)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-100">
                    <div className="h-full rounded-full bg-emerald-700" style={{ width: `${Math.max(4, (value / peak) * 100)}%` }} />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </>
  );
}

function metricValue(row: SalesBreakdown, metric: "revenue" | "grossProfit" | "qty") {
  if (metric === "qty") return row.qty;
  return row[metric];
}

function Thumb({ label, imageUrl }: { label: string; imageUrl?: string | null }) {
  if (imageUrl) {
    return <img src={imageUrl} alt="" className="h-7 w-7 shrink-0 rounded-md object-cover" />;
  }
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-[11px] font-semibold text-zinc-600">
      {label.slice(0, 1).toUpperCase()}
    </span>
  );
}

function Kpi({
  label,
  value,
  prior,
  series,
  dataKey,
  color,
  hint,
  badge,
  money = true,
  unavailable = false,
}: {
  label: string;
  value: number;
  prior: number;
  series: { day: string }[];
  dataKey: "revenue" | "grossProfit" | "net" | "orders";
  color: string;
  hint?: string;
  badge?: string;
  money?: boolean;
  unavailable?: boolean;
}) {
  const delta = percentDelta(value, prior);
  const up = delta.direction === "up";
  const down = delta.direction === "down";
  return (
    <Card>
      <CardContent className="p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">{label}</div>
            <div className="mt-0.5 text-xl font-semibold tabular-nums tracking-tight" title={unavailable ? "Cost missing" : money ? formatLkr(value) : String(value)}>
              {unavailable ? "Cost missing" : money ? formatLkrCompact(value) : value}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500">
              {hint ? <span>{hint}</span> : null}
              {badge ? <span className="rounded-full bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800">{badge}</span> : null}
            </div>
          </div>
          {unavailable ? null : (
            <span className={cn("text-[11px] font-medium", up ? "text-emerald-700" : down ? "text-rose-700" : "text-zinc-400")}>
              {up ? "↑ " : down ? "↓ " : ""}
              {delta.pct == null ? (delta.direction === "flat" ? "—" : "New") : formatPct(Math.abs(delta.pct))}
            </span>
          )}
        </div>
        <div className="mt-1 h-8">
          {unavailable ? null : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                <Area type="monotone" dataKey={dataKey} stroke={color} fill={color} fillOpacity={0.14} strokeWidth={1.5} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Tile({
  href,
  icon: Icon,
  label,
  value,
  hint,
}: {
  href: string;
  icon: typeof Wallet;
  label: string;
  value: number;
  hint?: string;
}) {
  return (
    <Link href={href} className="flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 shadow-[var(--shadow-card)] hover:border-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[11px] font-medium uppercase tracking-wide text-zinc-500">{label}</span>
        <span className="block text-sm font-semibold tabular-nums" title={formatLkr(value)}>
          {formatLkrCompact(value)}
        </span>
        {hint ? <span className="block truncate text-[11px] text-zinc-500">{hint}</span> : null}
      </span>
    </Link>
  );
}

function Attention({ href, icon: Icon, label, count }: { href: string; icon: typeof Wallet; label: string; count: number }) {
  return (
    <Link href={href} className="flex items-center justify-between gap-2 text-sm hover:underline">
      <span className="flex items-center gap-2 text-zinc-700">
        <Icon className="h-4 w-4 text-zinc-400" aria-hidden />
        {label}
      </span>
      <span className={cn("font-semibold tabular-nums", count > 0 ? "text-zinc-950" : "text-zinc-400")}>{count}</span>
    </Link>
  );
}

function SplitBar({ inStock, preOrder }: { inStock: number; preOrder: number }) {
  const total = inStock + preOrder;
  const inPct = total > 0 ? (inStock / total) * 100 : 50;
  return (
    <Card>
      <CardContent className="px-4 py-3">
        <div className="mb-2 flex items-center justify-between text-xs text-zinc-600">
          <span title={formatLkr(inStock)}>In stock {formatLkrCompact(inStock)}</span>
          <span title={formatLkr(preOrder)}>Pre-order {formatLkrCompact(preOrder)}</span>
        </div>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
          <div className="bg-zinc-800" style={{ width: `${inPct}%` }} />
          <div className="bg-emerald-600" style={{ width: `${100 - inPct}%` }} />
        </div>
      </CardContent>
    </Card>
  );
}

function axisMoney(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${Math.round(value / 100_000) / 10}m`;
  if (abs >= 1000) return `${Math.round(value / 1000)}k`;
  return String(value);
}

function MoneyTooltip({
  active,
  payload,
  label,
  showProfit,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; payload?: { label?: string } }[];
  label?: string;
  showProfit?: boolean;
}) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((item) => showProfit || item.name !== "Gross profit");
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs shadow-md">
      {label ? <div className="mb-1 font-medium text-zinc-500">{label}</div> : null}
      {rows.map((item) => (
        <div key={item.name} className="flex justify-between gap-4">
          <span className="text-zinc-600">{item.name}</span>
          <span className="font-medium tabular-nums">{formatLkr(Number(item.value ?? 0))}</span>
        </div>
      ))}
    </div>
  );
}
