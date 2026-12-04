import { useState } from "react";

import toast from "react-hot-toast";
import { Link, useNavigate } from "react-router-dom";
import { apiFetch } from "../lib/api";
import { GoogleButton, OrDivider } from "./GoogleButton";
import { signUpSchema } from "./schemas/SignUp.schema";
import type { SignUpData } from "./schemas/SignUp.schema";

type InputFieldConfig = {
  name: keyof SignUpData;
  type: "text" | "email" | "tel" | "password";
  label: string;
  placeholder: string;
  autoComplete: string;
  hint?: string;
};
const inputFields: InputFieldConfig[] = [
  {
    name: "organizationName",
    type: "text",
    label: "Agency name",
    placeholder: "Atlas Immobilier",
    autoComplete: "organization",
  },
  {
    name: "firstName",
    type: "text",
    label: "First name",
    placeholder: "Jeff",
    autoComplete: "given-name",
  },
  {
    name: "lastName",
    type: "text",
    label: "Last name",
    placeholder: "Jeffy",
    autoComplete: "family-name",
  },
  {
    name: "email",
    type: "email",
    label: "Email",
    placeholder: "you@agency.com",
    autoComplete: "email",
  },
  {
    name: "phone",
    type: "tel",
    label: "Phone number",
    placeholder: "06/+212",
    autoComplete: "tel",
    hint: "maroccans numbers only",
  },
  {
    name: "password",
    type: "password",
    label: "Password",
    placeholder: "Create a password",
    autoComplete: "new-password",
    hint: "Use 8+ characters with an uppercase letter, a lowercase letter and a number.",
  },
];
type Field = keyof SignUpData;
type Errors = Partial<Record<Field, string>>;

interface InputProps {
  name: Field;
  type: string;
  value: string;
  label: string;
  placeholder?: string;
  autoComplete?: string;
  hint?: string;
  error?: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const InputField = ({
  name,
  type,
  value,
  label,
  placeholder,
  autoComplete,
  hint,
  error,
  onChange,
}: InputProps) => {
  return (
    <div>
      <label
        htmlFor={name}
        className="mb-1.5 block text-sm font-medium text-slate-700"
      >
        {label}
      </label>

      <input
        id={name}
        name={name}
        type={type}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        onChange={onChange}
        aria-invalid={!!error}
        aria-describedby={error ? `${name}-error` : undefined}
        className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 ${error
            ? "border-red-500 focus:border-red-500 focus:ring-red-500/20"
            : "border-slate-300 focus:border-blue-600 focus:ring-blue-600/20"
          }`}
      />

      {error ? (
        <p
          id={`${name}-error`}
          role="alert"
          className="mt-1.5 text-xs text-red-600"
        >
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
};

export const SignUp = () => {
  const navigate = useNavigate();
  const [formData, setSignUpData] = useState<SignUpData>({
    organizationName: "",
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    phone: "",
  });
  const [errors, setErrors] = useState<Errors>({});

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSignUpData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();

    const result = signUpSchema.safeParse(formData);

    if (!result.success) {
      const newErrors: Errors = {};

      for (const issue of result.error.issues) {
        const field = issue.path[0] as Field;

        if (field && !newErrors[field]) {
          newErrors[field] = issue.message;
        }
      }

      setErrors(newErrors);
      return;
    }

    setErrors({});



    const payload: SignUpData = result.data
    try {
      const response = await apiFetch("/auth/sign-up", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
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
          : data?.message || "Failed to create account";
        toast.error(message);
        return;
      }

      toast.success("Account created successfully!");
      setTimeout(() => {
        navigate("/login");
      }, 500);
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : "Failed to create account",
      );
    }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-slate-100 bg-white p-8 shadow-xl sm:p-10">
        <h1 className="text-2xl font-extrabold text-slate-900">
          Create your agency account
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Start turning WhatsApp leads into booked visits.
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
            className="mt-1 w-full rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors duration-200 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Create account
          </button>
        </form>
        <OrDivider />
        <GoogleButton label="Sign in with Google" />
        <p className="mt-6 text-center text-xs leading-5 text-slate-500">
          By creating an account or continuing with Google, you agree to the Auto
          Estate{" "}
          <Link
            to="/terms-of-service"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-blue-600 underline-offset-2 transition-colors hover:text-blue-700 hover:underline"
          >
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link
            to="/privacy-policy"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-blue-600 underline-offset-2 transition-colors hover:text-blue-700 hover:underline"
          >
            Privacy Policy
          </Link>
          .
        </p>
        <p className="mt-8 border-t border-slate-100 pt-6 text-center text-sm text-slate-600">
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-semibold text-blue-600 transition-colors hover:text-blue-700"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
};
