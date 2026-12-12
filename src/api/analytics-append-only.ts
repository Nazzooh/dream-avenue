// src/api/analytics-append-only.ts — Append-Only Analytics API
// Each update creates a new row instead of updating existing ones

import { supabase } from "@/utils/supabase/client";
import { 
  analyticsSummarySchema, 
  analyticsSummaryUpdateSchema,
  type AnalyticsSummary,
  type AnalyticsSummaryUpdate
} from "../schemas/analyticsSummary";

const publicStatsColumns = [
  "events_hosted", "guests_served", "client_satisfaction",
  "events_hosted_label", "events_hosted_note",
  "guests_served_label", "guests_served_note",
  "client_satisfaction_label", "client_satisfaction_note",
  "capacity_value", "capacity_note", "capacity_label", "updated_at",
].join(",");

function parseSnapshot(data: Record<string, unknown>): AnalyticsSummary {
  if (data.updated_at) data.updated_at = new Date(String(data.updated_at)).toISOString();
  return analyticsSummarySchema.parse(data);
}

function isMissingPublicCopyColumns(error: { code?: string; message?: string } | null) {
  return Boolean(error && (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /column .* does not exist|could not find the .*column|schema cache/i.test(error.message ?? "")
  ));
}

/**
 * Fetch the latest analytics snapshot
 * Always returns the most recent row based on updated_at
 */
export const getLatestAnalytics = async (): Promise<AnalyticsSummary | null> => {
  const { data, error } = await supabase
    .from('analytics_summary')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('❌ Failed to fetch latest analytics:', error);
    throw new Error(error.message);
  }

  if (!data) {
    console.warn('⚠️ No analytics data found');
    return null;
  }

  return parseSnapshot(data as Record<string, unknown>);
};

/** Fetch only public-facing fields so staff audit data never reaches public clients. */
export const getLatestPublicAnalytics = async (): Promise<AnalyticsSummary | null> => {
  const { data, error } = await supabase
    .from("analytics_summary")
    .select(publicStatsColumns)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error && isMissingPublicCopyColumns(error)) {
    // Keep the currently published numbers visible while the additive copy/capacity
    // migration is pending. This fallback still selects public fields only.
    const { data: legacyData, error: legacyError } = await supabase
      .from("analytics_summary")
      .select("events_hosted, guests_served, client_satisfaction, updated_at")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (legacyError) throw new Error(legacyError.message);
    return legacyData ? parseSnapshot(legacyData as Record<string, unknown>) : null;
  }

  if (error) throw new Error(error.message);
  return data ? parseSnapshot(data as Record<string, unknown>) : null;
};

/**
 * Fetch analytics history (last N entries)
 * Used for displaying recent changes
 */
export const getAnalyticsHistory = async (limit: number = 3): Promise<AnalyticsSummary[]> => {
  const { data, error } = await supabase
    .from('analytics_summary')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('❌ Failed to fetch analytics history:', error);
    throw new Error(error.message);
  }

  return (data || []).map(item => {
    return parseSnapshot(item as Record<string, unknown>);
  });
};

/**
 * Insert a new analytics snapshot
 * Creates a new row instead of updating existing one (append-only)
 */
export const insertAnalyticsSnapshot = async (
  updates: AnalyticsSummaryUpdate
): Promise<AnalyticsSummary> => {
  // Validate input
  const validated = analyticsSummaryUpdateSchema.parse(updates);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Sign in with a staff account before publishing website stats.");

  // Prepare insert payload (let PostgreSQL handle updated_at with DEFAULT now())
  const insertPayload = {
    ...validated,
    updated_by: "workspace",
    // ✅ Removed updated_at - PostgreSQL handles it via DEFAULT now()
  };

  // Insert new row
  const { data, error } = await supabase
    .from('analytics_summary')
    .insert([insertPayload])
    .select()
    .single();

  if (error) {
    console.error('❌ Failed to insert analytics snapshot:', error);
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error('No data returned from insert');
  }

  return parseSnapshot(data as Record<string, unknown>);
};

/**
 * React Query keys for append-only analytics
 */
export const analyticsAppendOnlyKeys = {
  all: ['analytics-append-only'] as const,
  latest: () => [...analyticsAppendOnlyKeys.all, 'latest'] as const,
  history: (limit: number) => [...analyticsAppendOnlyKeys.all, 'history', limit] as const,
};
