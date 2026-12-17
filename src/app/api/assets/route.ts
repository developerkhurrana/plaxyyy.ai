import { NextRequest, NextResponse } from "next/server";
import { listAssets, toPublicAsset } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";
import type { AssetKind } from "@/lib/types";

export async function GET(req: NextRequest) {
  const principal = await requirePrincipal();
  const kind = req.nextUrl.searchParams.get("kind") as AssetKind | null;
  const items = await listAssets(principal.id, kind ?? undefined);
  return NextResponse.json({ items: items.map(toPublicAsset) });
}
