import { NextResponse } from "next/server";
import { deleteAsset, getAsset } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const principal = await requirePrincipal();
  const asset = await getAsset(id);
  if (asset && asset.principalId !== principal.id) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  await deleteAsset(id, principal.id);
  return NextResponse.json({ ok: true });
}
