"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { addCalendarDays, colomboDay } from "@/lib/periods";

type Preset = { label: string; start: string; end: string };

function buildPresets(now = new Date()): Preset[] {
  const today = colomboDay(now);
  const [year, month] = today.split("-").map(Number);
  const fyStart = month >= 4 ? `${year}-04-01` : `${year - 1}-04-01`;
  return [
    { label: "Today", start: today, end: today },
    { label: "Last 7 days", start: addCalendarDays(today, -6), end: today },
    { label: "Last 30 days", start: addCalendarDays(today, -29), end: today },
    { label: "Last 90 days", start: addCalendarDays(today, -89), end: today },
    { label: "Last 365 days", start: addCalendarDays(today, -364), end: today },
    { label: "This FY", start: fyStart, end: today },
  ];
}

export function DashboardFilters({
  mode,
  month,
  rangeStart,
  rangeEnd,
}: {
  mode: "month" | "range";
  month: string;
  rangeStart: string;
  rangeEnd: string;
}) {
  const router = useRouter();
  const [selectedMode, setSelectedMode] = useState<"month" | "range">(mode);
  const [selectedMonth, setSelectedMonth] = useState(month);
  const [selectedStart, setSelectedStart] = useState(rangeStart);
  const [selectedEnd, setSelectedEnd] = useState(rangeEnd);

  const presets = buildPresets();
  const activePreset =
    mode === "range"
      ? presets.find((p) => p.start === rangeStart && p.end === rangeEnd)
      : null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams({ mode: selectedMode });
    if (selectedMode === "month") {
      params.set("month", selectedMonth);
    } else {
      const start = selectedStart <= selectedEnd ? selectedStart : selectedEnd;
      const end = selectedStart <= selectedEnd ? selectedEnd : selectedStart;
      params.set("start", start);
      params.set("end", end);
    }
    router.push(`/dashboard?${params.toString()}`);
  }

  return (
    <div className="space-y-3 border-b border-zinc-100 px-4 py-3">
      {/* Quick preset pills — always visible */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
          Quick
        </span>
        {presets.map((preset) => {
          const isActive = activePreset?.label === preset.label;
          const href = `/dashboard?${new URLSearchParams({
            mode: "range",
            start: preset.start,
            end: preset.end,
          }).toString()}`;
          return (
            <Link
              key={preset.label}
              prefetch={false}
              href={href}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                isActive
                  ? "bg-zinc-950 text-white"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 hover:text-zinc-900",
              )}
            >
              {preset.label}
            </Link>
          );
        })}
      </div>

      {/* Custom filter row */}
      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
        {/* Mode toggle */}
        <div className="flex overflow-hidden rounded-lg border border-zinc-200 text-xs font-medium">
          <button
            type="button"
            onClick={() => setSelectedMode("month")}
            className={cn(
              "px-3 py-1.5 transition-colors",
              selectedMode === "month"
                ? "bg-zinc-950 text-white"
                : "bg-white text-zinc-500 hover:bg-zinc-50",
            )}
          >
            Month
          </button>
          <button
            type="button"
            onClick={() => setSelectedMode("range")}
            className={cn(
              "px-3 py-1.5 transition-colors",
              selectedMode === "range"
                ? "bg-zinc-950 text-white"
                : "bg-white text-zinc-500 hover:bg-zinc-50",
            )}
          >
            Custom range
          </button>
        </div>

        {/* Month picker */}
        {selectedMode === "month" && (
          <div>
            <Label className="text-[11px]">Month</Label>
            <Input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="h-8 text-sm"
            />
          </div>
        )}

        {/* Date range pickers */}
        {selectedMode === "range" && (
          <>
            <div>
              <Label className="text-[11px]">From</Label>
              <Input
                type="date"
                value={selectedStart}
                onChange={(e) => setSelectedStart(e.target.value)}
                className="h-8 text-sm"
              />
            </div>
            <div>
              <Label className="text-[11px]">To</Label>
              <Input
                type="date"
                value={selectedEnd}
                onChange={(e) => setSelectedEnd(e.target.value)}
                className="h-8 text-sm"
              />
            </div>
          </>
        )}

        <Button type="submit" size="sm" className="h-8">
          View
        </Button>
      </form>
    </div>
  );
}
