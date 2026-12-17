import { NextResponse } from "next/server";
import { getTemplate } from "@/lib/store";
import { startingCostForTemplate } from "@/lib/pricing";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const template = await getTemplate(id);
  if (!template) return NextResponse.json({ error: "not_found" }, { status: 404 });

  // Never send the locked prompt to the client.
  const rest: Partial<typeof template> = { ...template };
  delete rest.prompt;
  return NextResponse.json({
    template: { ...rest, startingCost: startingCostForTemplate(template) },
  });
}
