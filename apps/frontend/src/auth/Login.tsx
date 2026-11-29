import { useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "./AuthContext";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../lib/api";
import { GoogleButton, OrDivider } from "./GoogleButton";
import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { z } from "zod"

const loginSchema = z.object({
  email: z.email({
    error: "Enter a valid email address",
  }),

  password: z.string().min(1, {
    error: "Password is required",
  }),
});
interface Credentials {
  email: string;
  password: string;
}

interface InputProps {
  name: keyof Credentials;
  type: string;
  value: string;
  label: string;
  placeholder?: string;
  autoComplete?: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}
const GOOGLE_ERRORS: Record<string, string> = {
  cancelled: "Google sign-in was cancelled.",
  unverified: "Your Google email is not verified.",
  google: "Google sign-in failed. Please try again.",
};
const InputLogin = ({
  name,
  type,
  value,
  label,
  placeholder,
  autoComplete,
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
        required
        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
      />
    </div>
  );
};
export const fetchMe = async (accessToken: string) => {
  const res = await apiFetch("/users/me", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return res.json();
};
export const Login = () => {
  const navigate = useNavigate();
  const [credentials, setCredentials] = useState<Credentials>({
    email: "",
    password: "",
  });

  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const code = searchParams.get("error");
    if (!code) return;
    toast.error(GOOGLE_ERRORS[code] ?? GOOGLE_ERRORS.google);
    setSearchParams({}, { replace: true }); // remove ?error from the URL so a refresh doesn't repeat the toast
  }, []);
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCredentials({
      ...credentials,
      [e.target.name]: e.target.value,
    });
  };

  const { setAccessToken, setUser } = useAuth();

  const handleSubmit = async (e: React.ChangeEvent<HTMLFormElement>) => {

    e.preventDefault();
    const result = loginSchema.safeParse(credentials);

    if (!result.success) {
      toast.error(result.error.issues[0].message);
      return;
    }
    try {
      const response = await apiFetch("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credentials),
      });

      const data = await response.json();

      if (!response.ok) {
        const msg = Array.isArray(data.message)
          ? data.message[0]
          : data.message;
        toast.error(msg || "Failed to login");
        return;
      }

      if (data.twoFactorRequired) {
        toast.success("We sent a verification code to your email.");
        navigate("/two-factor", {
          state: { tempToken: data.tempToken, email: credentials.email },
          replace: true,
        });
        return;
      }

      setAccessToken(data.accessToken);
      setUser(await fetchMe(data.accessToken));
      toast.success("Welcome back! You're now signed in.");
      navigate("/dashboard");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Something went wrong",
      );
    }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-100 bg-white p-8 shadow-xl sm:p-10">
        <h1 className="text-2xl font-extrabold text-slate-900">
          Sign in to Auto Estate
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Enter your email and password to continue.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
          <InputLogin
            name="email"
            type="email"
            label="Email"
            placeholder="you@agency.com"
            autoComplete="email"
            value={credentials.email}
            onChange={handleChange}
          />

          <InputLogin
            name="password"
            type="password"
            label="Password"
            placeholder="Enter your password"
            autoComplete="current-password"
            value={credentials.password}
            onChange={handleChange}
          />

          <Link
            to="/forgot-password"
            className="text-sm font-medium text-blue-600 transition-colors hover:text-blue-700"
          >
            Forgot password?
          </Link>

          <button
            type="submit"
            className="mt-1 w-full rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors duration-200 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Sign in
          </button>
        </form>
        <div className="mt-6 flex flex-col gap-6">
          <OrDivider />
          <GoogleButton label="Sign in with Google" />
        </div>
        <p className="mt-8 border-t border-slate-100 pt-6 text-center text-sm text-slate-600">
          Don't have an account?{" "}
          <Link
            to="/sign-up"
            className="font-semibold text-blue-600 transition-colors hover:text-blue-700"
          >
            Create an agency account
          </Link>
        </p>
      </div>
    </div>
  );
};
