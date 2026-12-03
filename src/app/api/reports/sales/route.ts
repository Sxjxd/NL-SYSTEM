import { NextResponse } from "next/server";
import { AccessError, requireCapability } from "@/lib/access";
import { salesReportCsv } from "@/lib/sales-report";
import { loadSalesReport } from "@/lib/sales-report-data";
import { csvFilename } from "@/lib/csv";
import { resolvePeriod } from "@/lib/periods";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const period = resolvePeriod({
    preset: url.searchParams.get("period") ?? undefined,
    now: new Date(),
    start: url.searchParams.get("start") ?? undefined,
    end: url.searchParams.get("end") ?? undefined,
  });
  try {
    await requireCapability("profit");
    const report = await loadSalesReport(period);
    return new NextResponse(salesReportCsv(report.current), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${csvFilename("sales-profit")}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof AccessError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not export the report." },
      { status: 500 },
    );
  }
}
