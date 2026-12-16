import { NextResponse } from "next/server";
import { createJob, listJobs, toPublicJob } from "@/lib/store";
import { requirePrincipal } from "@/lib/session";

export async function GET() {
  const principal = await requirePrincipal();
  const jobs = await listJobs(principal.id);
  return NextResponse.json({ items: jobs.map(toPublicJob) });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.quoteId) return NextResponse.json({ error: "invalid_body" }, { status: 422 });

  const principal = await requirePrincipal();
  if (principal.kind === "guest") {
    return NextResponse.json({ error: "signin_required" }, { status: 403 });
  }
  const idempotencyKey = req.headers.get("Idempotency-Key") ?? undefined;
  const result = await createJob(principal.id, body.quoteId, idempotencyKey);

  if ("error" in result) {
    switch (result.error.code) {
      case "quote_not_found":
        return NextResponse.json({ error: "quote_not_found" }, { status: 404 });
      case "quote_expired":
      case "quote_used":
        return NextResponse.json({ error: result.error.code }, { status: 409 });
      case "insufficient_funds":
        return NextResponse.json(
          { error: "insufficient_funds", deficit: result.error.deficit },
          { status: 409 },
        );
      case "rate_limited":
        return NextResponse.json({ error: "rate_limited" }, { status: 429 });
      case "screening_unavailable":
        return NextResponse.json({ error: "screening_unavailable" }, { status: 503 });
    }
  }

  return NextResponse.json({ job: toPublicJob(result.job) }, { status: 202 });
}
