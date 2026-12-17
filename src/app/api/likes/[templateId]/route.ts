import { NextResponse } from "next/server";
import { toggleLike } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ templateId: string }> },
) {
  const { templateId } = await params;
  const principal = await requirePrincipal();
  const liked = await toggleLike(principal.id, templateId);
  return NextResponse.json({ liked });
}
