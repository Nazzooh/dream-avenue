import { Building2, CalendarDays, Heart, PencilLine, UsersRound } from "lucide-react";
import { Link } from "react-router-dom";
import { useLatestAnalytics } from "@/hooks/useAnalyticsAppendOnly";
import { defaultPublicStatsCopy } from "@/schemas/analyticsSummary";

function formatValue(value: number | undefined, suffix = "", showSuffixAtZero = false) {
  if (value === undefined) return "—";
  const formatted = value.toLocaleString("en-IN");
  return `${formatted}${suffix && (value > 0 || showSuffixAtZero) ? suffix : ""}`;
}

function formatTimestamp(value?: string | null) {
  if (!value) return "No published stats yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Update time unavailable";
  return `Updated ${date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`;
}

export function EnhancedAnalyticsDashboard() {
  const { data: summary, isLoading, isFetching, isError } = useLatestAnalytics();

  const metrics = [
    {
      key: "events",
      icon: CalendarDays,
      value: formatValue(summary?.events_hosted, "+"),
      label: summary?.events_hosted_label ?? defaultPublicStatsCopy.events_hosted_label,
      note: summary?.events_hosted_note ?? defaultPublicStatsCopy.events_hosted_note,
    },
    {
      key: "guests",
      icon: UsersRound,
      value: formatValue(summary?.guests_served, "+"),
      label: summary?.guests_served_label ?? defaultPublicStatsCopy.guests_served_label,
      note: summary?.guests_served_note ?? defaultPublicStatsCopy.guests_served_note,
    },
    {
      key: "satisfaction",
      icon: Heart,
      value: summary ? formatValue(summary.client_satisfaction, "%", true) : "—",
      label: summary?.client_satisfaction_label ?? defaultPublicStatsCopy.client_satisfaction_label,
      note: summary?.client_satisfaction_note ?? defaultPublicStatsCopy.client_satisfaction_note,
    },
    ...(summary?.capacity_value?.trim() && summary?.capacity_note?.trim()
      ? [{
          key: "capacity",
          icon: Building2,
          value: summary.capacity_value.trim(),
          label: summary.capacity_label ?? defaultPublicStatsCopy.capacity_label,
          note: summary.capacity_note.trim(),
        }]
      : []),
  ];

  return (
    <section className="da-dashboard-stats" aria-labelledby="dashboard-stats-title" aria-busy={isLoading || isFetching}>
      <header className="da-dashboard-stats-header">
        <div>
          <p className="da-dashboard-stats-kicker">Published website figures</p>
          <h2 id="dashboard-stats-title">Analytics overview</h2>
          <p className="da-dashboard-stats-description">
            The same verified figures shown on the public home page.
          </p>
        </div>
        <div className="da-dashboard-stats-actions">
          <p className="da-dashboard-stats-updated" aria-live="polite">
            <span className={isFetching ? "da-sync-indicator is-syncing" : "da-sync-indicator"} aria-hidden="true" />
            {isLoading ? "Loading latest stats" : isError ? "Stats could not be loaded" : formatTimestamp(summary?.updated_at)}
          </p>
          <Link className="da-dashboard-stats-edit" to="/admin/website-stats">
            <PencilLine size={16} aria-hidden="true" />
            Edit website stats
          </Link>
        </div>
      </header>

      <div className="da-dashboard-stats-grid">
        {metrics.map(({ key, icon: Icon, value, label, note }) => (
          <article className={`da-dashboard-stat da-dashboard-stat-${key}`} key={key}>
            <div className="da-dashboard-stat-icon"><Icon size={17} aria-hidden="true" /></div>
            <p className="da-dashboard-stat-label">{label}</p>
            <p className="da-dashboard-stat-value">{isError ? "—" : value}</p>
            <p className="da-dashboard-stat-note">{note}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
