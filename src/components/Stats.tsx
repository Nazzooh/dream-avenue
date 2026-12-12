import { Building2, CalendarDays, Heart, UsersRound } from "lucide-react";
import { useLatestPublicAnalytics } from "@/hooks/useAnalyticsAppendOnly";
import { defaultPublicStatsCopy } from "@/schemas/analyticsSummary";

const number = (value: number | null, suffix = "", showSuffixAtZero = false) => {
  if (value === null) return "—";
  const formatted = value.toLocaleString("en-IN");
  return `${formatted}${suffix && (value > 0 || showSuffixAtZero) ? suffix : ""}`;
};

export function Stats() {
  const { data: summary } = useLatestPublicAnalytics();

  const metrics = [
    {
      key: "events",
      icon: CalendarDays,
      value: summary ? number(summary.events_hosted, "+") : "—",
      label: summary?.events_hosted_label ?? defaultPublicStatsCopy.events_hosted_label,
      note: summary?.events_hosted_note ?? defaultPublicStatsCopy.events_hosted_note,
    },
    {
      key: "guests",
      icon: UsersRound,
      value: summary ? number(summary.guests_served, "+") : "—",
      label: summary?.guests_served_label ?? defaultPublicStatsCopy.guests_served_label,
      note: summary?.guests_served_note ?? defaultPublicStatsCopy.guests_served_note,
    },
    {
      key: "satisfaction",
      icon: Heart,
      value: summary ? number(summary.client_satisfaction, "%", true) : "—",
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
    <section className="public-content-section public-stats-section" aria-labelledby="public-stats-title">
      <div className="public-stats-shell">
        <header className="public-stats-intro">
          <div>
            <p className="public-stats-kicker">A track record of joy</p>
            <h2 id="public-stats-title">Celebrations in Perspective</h2>
          </div>
          <p className="public-stats-description">
            Every gathering at Dream Avenue Event Hall is curated with precision, elegance, and warm Malabar hospitality.
          </p>
        </header>

        <div className="public-stats-grid" aria-label="Dream Avenue venue statistics">
          {metrics.map(({ key, icon: Icon, value, label, note }) => (
            <article className={`public-stat public-stat-${key}`} key={key}>
              <div className="public-stat-heading">
                <Icon size={19} aria-hidden="true" />
                <h3>{label}</h3>
              </div>
              <p className="public-stat-value" aria-label={`${label}: ${value}`}>{value}</p>
              <p className="public-stat-note">{note}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
