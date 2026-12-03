import { NextRequest, NextResponse } from "next/server";
import { currentActor } from "@/lib/actor";
import { runGlobalSearch } from "@/lib/global-search";
import { inventoryMode, roleAllows } from "@/lib/permissions";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q") ?? "";

  try {
    const actor = await currentActor();
    if (!actor.active) {
      return NextResponse.json({ error: "This account is deactivated." }, { status: 403 });
    }
    const results = await runGlobalSearch(query, inventoryMode(actor.role));
    if (!roleAllows(actor.role, "customers")) {
      return NextResponse.json({ customers: [], invoices: [], skus: results.skus });
    }
    return NextResponse.json(results);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Search failed." },
      { status: 500 },
    );
  }
}
