import { useState } from "react";
import { z } from "zod";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import { apiFetch, updateAccessToken } from "../lib/api";
import { useAuth } from "../auth/AuthContext";
import { InputField } from "./SignUp";

const PHONE_REGEX = /^(?:0|\+212)[5-7]\d{8}$/;
const normalizeOrganizationName = (value: string) =>
  value.trim().replace(/\s+/g, " ");

const onboardingSchema = z.object({
  organizationName: z
    .string()
    .transform(normalizeOrganizationName)
    .pipe(
      z
        .string()
        .min(1, "Agency name is required")
        .min(2, "Agency name must be at least 2 characters")
        .max(150, "Agency name must be at most 150 characters"),
    ),
  phone: z
    .string()
    .transform((v) => v.replace(/[\s-]/g, ""))
    .pipe(
      z
        .string()
        .min(1, "Phone number is required")
        .regex(
          PHONE_REGEX,
          "Enter a valid Moroccan number starting with 05, 06, 07 or +212",
        ),
    ),
});

type OnboardingForm = { organizationName: string; phone: string };
type Field = keyof OnboardingForm;
type Errors = Partial<Record<Field, string>>;

const inputFields: {
  name: Field;
  type: "text" | "tel";
  label: string;
  placeholder: string;
  autoComplete: string;
  hint?: string;
}[] = [
  {
    name: "organizationName",
    type: "text",
    label: "Agency name",
    placeholder: "Atlas Immobilier",
    autoComplete: "organization",
  },
  {
    name: "phone",
    type: "tel",
    label: "Phone number",
    placeholder: "0600000000 or +212600000000",
    autoComplete: "tel",
    hint: "Moroccan number starting with 05, 06, 07 or +212.",
  },
];

export const Onboarding = () => {
  const navigate = useNavigate();
  const { user, setUser, logout } = useAuth();

  const [formData, setFormData] = useState<OnboardingForm>({
    organizationName: "",
    phone: "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name as Field]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const result = onboardingSchema.safeParse(formData);
    if (!result.success) {
      const fieldErrors: Errors = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0] as Field;
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});

    setSubmitting(true);
    try {
      const response = await apiFetch("/auth/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(result.data), // cleaned values
      });

      let data: any = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }

      if (!response.ok) {
        const message = Array.isArray(data?.message)
          ? data.message.join(", ")
          : data?.message || "Could not complete onboarding";
        toast.error(message);
        return;
      }

      updateAccessToken(data.accessToken);

      const meResponse = await apiFetch("/users/me");
      if (!meResponse.ok) {
        toast.error("Something went wrong. Please sign in again.");
        return;
      }
      setUser(await meResponse.json());

      toast.success("Your agency is ready!");
      navigate("/dashboard", { replace: true });
    } catch (error) {
      console.error(error);
      toast.error("Could not complete onboarding");
    } finally {
      setSubmitting(false);
    }
  };
  const handleSignOut = async () => {
    await logout();
    navigate("/login", { replace: true });
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-slate-100 bg-white p-8 shadow-xl sm:p-10">
        <h1 className="text-2xl font-extrabold text-slate-900">
          Set up your agency
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {user?.first_name ? `Welcome, ${user.first_name}. ` : ""}
          Just two details and you can start turning WhatsApp leads into booked
          visits.
        </p>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="mt-8 flex flex-col gap-5"
        >
          {inputFields.map((field) => (
            <InputField
              key={field.name}
              {...field}
              value={formData[field.name]}
              error={errors[field.name]}
              onChange={handleChange}
            />
          ))}

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 w-full rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors duration-200 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Creating your agency..." : "Continue"}
          </button>
        </form>
        <button
          onClick={handleSignOut}
          className="mt-1 w-full rounded-lg bg-white px-6 py-3 text-sm font-semibold text-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Sign out
        </button>
      </div>
    </div>
  );
};
