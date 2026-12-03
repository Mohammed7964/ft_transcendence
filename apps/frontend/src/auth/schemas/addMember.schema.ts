import { z } from "zod";
export const addMemberSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, "First name is required")
    .min(2, "First name must be at least 2 characters")
    .max(100, "First name must be at most 100 characters"),

  lastName: z
    .string()
    .trim()
    .min(1, "Last name is required")
    .min(2, "Last name must be at least 2 characters")
    .max(100, "Last name must be at most 100 characters"),

  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .max(255, "Email must be at most 255 characters")
    .pipe(z.email({ error: "Enter a valid email address" })),

  phone: z
    .string()
    .trim()
    .min(1, "Phone number is required")
    .regex(/^(?:0|\+212)[5-7]\d{8}$/, {
      error:
        "Phone number must be a valid Moroccan number starting with 05, 06, 07, or +212",
    }),

  password: z
    .string()
    .min(1, "Password is required")
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one number"),

  role: z.string().min(1, "Role is required"),
});