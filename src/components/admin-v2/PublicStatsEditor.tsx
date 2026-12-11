import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Eye, RotateCcw, Save } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useLatestAnalytics, useInsertAnalyticsSnapshot } from "@/hooks/useAnalyticsAppendOnly";
import {
  analyticsSummaryUpdateSchema,
  defaultPublicStatsCopy,
  type AnalyticsSummary,
  type AnalyticsSummaryUpdate,
} from "@/schemas/analyticsSummary";

type EditorValues = {
  events_hosted: string;
  events_hosted_label: string;
  events_hosted_note: string;
  guests_served: string;
  guests_served_label: string;
  guests_served_note: string;
  client_satisfaction: string;
  client_satisfaction_label: string;
  client_satisfaction_note: string;
  capacity_value: string;
  capacity_label: string;
  capacity_note: string;
};

function valuesFrom(snapshot: AnalyticsSummary | null): EditorValues {
  return {
    events_hosted: snapshot ? String(snapshot.events_hosted) : "",
    events_hosted_label: snapshot?.events_hosted_label ?? defaultPublicStatsCopy.events_hosted_label,
    events_hosted_note: snapshot?.events_hosted_note ?? defaultPublicStatsCopy.events_hosted_note,
    guests_served: snapshot ? String(snapshot.guests_served) : "",
    guests_served_label: snapshot?.guests_served_label ?? defaultPublicStatsCopy.guests_served_label,
    guests_served_note: snapshot?.guests_served_note ?? defaultPublicStatsCopy.guests_served_note,
    client_satisfaction: snapshot ? String(snapshot.client_satisfaction) : "",
    client_satisfaction_label: snapshot?.client_satisfaction_label ?? defaultPublicStatsCopy.client_satisfaction_label,
    client_satisfaction_note: snapshot?.client_satisfaction_note ?? defaultPublicStatsCopy.client_satisfaction_note,
    capacity_value: snapshot?.capacity_value ?? "",
    capacity_label: snapshot?.capacity_label ?? defaultPublicStatsCopy.capacity_label,
    capacity_note: snapshot?.capacity_note ?? "",
  };
}

function formatPreviewNumber(value: string, suffix: string, showSuffixAtZero = false) {
  if (!value.trim()) return "—";
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return `${number.toLocaleString("en-IN")}${number > 0 || showSuffixAtZero ? suffix : ""}`;
}

