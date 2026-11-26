import { z } from "zod";

export const profileSchema = z.object({
    firstName: z
        .string()
        .min(1, "First name is required")
        .min(2, "First name must be at least 2 characters")
        .max(100, "First name must be at most 100 characters")
        .regex(/^\S+$/, "First name must not contain spaces"),

    lastName: z
        .string()
        .min(1, "Last name is required")
        .min(2, "Last name must be at least 2 characters")
        .max(100, "Last name must be at most 100 characters")
        .regex(/^\S+$/, "Last name must not contain spaces"),

    phone: z.string()
        .trim()
        .min(1, "Phone number is required")
        .regex(
            /^(?:0|\+212)[5-7]\d{8}$/,
            {
                error: "Phone number must be a valid Moroccan number starting with 05, 06, 07, or +212",
            },
        ),
    email : z.string()
});

export type ProfileData = z.infer<typeof profileSchema>;

