import { NextRequest, NextResponse } from "next/server";
import { listAssets } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";
import type { AssetKind } from "@/lib/types";

export async function GET(req: NextRequest) {
  const principal = await requirePrincipal();
  const kind = req.nextUrl.searchParams.get("kind") as AssetKind | null;
  const items = listAssets(principal.id, kind ?? undefined);
  return NextResponse.json({ items });
}
