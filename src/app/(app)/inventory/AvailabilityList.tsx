"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { formatLkr } from "@/lib/format";
import { cn } from "@/lib/cn";

export type FloorCard = {
  sku: string;
  brand: string;
  modelName: string;
  sizeLabel: string;
  color: string | null;
  imageUrl: string | null;
  onHand: number;
  reserved: number;
  available: number;
  catalogStatus: "ACTIVE" | "DRAFT";
  targetPrice: number | null;
  active: boolean;
};

export function AvailabilityList({ rows }: { rows: FloorCard[] }) {
  const [query, setQuery] = useState("");
  const [pill, setPill] = useState<"all" | "in" | "out">("all");
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (pill === "in" && row.available <= 0) return false;
      if (pill === "out" && row.available > 0) return false;
      if (!q) return true;
      return [row.sku, row.brand, row.modelName, row.sizeLabel, row.color ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [pill, query, rows]);

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search brand, model, size"
          aria-label="Search stock"
          className="sm:max-w-xs"
        />
        <div className="flex gap-1.5">
          {(
            [
              ["all", "All"],
              ["in", "In stock"],
              ["out", "Out"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={pill === value}
              onClick={() => setPill(value)}
              className={cn(
                "inline-flex h-9 items-center rounded-full px-3 text-sm font-medium",
                pill === value ? "bg-zinc-950 text-white" : "border border-zinc-200 bg-white text-zinc-700",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 px-4 py-10 text-center text-sm text-zinc-500">
          Nothing in stock matches.
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((row) => (
            <article key={row.sku} className="rounded-xl border border-zinc-200 bg-white p-3">
              <div className="flex gap-3">
                {row.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={row.imageUrl} alt="" className="h-10 w-10 rounded-md border border-zinc-200 object-cover" />
                ) : (
                  <div className="h-10 w-10" />
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">
                    {row.brand} {row.modelName}
                  </div>
                  <div className="truncate text-xs text-zinc-500">
                    {row.sizeLabel}
                    {row.color ? ` · ${row.color}` : ""}
                  </div>
                  <div className="mt-1 text-sm font-medium tabular-nums">
                    {row.targetPrice ? formatLkr(row.targetPrice) : "—"}
                  </div>
                </div>
                <Badge tone={row.catalogStatus === "DRAFT" ? "warning" : "success"} className="ml-auto h-fit">
                  {row.catalogStatus === "DRAFT" ? "Draft" : "Active"}
                </Badge>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                <Figure label="On hand" value={row.onHand} />
                <Figure label="Reserved" value={row.reserved} />
                <Figure label="Available" value={row.available} />
              </dl>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function Figure({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-zinc-50 px-2 py-1.5">
      <dt className="text-[10px] uppercase tracking-wide text-zinc-500">{label}</dt>
      <dd className="text-sm font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
