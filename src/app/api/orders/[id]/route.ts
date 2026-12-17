import { NextResponse } from "next/server";
import { getOrder } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const principal = await requirePrincipal();
  const order = await getOrder(id);
  if (!order || order.principalId !== principal.id) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json({ order });
}
