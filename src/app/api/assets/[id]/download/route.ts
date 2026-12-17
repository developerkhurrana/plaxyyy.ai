import { NextResponse } from "next/server";
import { assetDownloadUrl, getOwnedAsset } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";

// Redirects to a short-lived signed link on the private media bucket (or, in
// local dev without storage, the provider's own URL).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const principal = await requirePrincipal();
  const asset = await getOwnedAsset(id, principal.id);
  if (!asset) return NextResponse.json({ error: "not_found" }, { status: 404 });

  try {
    const url = await assetDownloadUrl(asset);
    if (!url) return NextResponse.json({ error: "no_file" }, { status: 404 });
    return NextResponse.redirect(url);
  } catch (err) {
    console.error("[storage] download signing failed", id, (err as Error).message);
    return NextResponse.json({ error: "temporarily_unavailable" }, { status: 503 });
  }
}
