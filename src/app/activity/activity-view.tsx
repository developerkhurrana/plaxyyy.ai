"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Job, JobStatus } from "@/lib/types";

const STATUS_LABEL: Record<JobStatus, string> = {
  queued: "Queued — waiting for a worker",
  processing: "Processing your request",
  checking: "Checking your result",
  ready: "Ready",
  rejected: "Not approved",
  failed: "Couldn't deliver",
};

const STATUS_COLOR: Record<JobStatus, string> = {
  queued: "bg-neutral-700 text-neutral-200",
  processing: "bg-blue-900 text-blue-200",
  checking: "bg-indigo-900 text-indigo-200",
  ready: "bg-emerald-900 text-emerald-200",
  rejected: "bg-amber-900 text-amber-200",
  failed: "bg-red-900 text-red-200",
};

export function ActivityView() {
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("job");
  const [jobs, setJobs] = useState<Job[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      const res = await fetch("/api/jobs");
      if (cancelled) return;
      const data = await res.json();
      setJobs(data.items);
    }
    poll();
    const id = setInterval(poll, 2500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  if (jobs === null) {
    return <div className="px-4 py-10 text-neutral-400">Loading…</div>;
  }

  if (jobs.length === 0) {
    return (
      <div className="px-4 py-16 text-center space-y-3">
        <p className="text-neutral-400">No jobs yet.</p>
        <Link href="/studio" className="underline text-sm text-pink-400">
          Go to Studio
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-3">
      <h1 className="text-xl font-semibold">Activity</h1>
      {jobs.map((job) => (
        <div
          key={job.id}
          className={`rounded-xl border p-4 space-y-2 ${
            job.id === highlightId ? "border-pink-500" : "border-neutral-800"
          } bg-neutral-900`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium capitalize">
              {job.mode} · {job.resolution}
              {job.mode === "video" ? ` · ${job.duration}s` : ""} · {job.ratio}
            </span>
            <span className={`text-xs px-2 py-1 rounded-full ${STATUS_COLOR[job.status]}`}>
              {STATUS_LABEL[job.status]}
            </span>
          </div>
          <p className="text-xs text-neutral-500">{job.prompt}</p>

          {job.status === "ready" && (
            <Link href="/collection" className="inline-block text-sm text-pink-400 underline">
              View in Collection
            </Link>
          )}

          {(job.status === "rejected" || job.status === "failed") && (
            <div className="space-y-2">
              <p className="text-sm text-neutral-300">{job.failureReason}</p>
              <Link
                href={job.templateId ? `/studio?template=${job.templateId}` : "/studio"}
                className="inline-block text-sm text-pink-400 underline"
              >
                Try again
              </Link>
            </div>
          )}

          {["queued", "processing", "checking"].includes(job.status) && (
            <p className="text-xs text-neutral-500">
              This page updates automatically — you can keep browsing while it finishes.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
