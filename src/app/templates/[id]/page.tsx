import Link from "next/link";
import { notFound } from "next/navigation";
import { getTemplate } from "@/lib/store";
import { startingCostForTemplate } from "@/lib/pricing";

export default async function TemplateDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const template = await getTemplate(id);
  if (!template) notFound();

  const startingCost = startingCostForTemplate(template);

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <div
        style={template.coverUrl ? { backgroundImage: `url(${template.coverUrl})` } : undefined}
        className={`aspect-[4/3] rounded-2xl bg-cover bg-center flex items-end p-4 relative ${
          template.coverUrl ? "" : `bg-gradient-to-br ${template.swatch}`
        }`}
      >
        {template.disabled && (
          <span className="absolute top-3 left-3 text-xs font-medium bg-neutral-950/80 text-neutral-200 px-2.5 py-1 rounded-full border border-neutral-700">
            Currently unavailable
          </span>
        )}
        {template.tags.includes("free-trial") && (
          <span className="absolute top-3 right-3 text-xs font-semibold bg-emerald-500 text-neutral-950 px-2.5 py-1 rounded-full">
            FREE TRIAL
          </span>
        )}
        <span className="text-xs font-medium bg-neutral-950/70 text-white px-2.5 py-1 rounded-full">
          {template.category === "video" ? "Image + video" : "Image"}
        </span>
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">{template.title}</h1>
        <p className="text-neutral-400">{template.description}</p>
        <p className="text-xs text-neutral-500">
          All results are AI-generated fiction, private to your account by default.
        </p>
      </div>

      <section className="grid sm:grid-cols-2 gap-4 text-sm">
        <div className="space-y-1">
          <h2 className="font-medium text-neutral-200">Allowed edits</h2>
          {template.promptLocked ? (
            <p className="text-neutral-400">
              Fixed scene recipe — ratio, resolution and duration can be adjusted within the
              options below; the generation prompt itself is locked.
            </p>
          ) : (
            <>
              <p className="text-neutral-400">Styles: {template.styles.join(", ")}</p>
              <p className="text-neutral-400">Settings: {template.settings.join(", ")}</p>
            </>
          )}
          <p className="text-neutral-400">Ratios: {template.allowedRatios.join(", ")}</p>
          {template.modes.includes("video") && (
            <>
              <p className="text-neutral-400">Resolutions: {template.allowedResolutions.join(", ")}</p>
              <p className="text-neutral-400">
                Durations: {template.allowedDurations.map((d) => `${d}s`).join(", ")}
              </p>
            </>
          )}
        </div>
        <div className="space-y-1">
          <h2 className="font-medium text-neutral-200">Estimated wait</h2>
          <p className="text-neutral-400">Image: ~{template.estWaitImageSec}s</p>
          {template.modes.includes("video") && (
            <p className="text-neutral-400">Video: ~{Math.round(template.estWaitVideoSec / 60)} min</p>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 flex items-center justify-between">
        <div>
          <p className="text-sm text-neutral-400">Starting cost</p>
          <p className="text-lg font-semibold">{startingCost} credits</p>
          {template.tags.includes("free-trial") && (
            <p className="text-xs text-emerald-400">Free for your first eligible image</p>
          )}
        </div>
        {template.disabled ? (
          <span className="text-sm text-neutral-500">Existing results stay in your Collection.</span>
        ) : (
          <Link
            href={`/studio?template=${template.id}`}
            className="rounded-lg bg-pink-500 hover:bg-pink-400 text-neutral-950 font-semibold px-4 py-2.5"
          >
            Use template
          </Link>
        )}
      </section>
    </div>
  );
}
