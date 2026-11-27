import { z } from "zod";

export const visitSchema = z.object({
  property_id: z.uuid("Select a property"),
  lead_id: z.uuid("Select a client"),
  starts_at: z.iso.datetime("Select a time slot"),
  duration_minutes: z.number().int().min(15).max(120),
  customer_notes: z.string().trim().max(500, "Notes are too long").optional(),
});