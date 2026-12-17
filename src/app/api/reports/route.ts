import { NextResponse } from "next/server";
import { reportAsset } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (typeof body?.assetId !== "string" || typeof body?.reason !== "string") {
    return NextResponse.json({ error: "invalid_body" }, { status: 422 });
  }
  const principal = await requirePrincipal();
  const report = await reportAsset(principal.id, body.assetId, body.reason);
  return NextResponse.json({ report }, { status: 202 });
}
