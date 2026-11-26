import { z } from "zod";


const nameSchema = (label: string) =>
    z.string()
        .trim()
        .min(2, `${label} must be at least 2 characters`)
        .max(100, `${label} must be at most 100 characters`)
        .refine(
            (value) => !/\s/.test(value),
            `${label} must not contain spaces`,
        );

export const signUpSchema = z.object({
    organizationName: z.string()
        .trim()
        .min(2, "Agency name must be at least 2 characters")
        .max(150, "Agency name must be at most 150 characters"),

    firstName: nameSchema("First name"),

    lastName: nameSchema("Last name"),

    email: z.string()
        .trim()
        .min(1, "Email is required")
        .max(255, "Email must be at most 255 characters")
        .pipe(
            z.email({
                error: "Enter a valid email address",
            }),
        ),

    phone: z.string()
        .trim()
        .min(1, "Phone number is required")
        .regex(
            /^(?:0|\+212)[5-7]\d{8}$/,
            {
                error: "Phone number must be a valid Moroccan number starting with 05, 06, 07, or +212",
            },
        ),
    password: z.string()
        .min(8, "Password must be at least 8 characters")
        .max(128, "Password must be at most 128 characters")
        .regex(/[A-Z]/, "Password must contain an uppercase letter")
        .regex(/[a-z]/, "Password must contain a lowercase letter")
        .regex(/[0-9]/, "Password must contain a number"),
});

export type SignUpData = z.infer<typeof signUpSchema>;