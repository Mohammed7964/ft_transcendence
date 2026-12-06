import { z } from "zod";

export const SLOT_DURATIONS = [60, 90, 120];
export const DEFAULT_SLOT_DURATION = 60;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm format");

export const weeklyRulesSchema = z.object({
  slotDuration: z.number().refine((value) => SLOT_DURATIONS.includes(value), "Slot duration must be 60, 90 or 120 minutes"),
  rules: z.array(
    z
      .object({
        dayOfWeek: z.number().int().min(0).max(6),
        startTime: time,
        endTime: time,
      })
      .refine((r) => r.startTime < r.endTime, {
        message: "Start time must be before end time",
        path: ["endTime"],
      }),
  ),
});

export const exceptionSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Select a date"),
    startTime: time.or(z.literal("")),
    endTime: time.or(z.literal("")),
    reason: z.string().trim().max(200, "Reason is too long").optional(),
  })
  .refine((d) => Boolean(d.startTime) === Boolean(d.endTime), {
    message: "Set both start and end",
    path: ["endTime"],
  })
  .refine((d) => !d.startTime || d.startTime < d.endTime, {
    message: "Start must be before end",
    path: ["endTime"],
  });