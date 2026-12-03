"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/cn";

const presets = [
  ["today", "Today"],
  ["week", "Week"],
  ["month", "Month"],
  ["last-month", "Last"],
] as const;

function shortDay(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function ReportHeader({
  preset,
  startDay,
  endDay,
  csvHref,
  showCsv = true,
  title = "Sales & profit",
  view,
  overviewHref,
  detailsHref,
}: {
  preset: string;
  startDay: string;
  endDay: string;
  csvHref: string;
  showCsv?: boolean;
  title?: string;
  view: "overview" | "details";
  overviewHref: string;
  detailsHref: string;
}) {
  const details = view === "details";
  const switchHref = details ? overviewHref : detailsHref;

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-zinc-950">{title}</h1>
        <p className="text-xs text-zinc-500">
          {shortDay(startDay)} – {shortDay(endDay)} · compared with the previous period
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5" role="tablist" aria-label="Period">
          {presets.map(([value, label]) => (
            <Link
              key={value}
              href={details ? `/reports?period=${value}&view=details` : `/reports?period=${value}`}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950",
                preset === value ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-500 hover:text-zinc-800",
              )}
            >
              {label}
            </Link>
          ))}
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                "h-8 rounded-lg border px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950",
                preset === "custom"
                  ? "border-zinc-950 bg-zinc-950 text-white"
                  : "border-zinc-200 bg-white text-zinc-700",
              )}
            >
              {shortDay(startDay)} – {shortDay(endDay)}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-3" align="end">
            <form action="/reports" className="space-y-2">
              <input type="hidden" name="period" value="custom" />
              {details ? <input type="hidden" name="view" value="details" /> : null}
              <label className="block text-xs font-medium text-zinc-600">
                From
                <input name="start" type="date" required defaultValue={startDay} className="mt-1 h-9 w-full rounded-lg border border-zinc-200 px-2 text-sm" />
              </label>
              <label className="block text-xs font-medium text-zinc-600">
                To
                <input name="end" type="date" required defaultValue={endDay} className="mt-1 h-9 w-full rounded-lg border border-zinc-200 px-2 text-sm" />
              </label>
              <Button type="submit" size="sm" className="w-full">
                Apply range
              </Button>
            </form>
          </PopoverContent>
        </Popover>
        <Button asChild variant="outline" size="sm">
          <Link prefetch={false} href={switchHref}>
            {details ? "Overview" : "Details"}
          </Link>
        </Button>
        {showCsv ? (
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href={csvHref}>
              CSV
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
