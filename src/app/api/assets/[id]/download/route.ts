import { NextResponse } from "next/server";
import { getAsset } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";
import { getDownloadUrl } from "@/lib/spicyapi";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const principal = await requirePrincipal();
  const asset = getAsset(id);
  if (!asset || asset.principalId !== principal.id) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  if (!asset.url) {
    return NextResponse.json({ error: "no_file" }, { status: 404 });
  }

  // Provider-mode assets get a freshly minted, short-lived signed link per the
  // PRD's "private object storage, short-lived download links" requirement,
  // instead of handing out the permanent provider CDN URL. Falls back to that
  // URL if the signing call fails (its field shape is unverified — see the
  // header comment in spicyapi.ts).
  if (process.env.SPICYAPI_API_KEY) {
    try {
      const { url } = await getDownloadUrl(asset.url);
      return NextResponse.redirect(url);
    } catch (err) {
      console.error("[spicyapi] download-url signing failed, falling back to stored url", id, err);
    }
  }
  return NextResponse.redirect(asset.url);
}
