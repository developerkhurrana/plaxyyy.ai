import { NextRequest, NextResponse } from "next/server";
import { listTemplates, listLikedTemplates, isLiked } from "@/lib/store";
import { getPrincipalId } from "@/lib/session";

const PAGE_SIZE = 8;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const filter = searchParams.get("filter") ?? "all";
  const view = searchParams.get("view") ?? "discover";
  const cursor = Number(searchParams.get("cursor") ?? "0");
  const principalId = await getPrincipalId();

  const all = view === "liked" && principalId ? listLikedTemplates(principalId) : listTemplates(filter);
  const page = all.slice(cursor, cursor + PAGE_SIZE);
  const nextCursor = cursor + PAGE_SIZE < all.length ? cursor + PAGE_SIZE : null;

  const items = page.map((t) => ({
    ...t,
    liked: principalId ? isLiked(principalId, t.id) : false,
  }));

  return NextResponse.json({ items, nextCursor, total: all.length });
}
