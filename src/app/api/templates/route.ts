import { NextRequest, NextResponse } from "next/server";
import { listTemplates, listLikedTemplates } from "@/lib/store";
import { getPrincipalId } from "@/lib/session";
import { startingCostForTemplate } from "@/lib/pricing";

const PAGE_SIZE = 8;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const filter = searchParams.get("filter") ?? "all";
  const view = searchParams.get("view") ?? "discover";
  const cursor = Number(searchParams.get("cursor") ?? "0");
  const principalId = await getPrincipalId();

  const all = view === "liked" && principalId ? await listLikedTemplates(principalId) : await listTemplates(filter);
  const page = all.slice(cursor, cursor + PAGE_SIZE);
  const likedIds = new Set(
    principalId ? (await listLikedTemplates(principalId)).map((t) => t.id) : [],
  );
  const nextCursor = cursor + PAGE_SIZE < all.length ? cursor + PAGE_SIZE : null;

  // Never send the locked prompt to the client — Studio shows the scene
  // title only, per the templates PRD.
  const items = page.map((t) => {
    const rest: Partial<typeof t> = { ...t };
    delete rest.prompt;
    return {
      ...rest,
      startingCost: startingCostForTemplate(t),
      liked: likedIds.has(t.id),
    };
  });

  return NextResponse.json({ items, nextCursor, total: all.length });
}
