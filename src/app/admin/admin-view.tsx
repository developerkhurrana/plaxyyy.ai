"use client";

import { useEffect, useState } from "react";
import type { AdminRole, Job, Report, Template, TemplateTag } from "@/lib/types";

const ALL_TAGS: TemplateTag[] = ["trending", "new", "picture", "video", "free-trial"];

interface Session {
  email: string;
  role: AdminRole;
}

export function AdminView() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);

  async function checkAuth() {
    const res = await fetch("/api/admin/session");
    setSession(res.ok ? await res.json() : null);
  }

  useEffect(() => {
    checkAuth();
  }, []);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (res.ok) {
      setSession(await res.json());
    } else {
      setLoginError("Incorrect email or password.");
    }
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setSession(null);
  }

  if (session === undefined) return <div className="px-4 py-10 text-neutral-400">Loading…</div>;

  if (!session) {
    return (
      <div className="max-w-sm mx-auto px-4 py-16 space-y-4">
        <h1 className="text-xl font-semibold">Admin sign-in</h1>
        <p className="text-xs text-neutral-500">
          Role-restricted: &quot;admin&quot; accounts can publish/pause templates and make
          credit adjustments; &quot;support&quot; accounts are read-only (job lookup, reports).
        </p>
        <form onSubmit={login} className="space-y-3">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            autoComplete="username"
            className="w-full rounded-lg bg-neutral-900 border border-neutral-700 p-2.5 text-sm"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete="current-password"
            className="w-full rounded-lg bg-neutral-900 border border-neutral-700 p-2.5 text-sm"
          />
          {loginError && <p className="text-xs text-red-400">{loginError}</p>}
          <button className="w-full rounded-lg bg-pink-500 text-neutral-950 font-semibold py-2.5">
            Sign in
          </button>
        </form>
      </div>
    );
  }

  return <AdminPanel session={session} onSignOut={logout} />;
}