export function PublicStatsEditor() {
  const { data: latest, isLoading, isError, error } = useLatestAnalytics();
  const saveSnapshot = useInsertAnalyticsSnapshot();
  const [values, setValues] = useState<EditorValues>(() => valuesFrom(null));
  const [initialized, setInitialized] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (!isLoading && !isError && !initialized) {
      setValues(valuesFrom(latest ?? null));
      setInitialized(true);
    }
  }, [initialized, isError, isLoading, latest]);

  const update = (field: keyof EditorValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setSaveError("");
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaveError("");
    const updates = {
      events_hosted: values.events_hosted === "" ? Number.NaN : Number(values.events_hosted),
      events_hosted_label: values.events_hosted_label,
      events_hosted_note: values.events_hosted_note,
      guests_served: values.guests_served === "" ? Number.NaN : Number(values.guests_served),
      guests_served_label: values.guests_served_label,
      guests_served_note: values.guests_served_note,
      client_satisfaction: values.client_satisfaction === "" ? Number.NaN : Number(values.client_satisfaction),
      client_satisfaction_label: values.client_satisfaction_label,
      client_satisfaction_note: values.client_satisfaction_note,
      capacity_value: values.capacity_value.trim() || null,
      capacity_label: values.capacity_label,
      capacity_note: values.capacity_note.trim() || null,
    } satisfies AnalyticsSummaryUpdate;

    const parsed = analyticsSummaryUpdateSchema.safeParse(updates);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setSaveError(issue?.message ?? "Check the highlighted fields and try again.");
      return;
    }

    try {
      await saveSnapshot.mutateAsync({ updates: parsed.data });
      setInitialized(true);
      toast.success("Website stats published");
    } catch (saveFailure) {
      const failureMessage = saveFailure instanceof Error ? saveFailure.message : "The stats could not be published.";
      const message = /PGRST204|42703|schema cache|column .* does not exist|could not find the .*column/i.test(failureMessage)
        ? "The website stats database migration must be applied before these edits can be published."
        : failureMessage;
      setSaveError(message);
      toast.error("Website stats were not published", { description: message });
    }
  };

  if (isLoading || (!isError && !initialized)) {
    return <section className="workspace-page website-stats-editor"><div className="workspace-empty">Loading the latest website stats…</div></section>;
  }

  if (isError) {
    return (
      <section className="workspace-page website-stats-editor">
        <div className="workspace-empty">
          <AlertCircle size={28} />
          <h2>Stats could not be loaded</h2>
          <p>{error instanceof Error ? error.message : "Check your connection and try again."}</p>
        </div>
      </section>
    );
  }

  const metricFields = [
    {
      key: "events_hosted" as const,
      labelKey: "events_hosted_label" as const,
      noteKey: "events_hosted_note" as const,
      title: "Celebrations hosted",
      suffix: "+",
      max: undefined,
      hint: "Whole number, 0 or higher",
    },
    {
      key: "guests_served" as const,
      labelKey: "guests_served_label" as const,
      noteKey: "guests_served_note" as const,
      title: "Guests welcomed",
      suffix: "+",
      max: undefined,
      hint: "Whole number, 0 or higher",
    },
    {
      key: "client_satisfaction" as const,
      labelKey: "client_satisfaction_label" as const,
      noteKey: "client_satisfaction_note" as const,
      title: "Client satisfaction",
      suffix: "%",
      max: 100,
      hint: "Whole number from 0 to 100",
    },
  ];

  return (
    <section className="workspace-page website-stats-editor">
      <header className="workspace-page-header website-stats-page-header">
        <div>
          <p className="workspace-eyebrow">Public website</p>
          <h1>Homepage statistics</h1>
          <p>Edit the figures and card copy visitors see. Saving publishes a new version immediately.</p>
        </div>
        <Link className="workspace-button workspace-button-secondary" to="/">
          <Eye size={17} aria-hidden="true" />
          View home page
        </Link>
      </header>

      <div className="website-stats-editor-layout">
        <form className="website-stats-form" onSubmit={handleSave}>
          <div className="website-stats-form-heading">
            <div>
              <h2>Published metrics</h2>
              <p>Numbers are shared by the homepage and dashboard. Previous versions remain in history.</p>
            </div>
            {latest?.updated_at && <time dateTime={latest.updated_at}>Last published {new Date(latest.updated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time>}
          </div>

          {metricFields.map((metric) => (
            <fieldset className="website-stat-edit-card" key={metric.key}>
              <legend>{metric.title}</legend>
              <div className="website-stat-edit-grid">
                <label>
                  <span>Value</span>
                  <div className="website-stat-value-input">
                    <input
                      id={`${metric.key}-value`}
                      type="number"
                      min="0"
                      max={metric.max}
                      step="1"
                      inputMode="numeric"
                      required
                      value={values[metric.key]}
                      onChange={(event) => update(metric.key, event.target.value)}
                      aria-describedby={`${metric.key}-hint`}
                    />
                    <span aria-hidden="true">{metric.suffix}</span>
                  </div>
                  <small id={`${metric.key}-hint`}>{metric.hint}</small>
                </label>
                <label>
                  <span>Card label</span>
                  <input
                    type="text"
                    maxLength={60}
                    required
                    value={values[metric.labelKey]}
                    onChange={(event) => update(metric.labelKey, event.target.value)}
                  />
                </label>
                <label className="website-stat-description-field">
                  <span>Supporting line</span>
                  <textarea
                    maxLength={120}
                    required
                    rows={2}
                    value={values[metric.noteKey]}
                    onChange={(event) => update(metric.noteKey, event.target.value)}
                  />
                </label>
              </div>
            </fieldset>
          ))}

          <fieldset className="website-stat-edit-card website-stat-capacity-card">
            <legend>Optional capacity figure</legend>
            <p className="website-stat-optional-copy">Leave both fields empty to keep capacity off the public page. Enter a verified value and description to publish it.</p>
            <div className="website-stat-edit-grid">
              <label>
                <span>Display value</span>
                <input
                  type="text"
                  maxLength={48}
                  placeholder="For example, 150 seated"
                  value={values.capacity_value}
                  onChange={(event) => update("capacity_value", event.target.value)}
                />
              </label>
              <label>
                <span>Card label</span>
                <input
                  type="text"
                  maxLength={60}
                  value={values.capacity_label}
                  onChange={(event) => update("capacity_label", event.target.value)}
                />
              </label>
              <label className="website-stat-description-field">
                <span>Supporting line</span>
                <textarea
                  maxLength={120}
                  rows={2}
                  placeholder="Which hall or setup this figure describes"
                  value={values.capacity_note}
                  onChange={(event) => update("capacity_note", event.target.value)}
                />
              </label>
            </div>
          </fieldset>

          {saveError && <p className="website-stats-save-error" role="alert"><AlertCircle size={17} />{saveError}</p>}
          <div className="website-stats-form-actions">
            <button
              className="workspace-button workspace-button-secondary"
              type="button"
              onClick={() => { setValues(valuesFrom(latest ?? null)); setSaveError(""); }}
              disabled={saveSnapshot.isPending}
            >
              <RotateCcw size={16} aria-hidden="true" />
              Discard edits
            </button>
            <button className="workspace-button workspace-button-primary" type="submit" disabled={saveSnapshot.isPending}>
              <Save size={17} aria-hidden="true" />
              {saveSnapshot.isPending ? "Publishing…" : "Save and publish"}
            </button>
          </div>
        </form>

        <aside className="website-stats-preview" aria-label="Public stats preview">
          <div className="website-stats-preview-heading">
            <Eye size={17} aria-hidden="true" />
            <div><strong>Public preview</strong><span>Card copy updates as you type</span></div>
          </div>
          <div className="website-stats-preview-list">
            {metricFields.map((metric) => (
              <article key={metric.key}>
                <strong>{formatPreviewNumber(values[metric.key], metric.suffix, metric.key === "client_satisfaction")}</strong>
                <span>{values[metric.labelKey]}</span>
                <small>{values[metric.noteKey]}</small>
              </article>
            ))}
            {values.capacity_value.trim() && values.capacity_note.trim() && (
              <article>
                <strong>{values.capacity_value}</strong>
                <span>{values.capacity_label}</span>
                <small>{values.capacity_note}</small>
              </article>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
