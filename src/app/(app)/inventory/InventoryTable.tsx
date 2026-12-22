"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Pencil, Trash2, X } from "lucide-react";
import { formatLkr, formatPct } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { ConfirmActionForm } from "@/components/ui/confirm-action";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead } from "@/components/ui/table";
import { removeSku, restoreSku, setCatalogStatus } from "./actions";

type TableRow = {
  sku: string;
  brand: string;
  category: string;
  modelName: string;
  sizeLabel: string;
  color: string | null;
  active: boolean;
  targetPrice: number | null;
  imageUrl: string | null;
  reorderPoint: number;
  productId: string;
  catalogStatus: "ACTIVE" | "DRAFT";
  soldQty?: number;
  currentStock: number;
  onHand: number;
  reserved: number;
  available: number;
  unitCost?: number;
  hasHistory?: boolean;
};
import { RestoreButton } from "@/components/ui/restore-button";
import { cn } from "@/lib/cn";

type StockFilter = "all" | "in-stock" | "low-stock" | "out-of-stock";
type SortKey =
  | "default"
  | "stock-asc"
  | "stock-desc"
  | "margin-desc"
  | "sold-desc"
  | "cost-desc"
  | "cost-asc";

export function InventoryTable({
  rows,
  showArchived,
  mode,
}: {
  rows: TableRow[];
  showArchived: boolean;
  mode: "owner" | "shop" | "catalog";
}) {
  const showCosts = mode === "owner";
  const canEdit = mode !== "shop";
  const [query, setQuery] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [brandFilter, setBrandFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("default");

  const brands = useMemo(
    () => [...new Set(rows.map((r) => r.brand))].sort(),
    [rows],
  );
  const categories = useMemo(
    () => [...new Set(rows.map((r) => r.category))].sort(),
    [rows],
  );

  const hasActiveFilter =
    query.trim() !== "" ||
    stockFilter !== "all" ||
    brandFilter !== "" ||
    categoryFilter !== "" ||
    sortKey !== "default";

  const filteredRows = useMemo(() => {
    let result = rows;

    // text search
    const q = query.trim().toLowerCase();
    if (q) {
      result = result.filter((row) =>
        [row.sku, row.brand, row.category, row.modelName, row.sizeLabel, row.color ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(q),
      );
    }

    // stock level filter
    if (stockFilter === "in-stock") {
      result = result.filter((r) => r.active && r.currentStock > 0);
    } else if (stockFilter === "low-stock") {
      result = result.filter(
        (r) => r.active && r.currentStock <= r.reorderPoint,
      );
    } else if (stockFilter === "out-of-stock") {
      result = result.filter((r) => r.active && r.currentStock <= 0);
    }

    // brand filter
    if (brandFilter) {
      result = result.filter((r) => r.brand === brandFilter);
    }

    // category filter
    if (categoryFilter) {
      result = result.filter((r) => r.category === categoryFilter);
    }

    // sort
    result = [...result].sort((a, b) => {
      switch (sortKey) {
        case "stock-asc":
          return a.currentStock - b.currentStock;
        case "stock-desc":
          return b.currentStock - a.currentStock;
        case "margin-desc": {
          const mA =
            a.targetPrice && (a.unitCost ?? 0) > 0
              ? (a.targetPrice - (a.unitCost ?? 0)) / a.targetPrice
              : -1;
          const mB =
            b.targetPrice && (b.unitCost ?? 0) > 0
              ? (b.targetPrice - (b.unitCost ?? 0)) / b.targetPrice
              : -1;
          return mB - mA;
        }
        case "sold-desc":
          return (b.soldQty ?? 0) - (a.soldQty ?? 0);
        case "cost-desc":
          return (b.unitCost ?? 0) - (a.unitCost ?? 0);
        case "cost-asc":
          return (a.unitCost ?? 0) - (b.unitCost ?? 0);
        default:
          return a.brand.localeCompare(b.brand) || a.sku.localeCompare(b.sku);
      }
    });

    return result;
  }, [query, stockFilter, brandFilter, categoryFilter, sortKey, rows]);

  function clearFilters() {
    setQuery("");
    setStockFilter("all");
    setBrandFilter("");
    setCategoryFilter("");
    setSortKey("default");
  }

  return (
    <>
      {/* Filter bar */}
      <div className="border-b border-zinc-100 px-4 py-3 space-y-2">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search SKU, brand, model…"
            className="h-8 w-full min-w-0 text-sm sm:col-span-2 xl:col-span-4"
          />

          <Select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as StockFilter)}
            className="h-8 w-full min-w-0 text-sm"
          >
            <option value="all">All stock levels</option>
            <option value="in-stock">In stock (&gt;0)</option>
            <option value="low-stock">At / below reorder</option>
            <option value="out-of-stock">Out of stock</option>
          </Select>

          <Select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="h-8 w-full min-w-0 text-sm"
          >
            <option value="">All brands</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>

          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-8 w-full min-w-0 text-sm"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          <Select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="h-8 w-full min-w-0 text-sm"
          >
            <option value="default">Sort: Brand / SKU</option>
            <option value="stock-desc">Sort: Stock high → low</option>
            <option value="stock-asc">Sort: Stock low → high</option>
            {showCosts ? <option value="margin-desc">Sort: Margin high → low</option> : null}
            <option value="sold-desc">Sort: Sold high → low</option>
            {showCosts ? <option value="cost-desc">Sort: Cost high → low</option> : null}
            {showCosts ? <option value="cost-asc">Sort: Cost low → high</option> : null}
          </Select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={clearFilters}
              className="flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        <div className="text-[11px] text-zinc-400">
          {filteredRows.length === rows.length
            ? `${rows.length} SKU${rows.length === 1 ? "" : "s"}`
            : `${filteredRows.length} of ${rows.length} SKUs`}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-auto">
        <Table>
          <THead>
            <tr>
              <TH className="sticky left-0 z-20 bg-zinc-50">SKU</TH>
              <TH>Product</TH>
              <TH>Variant</TH>
              {!showCosts ? null : <TH align="right">Cost</TH>}
              <TH align="right">Sell price</TH>
              {!showCosts ? null : <TH align="right">Margin</TH>}
              <TH align="right">Sold</TH>
              <TH align="right">On hand</TH>
              <TH align="right">Reserved</TH>
              <TH align="right">Available</TH>
              {canEdit ? <TH align="right">Actions</TH> : null}
            </tr>
          </THead>
          <TBody>
            {filteredRows.length === 0 ? (
              <tr>
                <TD className="py-8 text-zinc-500" colSpan={11}>
                  {rows.length === 0 ? (
                    showArchived ? (
                      "No SKUs found."
                    ) : (
                      "No active SKUs yet. Use Receive purchase to add stock, or Add SKU to set one up."
                    )
                  ) : (
                    <span>
                      No SKUs match your filters.{" "}
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="underline hover:text-zinc-700"
                      >
                        Clear filters
                      </button>
                    </span>
                  )}
                </TD>
              </tr>
            ) : (
              filteredRows.map((row) => {
                const margin =
                  row.targetPrice && (row.unitCost ?? 0) > 0
                    ? (row.targetPrice - (row.unitCost ?? 0)) / row.targetPrice
                    : 0;
                const outOfStock = row.active && row.currentStock <= 0;
                const oversold = row.active && row.currentStock < 0;
                const lowStock =
                  row.active &&
                  row.currentStock > 0 &&
                  row.currentStock <= row.reorderPoint;
                return (
                  <tr
                    key={row.sku}
                    className={cn(
                      "hover:bg-zinc-50",
                      outOfStock && "opacity-60",
                    )}
                  >
                    <TD className="sticky left-0 z-10 whitespace-nowrap bg-white font-mono text-[12px] text-zinc-700">
                      {row.sku}
                    </TD>
                    <TD className="max-w-[300px]">
                      <div className="flex items-center gap-2">
                        {row.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={row.imageUrl}
                            alt=""
                            className="h-8 w-8 shrink-0 rounded-md border border-zinc-200 object-cover"
                          />
                        ) : null}
                        <div className="min-w-0">
                          <div
                            title={row.modelName}
                            className="line-clamp-2 font-medium leading-snug text-zinc-950"
                          >
                            {row.modelName}{" "}
                            {canEdit ? (
                              <form action={setCatalogStatus} className="inline">
                                <input type="hidden" name="productId" value={row.productId} />
                                <input
                                  type="hidden"
                                  name="status"
                                  value={row.catalogStatus === "DRAFT" ? "ACTIVE" : "DRAFT"}
                                />
                                <button
                                  type="submit"
                                  aria-label={
                                    row.catalogStatus === "DRAFT"
                                      ? `Mark ${row.modelName} active`
                                      : `Mark ${row.modelName} draft`
                                  }
                                >
                                  <Badge tone={row.catalogStatus === "DRAFT" ? "warning" : "success"}>
                                    {row.catalogStatus === "DRAFT" ? "Draft" : "Active"}
                                  </Badge>
                                </button>
                              </form>
                            ) : (
                              <Badge tone={row.catalogStatus === "DRAFT" ? "warning" : "success"}>
                                {row.catalogStatus === "DRAFT" ? "Draft" : "Active"}
                              </Badge>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-zinc-500">
                            {row.brand} • {row.category}
                          </div>
                        </div>
                      </div>
                    </TD>
                    <TD className="whitespace-nowrap text-zinc-700">
                      {row.sizeLabel}
                      {row.color ? (
                        <span className="text-zinc-400"> • {row.color}</span>
                      ) : null}
                    </TD>
                    {!showCosts ? null : (
                      <TD align="right" className="whitespace-nowrap">
                        {formatLkr(row.unitCost ?? 0)}
                      </TD>
                    )}
                    <TD align="right" className="whitespace-nowrap">
                      {row.targetPrice ? formatLkr(row.targetPrice) : "—"}
                    </TD>
                    {!showCosts ? null : (
                      <TD
                        align="right"
                        className={cn(
                          "whitespace-nowrap",
                          margin >= 0.4
                            ? "text-emerald-700"
                            : margin >= 0.25
                              ? "text-zinc-600"
                              : "text-rose-600",
                        )}
                      >
                        {row.targetPrice ? formatPct(margin) : "—"}
                      </TD>
                    )}
                    <TD align="right" className="text-zinc-600">
                      {row.soldQty ?? 0}
                    </TD>
                    <TD align="right" className="tabular-nums">
                      {row.onHand}
                    </TD>
                    <TD align="right" className="tabular-nums text-zinc-600">
                      {row.reserved > 0 ? row.reserved : "—"}
                    </TD>
                    <TD align="right">
                      {!row.active ? (
                        <Badge tone="neutral">Archived</Badge>
                      ) : row.available <= 0 ? (
                        <Badge tone="danger">0</Badge>
                      ) : (
                        <Badge tone={lowStock ? "warning" : "success"}>
                          {row.available}
                          {lowStock ? " low" : ""}
                        </Badge>
                      )}
                    </TD>
                    <TD align="right">
                      {!canEdit ? null : row.active ? (
                        <div className="flex justify-end gap-1">
                          <Link
                            prefetch={false}
                            href={`/inventory/${encodeURIComponent(row.sku)}/edit`}
                            title="Edit"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Link>
                          <ConfirmActionForm
                            action={removeSku}
                            fields={{ sku: row.sku }}
                            title={`Remove ${row.sku}?`}
                            description={
                              row.hasHistory
                                ? "This SKU has stock or sales history and will be archived, not deleted."
                                : "This SKU will be archived if it has history."
                            }
                            confirmLabel={row.hasHistory ? "Archive SKU" : "Remove SKU"}
                            successMessage={row.hasHistory ? "SKU archived" : "SKU removed"}
                            trigger={
                              <button
                                type="button"
                                title="Remove"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            }
                          />
                        </div>
                      ) : (
                        <RestoreButton
                          action={restoreSku}
                          fields={{ sku: row.sku }}
                          successMessage="SKU restored"
                        />
                      )}
                    </TD>
                  </tr>
                );
              })
            )}
          </TBody>
        </Table>
      </div>
    </>
  );
}
