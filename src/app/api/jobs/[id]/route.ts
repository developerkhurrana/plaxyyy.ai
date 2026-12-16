import { NextResponse } from "next/server";
import { getJob, toPublicJob } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const principal = await requirePrincipal();
  const job = await getJob(id);
  if (!job || job.principalId !== principal.id) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json({ job: toPublicJob(job) });
}
