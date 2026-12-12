// src/schemas/analyticsSummary.ts — Analytics Summary Schema
import { z } from "zod";

export const defaultPublicStatsCopy = {
  events_hosted_label: "Celebrations Hosted",
  events_hosted_note: "Weddings, receptions & galas",
  guests_served_label: "Guests Welcomed",
  guests_served_note: "Across all private events",
  client_satisfaction_label: "Client Satisfaction",
  client_satisfaction_note: "Guest feedback",
  capacity_label: "Venue capacity",
} as const;

const copyField = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);
const optionalCapacityText = (max: number) => z.string().trim().max(max).nullable().optional();

export const analyticsSummarySchema = z.object({
  id: z.string().uuid().optional(),
  events_hosted: z.number().int().min(0),
  guests_served: z.number().int().min(0),
  client_satisfaction: z.number().int().min(0).max(100),
  events_hosted_label: z.string().trim().min(1).max(60).optional(),
  events_hosted_note: z.string().trim().max(120).optional(),
  guests_served_label: z.string().trim().min(1).max(60).optional(),
  guests_served_note: z.string().trim().max(120).optional(),
  client_satisfaction_label: z.string().trim().min(1).max(60).optional(),
  client_satisfaction_note: z.string().trim().max(120).optional(),
  capacity_value: optionalCapacityText(48),
  capacity_note: optionalCapacityText(120),
  capacity_label: z.string().trim().min(1).max(60).optional(),
  updated_by: z.string().nullable().optional(),
  updated_at: z.string().datetime().nullable().optional(),
});

export const analyticsSummaryUpdateSchema = z.object({
  events_hosted: z.number().int().min(0, "Events must be 0 or greater"),
  guests_served: z.number().int().min(0, "Guests must be 0 or greater"),
  client_satisfaction: z
    .number()
    .int()
    .min(0, "Satisfaction must be between 0-100")
    .max(100, "Satisfaction must be between 0-100"),
  events_hosted_label: copyField("Celebrations label", 60).default(defaultPublicStatsCopy.events_hosted_label),
  events_hosted_note: copyField("Celebrations description", 120).default(defaultPublicStatsCopy.events_hosted_note),
  guests_served_label: copyField("Guests label", 60).default(defaultPublicStatsCopy.guests_served_label),
  guests_served_note: copyField("Guests description", 120).default(defaultPublicStatsCopy.guests_served_note),
  client_satisfaction_label: copyField("Satisfaction label", 60).default(defaultPublicStatsCopy.client_satisfaction_label),
  client_satisfaction_note: copyField("Satisfaction description", 120).default(defaultPublicStatsCopy.client_satisfaction_note),
  capacity_value: optionalCapacityText(48),
  capacity_note: optionalCapacityText(120),
  capacity_label: copyField("Capacity label", 60).default(defaultPublicStatsCopy.capacity_label),
}).superRefine((value, context) => {
  const capacityValue = value.capacity_value?.trim() || "";
  const capacityNote = value.capacity_note?.trim() || "";
  if (Boolean(capacityValue) !== Boolean(capacityNote)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: [capacityValue ? "capacity_note" : "capacity_value"],
      message: "Enter both capacity fields or leave both empty",
    });
  }
});

export type AnalyticsSummary = z.infer<typeof analyticsSummarySchema>;
export type AnalyticsSummaryUpdate = z.input<typeof analyticsSummaryUpdateSchema>;
export type ValidatedAnalyticsSummaryUpdate = z.output<typeof analyticsSummaryUpdateSchema>;
