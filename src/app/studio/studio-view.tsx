"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CREDIT_PACKS, smallestSufficientPack } from "@/lib/pricing";
import { DURATION_OPTIONS, RATIO_OPTIONS, RESOLUTION_OPTIONS, SETTING_OPTIONS, STYLE_OPTIONS } from "@/lib/options";
import type { Asset, Duration, Mode, Principal, PublicTemplate, Ratio, Resolution } from "@/lib/types";

type QuoteState = {
  quoteId: string;
  cost: number;
  usesTrial: boolean;
  expiresAt: number;
  balance: number;
} | null;

const DRAFT_STORAGE_KEY = "pxx_studio_draft";

interface StudioDraft {
  templateId: string | null;
  prompt: string;
  style: string;
  setting: string;
  ratio: Ratio;
  mode: Mode;
  resolution: Resolution;
  duration: Duration;
  sourceAssetId: string;
}

export function StudioView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const templateId = searchParams.get("template");
  const presetSource = searchParams.get("source");
  const presetMode = searchParams.get("mode") as Mode | null;

  const [template, setTemplate] = useState<PublicTemplate | null | undefined>(undefined);
  const [principal, setPrincipal] = useState<Principal | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState(STYLE_OPTIONS[0]);
  const [setting, setSetting] = useState(SETTING_OPTIONS[0]);
  const [ratio, setRatio] = useState<Ratio>("1:1");
  const [mode, setMode] = useState<Mode>("image");
  const [resolution, setResolution] = useState<Resolution>("480p");
  const [duration, setDuration] = useState<Duration>(5);
  const [sourceAssetId, setSourceAssetId] = useState<string>("new");
  const [confirmNewSource, setConfirmNewSource] = useState(false);

  const [quote, setQuote] = useState<QuoteState>(null);
  const [quoting, setQuoting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insufficient, setInsufficient] = useState<number | null>(null);
  const [showSignInPrompt, setShowSignInPrompt] = useState(false);

  // Restore a draft saved just before sending a guest to sign in (see
  // promptSignIn below). Runs synchronously on mount, before the async
  // template-load effect, so it wins over the template's default prompt.
  useEffect(() => {
    const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    try {
      const draft = JSON.parse(raw) as StudioDraft;
      setPrompt(draft.prompt);
      setStyle(draft.style);
      setSetting(draft.setting);
      setRatio(draft.ratio);
      setMode(draft.mode);
      setResolution(draft.resolution);
      setDuration(draft.duration);
      setSourceAssetId(draft.sourceAssetId);
    } catch {
      // ignore a corrupted draft
    }
  }, []);

  // Load template (if any) and defaults.
  useEffect(() => {
    if (!templateId) {
      setTemplate(null);
      return;
    }
    fetch(`/api/templates/${templateId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const t: PublicTemplate | null = data?.template ?? null;
        setTemplate(t);
        if (t) {
          // Locked templates own the prompt server-side; the textarea is
          // hidden for them, so this value is never actually submitted.
          setPrompt((p) => p || t.description);
          setStyle(t.styles[0]);
          setSetting(t.settings[0]);
          setRatio(t.defaultRatio);
          setMode(t.defaultMode);
          setResolution(t.defaultResolution);
          setDuration(t.defaultDuration);
        }
      });
  }, [templateId]);

  useEffect(() => {
    fetch("/api/account")
      .then((r) => r.json())
      .then((d) => setPrincipal(d.principal));
    fetch("/api/assets?kind=image")
      .then((r) => r.json())
      .then((d) => setAssets(d.items));
  }, []);

  useEffect(() => {
    if (presetMode === "video") setMode("video");
    if (presetSource) setSourceAssetId(presetSource);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetMode, presetSource]);

  const availableStyles = template ? template.styles : STYLE_OPTIONS;
  const availableSettings = template ? template.settings : SETTING_OPTIONS;
  const availableRatios = template ? template.allowedRatios : RATIO_OPTIONS;
  const availableResolutions = template ? template.allowedResolutions : RESOLUTION_OPTIONS;
  const availableDurations = template ? template.allowedDurations : DURATION_OPTIONS;
  const availableModes = template ? template.modes : (["image", "video"] as Mode[]);
  const promptLocked = template?.promptLocked ?? false;

  const needsNewSourceImage = mode === "video" && sourceAssetId === "new";
  const guestBlocked = principal?.kind === "guest";
  const templateDisabled = template?.disabled ?? false;

  const invalidCombo =
    templateDisabled ||
    !availableRatios.includes(ratio) ||
    !availableModes.includes(mode) ||
    !availableResolutions.includes(resolution) ||
    !availableDurations.includes(duration) ||
    (!promptLocked && prompt.trim().length === 0);

  const quoteStale = quote !== null && quote.expiresAt < Date.now();

  const fetchQuote = useCallback(async () => {
    if (invalidCombo || guestBlocked) {
      setQuote(null);
      return;
    }
    setQuoting(true);
    setError(null);
    try {
      const res = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: template?.id,
          mode,
          resolution,
          duration,
          ratio,
          prompt,
          sourceAssetId: mode === "video" && sourceAssetId !== "new" ? sourceAssetId : undefined,
        }),
      });
      if (!res.ok) {
        setQuote(null);
        const data = await res.json().catch(() => null);
        if (data?.error === "prompt_blocked" && typeof data.message === "string") {
          setError(data.message);
        }
        return;
      }
      const data = await res.json();
      setQuote(data);
    } finally {
      setQuoting(false);
    }
  }, [invalidCombo, guestBlocked, template, mode, resolution, duration, ratio, prompt, sourceAssetId]);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      fetchQuote();
    }, 350);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template, mode, resolution, duration, ratio, prompt, sourceAssetId]);

  useEffect(() => {
    setConfirmNewSource(false);
  }, [mode, sourceAssetId]);

  const canSubmit =
    !!quote &&
    !quoteStale &&
    !invalidCombo &&
    !guestBlocked &&
    (!needsNewSourceImage || confirmNewSource) &&
    !submitting;

  // Guests can still click Generate — it interrupts with a sign-in ask
  // (promptSignIn) instead of submitting, so the button stays enabled.
  const generateDisabled = submitting || (!guestBlocked && !canSubmit);

  function promptSignIn() {
    const draft: StudioDraft = {
      templateId: template?.id ?? null,
      prompt,
      style,
      setting,
      ratio,
      mode,
      resolution,
      duration,
      sourceAssetId,
    };
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    const returnTo = `${window.location.pathname}${window.location.search}`;
    router.push(`/account?return=${encodeURIComponent(returnTo)}`);
  }

  function handleGenerateClick() {
    if (guestBlocked) {
      setShowSignInPrompt(true);
      return;
    }
    handleSubmit();
  }

  async function handleSubmit() {
    if (!quote) return;
    setSubmitting(true);
    setError(null);
    setInsufficient(null);
    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": quote.quoteId },
        body: JSON.stringify({ quoteId: quote.quoteId }),
      });
      const data = await res.json();
      if (res.status === 202) {
        router.push(`/activity?job=${data.job.id}`);
        return;
      }
      if (data.error === "insufficient_funds") {
        setInsufficient(data.deficit);
      } else if (data.error === "rate_limited") {
        setError("You already have an active job. Wait for it to finish, or check Activity.");
      } else if (data.error === "screening_unavailable") {
        setError("Safety screening is temporarily unavailable. Please try again shortly — you weren't charged.");
      } else if (data.error === "quote_expired" || data.error === "quote_used") {
        setError("That price expired. Refreshing the quote…");
        fetchQuote();
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function buyPack(packId: string) {
    const returnTo = `${window.location.pathname}${window.location.search}`;
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ packId }),
    });
    const data = await res.json();
    router.push(`${data.checkoutUrl}&returnTo=${encodeURIComponent(returnTo)}`);
  }

  const pack = insufficient !== null ? smallestSufficientPack(insufficient) : null;

  const controls = useMemo(
    () => (
      <div className="space-y-4">
        {promptLocked ? (
          <div className="rounded-lg bg-neutral-900 border border-neutral-700 p-3 space-y-1">
            <p className="text-xs font-medium text-neutral-400">Scene</p>
            <p className="text-sm text-neutral-200">{template?.title}</p>
            <p className="text-xs text-neutral-500">
              This template uses a fixed recipe — the generation prompt isn&apos;t editable.
            </p>
          </div>
        ) : (
          <div>
            <label className="text-xs font-medium text-neutral-400">Fictional character prompt</label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder="Describe a fictional adult character and scene…"
              className="mt-1 w-full rounded-lg bg-neutral-900 border border-neutral-700 p-3 text-sm focus:border-pink-400 outline-none"
            />
          </div>
        )}

        {!promptLocked && (
          <>
            <Field label="Style">
              <Select value={style} onChange={setStyle} options={availableStyles} />
            </Field>
            <Field label="Setting">
              <Select value={setting} onChange={setSetting} options={availableSettings} />
            </Field>
          </>
        )}

        <Field label="Ratio">
          <div className="flex gap-2">
            {RATIO_OPTIONS.map((r) => {
              const allowed = availableRatios.includes(r);
              return (
                <button
                  key={r}
                  disabled={!allowed}
                  onClick={() => setRatio(r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                    ratio === r
                      ? "bg-pink-500 border-pink-500 text-neutral-950"
                      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  {r}
                </button>
              );
            })}
          </div>
        </Field>

        <Field label="Mode">
          <div className="flex gap-2">
            {(["image", "video"] as Mode[]).map((m) => {
              const allowed = availableModes.includes(m);
              return (
                <button
                  key={m}
                  disabled={!allowed}
                  onClick={() => setMode(m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border capitalize transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                    mode === m
                      ? "bg-pink-500 border-pink-500 text-neutral-950"
                      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </Field>

        {mode === "video" && (
          <>
            <Field label="Resolution">
              <div className="flex gap-2">
                {RESOLUTION_OPTIONS.map((r) => {
                  const allowed = availableResolutions.includes(r);
                  return (
                    <button
                      key={r}
                      disabled={!allowed}
                      onClick={() => setResolution(r)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                        resolution === r
                          ? "bg-pink-500 border-pink-500 text-neutral-950"
                          : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                      }`}
                    >
                      {r} {r === "768p" && <span className="opacity-70">(upgrade)</span>}
                    </button>
                  );
                })}
              </div>
            </Field>
            <Field label="Duration">
              <div className="flex gap-2">
                {DURATION_OPTIONS.map((d) => {
                  const allowed = availableDurations.includes(d);
                  return (
                    <button
                      key={d}
                      disabled={!allowed}
                      onClick={() => setDuration(d)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                        duration === d
                          ? "bg-pink-500 border-pink-500 text-neutral-950"
                          : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                      }`}
                    >
                      {d}s {d === 10 && <span className="opacity-70">(upgrade)</span>}
                    </button>
                  );
                })}
              </div>
            </Field>
            <Field label="Source image">
              <Select
                value={sourceAssetId}
                onChange={setSourceAssetId}
                options={["new", ...assets.map((a) => a.id)]}
                labels={{
                  new: "Create a new source image (+10 credits)",
                  ...Object.fromEntries(assets.map((a) => [a.id, a.title])),
                }}
              />
            </Field>
            {needsNewSourceImage && (
              <label className="flex items-start gap-2 text-xs text-neutral-300 bg-neutral-900 border border-neutral-700 rounded-lg p-3">
                <input
                  type="checkbox"
                  checked={confirmNewSource}
                  onChange={(e) => setConfirmNewSource(e.target.checked)}
                  className="mt-0.5"
                />
                I understand this creates a new source image for an extra 10 credits,
                billed and confirmed separately from the clip.
              </label>
            )}
          </>
        )}

        {guestBlocked && (
          <p className="text-xs text-amber-400">
            Sign in to generate. Your draft will be kept.{" "}
            <button type="button" onClick={promptSignIn} className="underline">
              Sign in
            </button>
          </p>
        )}
      </div>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      prompt,
      style,
      setting,
      ratio,
      mode,
      resolution,
      duration,
      sourceAssetId,
      availableStyles,
      availableSettings,
      availableRatios,
      availableResolutions,
      availableDurations,
      availableModes,
      promptLocked,
      template,
      assets,
      needsNewSourceImage,
      confirmNewSource,
      guestBlocked,
    ],
  );

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 grid md:grid-cols-[1fr_320px] gap-6">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">{template ? `Studio · ${template.title}` : "Studio"}</h1>
          <button
            onClick={() => setSheetOpen(true)}
            className="md:hidden px-3 py-1.5 rounded-lg border border-neutral-700 text-xs"
          >
            Edit controls
          </button>
        </div>

        <div
          style={template?.coverUrl ? { backgroundImage: `url(${template.coverUrl})` } : undefined}
          className={`aspect-video rounded-2xl border border-neutral-800 bg-cover bg-center flex items-center justify-center text-sm text-white/80 ${
            template?.coverUrl ? "" : `bg-gradient-to-br ${template?.swatch ?? "from-neutral-800 to-neutral-900"}`
          }`}
        >
          <span className="bg-neutral-950/60 px-3 py-1.5 rounded-full">
            Preview updates once your result is ready — check Activity.
          </span>
        </div>

        {templateDisabled && (
          <p className="text-sm text-amber-400">
            This template is currently disabled and cannot start a new job.
          </p>
        )}

        {error && <p className="text-sm text-red-400">{error}</p>}

        {insufficient !== null && pack && (
          <div className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-4 space-y-2 text-sm">
            <p>
              You&apos;re {insufficient} credits short. The smallest pack that covers it is{" "}
              <strong>
                {pack.credits} credits for ₹{pack.amountInr}
              </strong>
              .
            </p>
            <button
              onClick={() => buyPack(pack.id)}
              className="px-4 py-2 rounded-lg bg-amber-400 text-neutral-950 font-semibold text-sm"
            >
              Buy {pack.credits} credits
            </button>
          </div>
        )}

        <div className="hidden md:block">{controls}</div>
      </div>

      <aside className="space-y-4">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 space-y-3 sticky top-20">
          <p className="text-xs text-neutral-400">Quote</p>
          {quoting ? (
            <p className="text-sm text-neutral-400">Pricing…</p>
          ) : quote ? (
            <>
              <p className="text-2xl font-semibold">
                {quote.usesTrial ? "Free trial" : `${quote.cost} credits`}
              </p>
              <p className="text-xs text-neutral-500">Balance after: {quote.usesTrial ? quote.balance : quote.balance - quote.cost}</p>
              {quoteStale && (
                <p className="text-xs text-amber-400">
                  This price expired.{" "}
                  <button onClick={fetchQuote} className="underline">
                    Refresh to confirm
                  </button>
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-neutral-500">Fill in the prompt to see a price.</p>
          )}
          <button
            onClick={handleGenerateClick}
            disabled={generateDisabled}
            className="w-full rounded-lg bg-pink-500 hover:bg-pink-400 disabled:opacity-40 disabled:cursor-not-allowed text-neutral-950 font-semibold py-2.5"
          >
            {submitting ? "Submitting…" : "Generate"}
          </button>
        </div>
        <div className="hidden md:block text-xs text-neutral-500 space-y-1">
          <p>Recent jobs live in Activity.</p>
          <p>Packs: {CREDIT_PACKS.map((p) => `₹${p.amountInr}`).join(" · ")}</p>
        </div>
      </aside>

      {sheetOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/60" onClick={() => setSheetOpen(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-neutral-950 border-t border-neutral-800 rounded-t-2xl max-h-[85vh] overflow-y-auto p-4 space-y-4"
          >
            <div className="flex justify-between items-center">
              <p className="font-medium">Controls</p>
              <button onClick={() => setSheetOpen(false)} className="text-neutral-400" aria-label="Close controls">
                ✕
              </button>
            </div>
            {controls}
            <button
              onClick={() => setSheetOpen(false)}
              className="w-full rounded-lg bg-neutral-800 py-2.5 text-sm font-medium"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* mobile sticky generate bar */}
      <div className="md:hidden fixed bottom-16 inset-x-0 z-40 px-4">
        <button
          onClick={handleGenerateClick}
          disabled={generateDisabled}
          className="w-full rounded-lg bg-pink-500 disabled:opacity-40 text-neutral-950 font-semibold py-3 shadow-lg flex items-center justify-center gap-2"
        >
          Generate {quote && !quote.usesTrial ? `· ${quote.cost} credits` : quote?.usesTrial ? "· Free trial" : ""}
        </button>
      </div>

      {showSignInPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
          onClick={() => setShowSignInPrompt(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-neutral-800 bg-neutral-950 p-5 space-y-4"
          >
            <h2 className="text-base font-semibold">Sign in to generate</h2>
            <p className="text-sm text-neutral-400">
              Generating needs an account. Your prompt and settings are saved — you&apos;ll land
              right back here after you sign in.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowSignInPrompt(false)}
                className="flex-1 rounded-lg border border-neutral-700 py-2.5 text-sm font-medium text-neutral-300"
              >
                Not now
              </button>
              <button
                onClick={promptSignIn}
                className="flex-1 rounded-lg bg-pink-500 py-2.5 text-sm font-semibold text-neutral-950"
              >
                Sign in
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs font-medium text-neutral-400">{label}</label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function Select({
  value,
  onChange,
  options,
  labels,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  labels?: Record<string, string>;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg bg-neutral-900 border border-neutral-700 p-2.5 text-sm focus:border-pink-400 outline-none"
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {labels?.[o] ?? o}
        </option>
      ))}
    </select>
  );
}
