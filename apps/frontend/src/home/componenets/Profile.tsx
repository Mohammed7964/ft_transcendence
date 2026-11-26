import { useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { Loading } from "../../auth/ProtectedRout";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import { apiFetch } from "../../lib/api";
import type { ProfileData } from "../../auth/schemas/profile.schema";
import { profileSchema } from "../../auth/schemas/profile.schema";
type Field = keyof ProfileData;
type Errors = Partial<Record<Field, string>>;

interface FieldProps {
    name: keyof ProfileData;
    type: string;
    value: string;
    label: string;
    disabled?: boolean;
    error?: string;
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

const Field = ({ name, type, value, label, onChange, disabled, error }: FieldProps) => (
    <div>
        <label
            htmlFor={name}
            className="mb-1.5 block text-sm font-medium text-slate-700"
        >
            {label}
        </label>

        <input
            maxLength={30}
            disabled={disabled}
            id={name}
            name={name}
            type={type}
            value={value}
            onChange={onChange}
            aria-invalid={!!error}
            aria-describedby={error ? `${name}-error` : undefined}
            className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 disabled:text-gray-400 transition-colors focus:outline-none focus:ring-2 ${error
                ? "border-red-500 focus:border-red-500 focus:ring-red-500/20"
                : "border-slate-300 focus:border-blue-600 focus:ring-blue-600/20"
                }`}
        />

        {error && (
            <p id={`${name}-error`} role="alert" className="mt-1.5 text-xs text-red-600">
                {error}
            </p>
        )}
    </div>
);
const TwoFactorSection = () => {
    const { accessToken, user, setUser } = useAuth();
    const [loading, setLoading] = useState(false);

    const enabled = !!user?.two_fa;

    const toggle = async () => {
        setLoading(true);
        try {
            const res = await apiFetch(
                `/auth/2fa/${enabled ? "disable" : "enable"}`,
                {
                    method: "POST",
                    headers: { Authorization: `Bearer ${accessToken}` },
                },
            );
            const json = await res.json().catch(() => ({}));

            if (!res.ok) {
                const msg = Array.isArray(json.message) ? json.message[0] : json.message;
                toast.error(msg || "Something went wrong, please try again");
                return;
            }

            toast.success(json.message);
            if (user) setUser({ ...user, two_fa: !enabled });
        } catch {
            toast.error("Something went wrong, please try again");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="mt-6 flex items-center justify-between gap-4 border-t border-slate-100 pt-6">
            <div>
                <p className="text-sm font-semibold text-slate-900">
                    Two-factor authentication
                </p>
                <p className="mt-1 text-xs text-slate-500">
                    {enabled
                        ? "Enabled. A code is emailed to you at each login."
                        : "Add an extra layer of security with an email code."}
                </p>
            </div>

            <button
                type="button"
                disabled={loading}
                onClick={toggle}
                className={`shrink-0 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${enabled
                    ? "border border-red-200 text-red-600 hover:bg-red-50"
                    : "bg-blue-600 text-white hover:bg-blue-700"
                    }`}
            >
                {loading ? "Please wait..." : enabled ? "Disable" : "Enable"}
            </button>
        </div>
    );
};

export const Profile = () => {
    const { accessToken, isLoading, user, setUser } = useAuth();
    const [data, setData] = useState<ProfileData>({
        firstName: "",
        lastName: "",
        email: "",
        phone: "",
    });
    const [errors, setErrors] = useState<Errors>({});
    const [saved, setSaved] = useState(false);
    useEffect(() => {
        if (user)
            setData(
                {
                    firstName: user.first_name,
                    lastName: user.last_name,
                    email: user.email,
                    phone: user.phone
                }
            )
    }, [user])

    if (isLoading) return <Loading />;

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setData({ ...data, [e.target.name]: e.target.value });
        setSaved(false);
    };

    const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault();

        const result = profileSchema.safeParse(data);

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

        const payload = {
            firstName: result.data.firstName,
            lastName: result.data.lastName,
            phone: result.data.phone,
        };

        try {
            const res = await apiFetch("/users/me", {
                method: "PATCH",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(payload),
            });

            const message = await res.json();

            if (!res.ok) {
                toast.error(
                    Array.isArray(message.message)
                        ? message.message[0]
                        : message.message || "Something went wrong",
                );
                return;
            }

            if (message.success) {
                toast.success(message.message);
                setSaved(true);

                if (user) {
                    setUser({
                        ...user,
                        first_name: result.data.firstName,
                        last_name: result.data.lastName,
                        phone: result.data.phone,
                    });
                }
            }
        } catch {
            toast.error("Something went wrong, please try again");
        }
    };

    const initials = `${data.firstName[0] ?? ""}${data.lastName[0] ?? ""}`;

    return (
        <div className="min-h-screen bg-white px-4 py-12">
            <div className="mx-auto w-full max-w-lg">
                <h1 className="text-2xl font-extrabold text-slate-900">My profile</h1>
                <p className="mt-2 text-sm text-slate-600">
                    Manage your personal information.
                </p>

                <div className="mt-8 rounded-2xl border border-slate-100 bg-white p-8 shadow-xl sm:p-10">
                    {/* Avatar */}
                    <div className="flex items-center gap-4">
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xl font-semibold text-blue-600">
                            {initials}
                        </div>
                        <div>
                            <p className="text-base font-semibold text-slate-900">
                                {data.firstName} {data.lastName}
                            </p>
                            <p className="text-sm text-slate-500">{data.email}</p>
                        </div>
                    </div>

                    <form
                        onSubmit={handleSubmit}
                        noValidate
                        className="mt-8 flex flex-col gap-5 border-t border-slate-100 pt-8"
                    >


                        <div className="grid gap-5 sm:grid-cols-2">
                            <Field
                                name="firstName"
                                type="text"
                                label="First name"
                                value={data.firstName}
                                error={errors.firstName}
                                onChange={handleChange}
                            />
                            <Field

                                name="lastName"
                                type="text"
                                label="Last name"
                                value={data.lastName}
                                error={errors.lastName}
                                onChange={handleChange}
                            />
                        </div>

                        <Field

                            name="email"
                            type="email"
                            label="Email"
                            value={data.email}
                            onChange={handleChange}
                            disabled={true}

                        />

                        <Field
                            name="phone"
                            type="tel"
                            label="Phone number"
                            value={data.phone}
                            error={errors.phone}
                            onChange={handleChange}

                        />

                        <div className="mt-1 flex items-center gap-4">
                            <button
                                type="submit"
                                className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors duration-200 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                            >
                                Save changes
                            </button>

                            {saved && (
                                <p className="text-sm text-slate-500">Changes saved.</p>
                            )}
                        </div>
                    </form>
                    <TwoFactorSection />
                    <div className="mt-6 border-t border-slate-100 pt-6 text-center">
                        <Link
                            to="/change-password"
                            className="text-sm font-semibold text-blue-600 transition-colors hover:text-blue-700"
                        >
                            Change password
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
};