function AdminPanel({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const canWrite = session.role === "admin";
  const [templates, setTemplates] = useState<Template[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [adjustPrincipal, setAdjustPrincipal] = useState("");
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustStatus, setAdjustStatus] = useState<string | null>(null);

  const [newId, setNewId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newCategory, setNewCategory] = useState<"image" | "video">("image");
  const [newPrompt, setNewPrompt] = useState("");
  const [newCoverUrl, setNewCoverUrl] = useState("");
  const [newPreviewUrl, setNewPreviewUrl] = useState("");
  const [newTags, setNewTags] = useState<TemplateTag[]>([]);
  const [newCostOverride, setNewCostOverride] = useState("");
  const [createStatus, setCreateStatus] = useState<string | null>(null);

  async function loadAll() {
    const [t, j, r] = await Promise.all([
      fetch("/api/admin/templates").then((res) => res.json()),
      fetch("/api/admin/jobs").then((res) => res.json()),
      fetch("/api/admin/reports").then((res) => res.json()),
    ]);
    setTemplates(t.items);
    setJobs(j.items);
    setReports(r.items);
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function toggleTemplate(id: string, disabled: boolean) {
    await fetch("/api/admin/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, disabled: !disabled }),
    });
    loadAll();
  }

  function toggleNewTag(tag: TemplateTag) {
    setNewTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  }

  async function createTemplate(e: React.FormEvent) {
    e.preventDefault();
    setCreateStatus(null);
    const res = await fetch("/api/admin/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: newId.trim(),
        title: newTitle.trim(),
        description: newDescription.trim(),
        category: newCategory,
        prompt: newPrompt.trim(),
        coverUrl: newCoverUrl.trim(),
        previewUrl: newPreviewUrl.trim() || undefined,
        tags: newTags,
        baseCostOverride: newCostOverride.trim() ? Number(newCostOverride) : null,
      }),
    });
    if (res.ok) {
      setCreateStatus("Template created (unpublished) — enable it below once it looks right.");
      setNewId("");
      setNewTitle("");
      setNewDescription("");
      setNewPrompt("");
      setNewCoverUrl("");
      setNewPreviewUrl("");
      setNewTags([]);
      setNewCostOverride("");
      loadAll();
    } else {
      const data = await res.json().catch(() => null);
      setCreateStatus(`Failed — ${data?.error ?? "check inputs"}.`);
    }
  }

  async function submitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    setAdjustStatus(null);
    const res = await fetch("/api/admin/credits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        principalId: adjustPrincipal,
        amount: Number(adjustAmount),
        reason: adjustReason,
      }),
    });
    setAdjustStatus(res.ok ? "Adjustment recorded." : "Failed — check inputs.");
    if (res.ok) {
      setAdjustPrincipal("");
      setAdjustAmount("");
      setAdjustReason("");
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Admin</h1>
        <div className="flex items-center gap-3 text-xs text-neutral-400">
          <span>
            {session.email} · <span className="uppercase tracking-wide">{session.role}</span>
          </span>
          <button onClick={onSignOut} className="underline hover:text-neutral-200">
            Sign out
          </button>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="font-medium text-neutral-200">Templates — pricing version {`v1-2026-12-13`}</h2>
        <div className="space-y-2">
          {templates.map((t) => (
            <div key={t.id} className="flex items-center justify-between rounded-lg border border-neutral-800 p-3 text-sm">
              <span>
                {t.title} <span className="text-neutral-500">({t.category})</span>
              </span>
              {canWrite ? (
                <button
                  onClick={() => toggleTemplate(t.id, Boolean(t.disabled))}
                  className={`text-xs px-3 py-1 rounded-full border ${
                    t.disabled ? "border-emerald-700 text-emerald-400" : "border-amber-700 text-amber-400"
                  }`}
                >
                  {t.disabled ? "Enable" : "Pause"}
                </button>
              ) : (
                <span className="text-xs text-neutral-600">
                  {t.disabled ? "Paused" : "Live"} · read-only
                </span>
              )}
            </div>
          ))}
        </div>
      </section>

      {canWrite && (
        <section className="space-y-3">
          <h2 className="font-medium text-neutral-200">Create template</h2>
          <p className="text-xs text-neutral-500">
            New templates are created unpublished. Enable one above once its cover and prompt
            look right.
          </p>
          <form onSubmit={createTemplate} className="space-y-2">
            <div className="grid sm:grid-cols-2 gap-2">
              <input
                value={newId}
                onChange={(e) => setNewId(e.target.value)}
                placeholder="Slug (e.g. missionary-pov-8s)"
                required
                pattern="[a-z0-9-]+"
                title="Lowercase letters, digits, hyphens only"
                className="rounded-lg bg-neutral-900 border border-neutral-700 p-2 text-sm"
              />
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Title"
                required
                className="rounded-lg bg-neutral-900 border border-neutral-700 p-2 text-sm"
              />
            </div>
            <input
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Short description"
              className="w-full rounded-lg bg-neutral-900 border border-neutral-700 p-2 text-sm"
            />
            <textarea
              value={newPrompt}
              onChange={(e) => setNewPrompt(e.target.value)}
              placeholder="Locked generation prompt (20-4000 characters)"
              rows={3}
              required
              minLength={20}
              maxLength={4000}
              className="w-full rounded-lg bg-neutral-900 border border-neutral-700 p-2 text-sm"
            />
            <div className="grid sm:grid-cols-2 gap-2">
              <input
                value={newCoverUrl}
                onChange={(e) => setNewCoverUrl(e.target.value)}
                placeholder="Cover image URL (https://…)"
                required
                type="url"
                className="rounded-lg bg-neutral-900 border border-neutral-700 p-2 text-sm"
              />
              <input
                value={newPreviewUrl}
                onChange={(e) => setNewPreviewUrl(e.target.value)}
                placeholder="Preview clip URL (optional)"
                type="url"
                className="rounded-lg bg-neutral-900 border border-neutral-700 p-2 text-sm"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as "image" | "video")}
                className="rounded-lg bg-neutral-900 border border-neutral-700 p-2 text-sm"
              >
                <option value="image">Image</option>
                <option value="video">Video (also allows image)</option>
              </select>
              <input
                value={newCostOverride}
                onChange={(e) => setNewCostOverride(e.target.value)}
                placeholder="Cost override in credits (optional)"
                type="number"
                className="rounded-lg bg-neutral-900 border border-neutral-700 p-2 text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {ALL_TAGS.map((tag) => (
                <button
                  type="button"
                  key={tag}
                  onClick={() => toggleNewTag(tag)}
                  className={`text-xs px-3 py-1 rounded-full border capitalize ${
                    newTags.includes(tag)
                      ? "bg-pink-500 border-pink-500 text-neutral-950"
                      : "border-neutral-700 text-neutral-300"
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
            <button className="w-full rounded-lg bg-pink-500 text-neutral-950 font-semibold py-2 text-sm">
              Create template
            </button>
          </form>
          {createStatus && <p className="text-xs text-neutral-400">{createStatus}</p>}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-medium text-neutral-200">Job lookup</h2>
        <div className="space-y-1 max-h-72 overflow-y-auto text-xs">
          {jobs.map((j) => (
            <div key={j.id} className="flex justify-between border-b border-neutral-900 py-1.5">
              <span className="text-neutral-400">
                {j.id} · {j.principalId.slice(0, 10)} · {j.mode}
              </span>
              <span>{j.status}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-medium text-neutral-200">Abuse reports</h2>
        {reports.length === 0 ? (
          <p className="text-xs text-neutral-500">No reports.</p>
        ) : (
          <div className="space-y-1 text-xs">
            {reports.map((r) => (
              <div key={r.id} className="flex justify-between border-b border-neutral-900 py-1.5">
                <span className="text-neutral-400">
                  {r.id} · asset {r.assetId} · {r.reason}
                </span>
                <span>{r.status}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-medium text-neutral-200">Audited credit adjustment</h2>
        {!canWrite && (
          <p className="text-xs text-neutral-500">
            Support accounts are read-only — sign in with an admin account to adjust credits.
          </p>
        )}
        <form
          onSubmit={submitAdjustment}
          className={`grid sm:grid-cols-3 gap-2 ${!canWrite ? "opacity-40 pointer-events-none" : ""}`}
        >
          <input
            value={adjustPrincipal}
            onChange={(e) => setAdjustPrincipal(e.target.value)}
            placeholder="Principal ID"
            required
            className="rounded-lg bg-neutral-900 border border-neutral-700 p-2 text-sm sm:col-span-1"
          />
          <input
            value={adjustAmount}
            onChange={(e) => setAdjustAmount(e.target.value)}
            placeholder="Amount (+/-)"
            type="number"
            required
            className="rounded-lg bg-neutral-900 border border-neutral-700 p-2 text-sm"
          />
          <input
            value={adjustReason}
            onChange={(e) => setAdjustReason(e.target.value)}
            placeholder="Reason"
            required
            className="rounded-lg bg-neutral-900 border border-neutral-700 p-2 text-sm"
          />
          <button className="sm:col-span-3 rounded-lg bg-pink-500 text-neutral-950 font-semibold py-2 text-sm">
            Apply adjustment
          </button>
        </form>
        {adjustStatus && <p className="text-xs text-neutral-400">{adjustStatus}</p>}
      </section>
    </div>
  );
}
