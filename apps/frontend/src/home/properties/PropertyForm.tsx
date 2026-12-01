import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { apiFetch } from "../../lib/api";
import { canManageProperties, LISTING_TYPES, PROPERTY_TYPES, uploadPhoto, type PendingPhoto, type Property, type PropertyImage } from "./property";
import { PropertyImages } from "./PropertyImages";
import { PhotoPicker } from "./PhotoPicker";
import { useAuth } from "../../auth/AuthContext";
import { ViewOnlyBanner } from "./ViewOnlyBanner";

// One form for both pages:
//   /properties/new       -> no :id in the URL -> create (POST)
//   /properties/:id/edit  -> :id in the URL    -> edit   (PATCH)

// Every <input> gives us a string, so the form keeps strings.
// We turn them into numbers only in toPayload(), right before sending.
type FormValues = {
    title: string;
    price: string;
    country: string;
    city: string;
    property_type: string;
    listing_type: string;
    description: string;
    address: string;
    bedrooms: string;
    bathrooms: string;
    area: string;
};
type FieldName = keyof FormValues;
// One message per field, plus "general" for errors that belong to no field.
type FormErrors = Partial<Record<FieldName | "general", string>>;

const emptyValues: FormValues = {
    title: "",
    price: "",
    country: "Morocco",
    city: "",
    property_type: "apartment",
    listing_type: "sale",
    description: "",
    address: "",
    bedrooms: "",
    bathrooms: "",
    area: "",
};
const FIELD_NAMES = Object.keys(emptyValues);

// null in the database -> "" in the input
const toText = (value: string | number | null) => (value === null ? "" : String(Number(value)));

// Fill the form with a property loaded from the backend (edit mode).
const toFormValues = (p: Property): FormValues => ({
    title: p.title,
    price: toText(p.price),
    country: p.country,
    city: p.city,
    property_type: p.property_type,
    listing_type: p.listing_type,
    description: p.description ?? "",
    address: p.address ?? "",
    bedrooms: toText(p.bedrooms),
    bathrooms: toText(p.bathrooms),
    area: toText(p.area),
});

// Client-side checks. They are only for a nicer UX:
// the backend DTO checks everything again (never trust the browser).
const validate = (v: FormValues): FormErrors => {
    const errors: FormErrors = {};
    if (!v.title.trim()) errors.title = "Title is required";
    if (!v.city.trim()) errors.city = "City is required";
    if (!v.country.trim()) errors.country = "Country is required";
    if (v.price === "") errors.price = "Price is required";
    else if (Number(v.price) <= 0) errors.price = "Price must be more than 0";
    if (v.area !== "" && Number(v.area) <= 0) errors.area = "Area must be more than 0";
    for (const field of ["bedrooms", "bathrooms"] as const) {
        const n = Number(v[field]);
        if (v[field] !== "" && (!Number.isInteger(n) || n < 0))
            errors[field] = "Must be a whole number, 0 or more";
    }
    return errors;
};

// Build the JSON body. Empty optional fields become null (= "no value" in the DB).
const toPayload = (v: FormValues) => ({
    title: v.title.trim(),
    price: Number(v.price),
    country: v.country.trim(),
    city: v.city.trim(),
    property_type: v.property_type,
    listing_type: v.listing_type,
    description: v.description.trim() || null,
    address: v.address.trim() || null,
    bedrooms: v.bedrooms === "" ? null : Number(v.bedrooms),
    bathrooms: v.bathrooms === "" ? null : Number(v.bathrooms),
    area: v.area === "" ? null : Number(v.area),
});

// NestJS answers a 400 with { message: ["price must be a positive number", ...] }.
// class-validator messages start with the field name, so we use the first word
// to know under which input to show the message.
const errorsFromBackend = (message: string | string[]): FormErrors => {
    const list = Array.isArray(message) ? message : [message];
    const errors: FormErrors = {};
    for (const msg of list) {
        const firstWord = msg.split(" ")[0];
        const key = FIELD_NAMES.includes(firstWord) ? (firstWord as FieldName) : "general";
        if (!errors[key]) errors[key] = msg; // keep the first message only
    }
    return errors;
};

const inputClass = (hasError: boolean) =>
    `rounded-lg border px-3 py-2 text-sm text-slate-900 ${hasError ? "border-red-400" : "border-slate-200"}`;

// Label + input + error message under it
const Field = ({ label, error, children }: { label: string; error?: string; children: ReactNode }) => (
    <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-slate-700">{label}</span>
        {children}
        {error && <span className="text-xs text-red-600">{error}</span>}
    </label>
);

export const PropertyForm = () => {
    const { id } = useParams();
    const isEdit = id !== undefined;
    const navigate = useNavigate();
    const [values, setValues] = useState<FormValues>(emptyValues);
    const [errors, setErrors] = useState<FormErrors>({});
    const [loading, setLoading] = useState(isEdit); // only the edit page loads data first
    const [notFound, setNotFound] = useState(false);
    const [saving, setSaving] = useState(false);
    const [loadedImages, setLoadedImages] = useState<PropertyImage[]>([]); // edit mode: photos already saved
    const [newPhotos, setNewPhotos] = useState<PendingPhoto[]>([]); // create mode: photos chosen, not uploaded yet
    const [progress, setProgress] = useState(""); // e.g. "Uploading photos 2/3..."
    const { user } = useAuth();
    const canManage = canManageProperties(user?.role);

    // Edit mode: load the property once and put it in the form
    useEffect(() => {
        if (!isEdit) return;
        const load = async () => {
            try {
                const res = await apiFetch(`/properties/${id}`);
                if (res.status === 404 || res.status === 400) {
                    setNotFound(true);
                } else if (!res.ok) {
                    throw new Error("Failed to load property");
                } else {
                    const data: Property = await res.json();
                    setValues(toFormValues(data));
                    setLoadedImages(data.property_images ?? []);
                }
            } catch {
                setErrors({ general: "We couldn't load this property. Try again in a moment." });
            }
            setLoading(false);
        };
        load();
    }, [id, isEdit]);

    // Controlled inputs: every keystroke updates `values`, React re-renders the input.
    const setField = (name: FieldName, value: string) => {
        setValues((prev) => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault(); // stop the browser from reloading the page
        const clientErrors = validate(values);
        setErrors(clientErrors);
        if (Object.keys(clientErrors).length > 0) return;

        setSaving(true);
        try {
            const res = await apiFetch(isEdit ? `/properties/${id}` : "/properties", {
                method: isEdit ? "PATCH" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(toPayload(values)),
            });
            if (res.status === 400) {
                const data = await res.json();
                setErrors(errorsFromBackend(data.message));
                return;
            }
            if (res.status === 403) {
                setErrors({ general: "Your role can't change properties." });
                return;
            }
            if (res.status === 404) {
                setNotFound(true);
                return;
            }
            if (!res.ok) throw new Error("Save failed");
            const saved: Property = await res.json();

            // Create mode: now we have the id, so we can upload the photos.
            // One request per file, in the chosen order -> the first one becomes the cover.
            let failed = 0;
            if (!isEdit) {
                for (let i = 0; i < newPhotos.length; i++) {
                    setProgress(`Uploading photos ${i + 1}/${newPhotos.length}...`);
                    const { image } = await uploadPhoto(saved.id, newPhotos[i].file);
                    if (!image) failed++; // keep going: one bad photo should not block the others
                }
            }

            if (failed > 0) {
                // The property exists anyway, so we still open it and explain what is missing.
                const photoWord = failed === 1 ? "1 photo" : `${failed} photos`;
                toast.error(`Property saved, ${photoWord} could not be uploaded. You can add ${failed === 1 ? "it" : "them"} from Edit.`, { position: "top-right", duration: 8000 });
            } else {
                toast.success(isEdit ? "Property updated" : "Property created", { position: "top-right" });
            }
            navigate(`/properties/${saved.id}`);
        } catch {
            setErrors({ general: "The server did not answer. Your changes were not saved." });
        } finally {
            setSaving(false);
            setProgress("");
        }
    };

    // Staff who type /properties/new in the address bar: no form for them.
    // (Even if they forced it, the backend would answer 403.)
    if (!canManage) {
        return (
            <div className="p-8 flex flex-col gap-4 max-w-xl">
                <ViewOnlyBanner />
                <Link to="/properties" className="text-sm font-semibold text-blue-600 hover:text-blue-700">Back to properties</Link>
            </div>
        );
    }
    if (loading) {
        return (
            <div className="p-8">
                <div className="bg-white rounded-2xl border border-slate-200 p-8 flex flex-col items-center gap-3">
                    <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />
                    <p className="text-sm text-slate-500">Loading property...</p>
                </div>
            </div>
        );
    }
    if (notFound) {
        return (
            <div className="p-8">
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center flex flex-col items-center gap-3">
                    <h2 className="text-lg font-extrabold text-slate-900">This property isn't available</h2>
                    <p className="text-sm text-slate-600 max-w-sm">It belongs to another agency, or it doesn't exist.</p>
                    <Link to="/properties" className="text-sm font-semibold text-blue-600 hover:text-blue-700">Back to properties</Link>
                </div>
            </div>
        );
    }

    const backTo = isEdit ? `/properties/${id}` : "/properties";

    return (
        <div className="p-8 flex flex-col gap-6">
            <p className="text-sm text-slate-500">
                <Link to="/properties" className="hover:text-slate-900">Properties</Link> / {isEdit ? "Edit" : "New"}
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
                {isEdit ? "Edit property" : "Add property"}
            </h1>

            {/* noValidate: we show our own messages instead of the browser bubbles */}
            <form onSubmit={handleSubmit} noValidate className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col gap-5 max-w-3xl">
                {errors.general && (
                    <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.general}</p>
                )}

                <Field label="Title *" error={errors.title}>
                    <input className={inputClass(!!errors.title)} value={values.title} onChange={(e) => setField("title", e.target.value)} />
                </Field>

                <div className="grid gap-5 sm:grid-cols-3">
                    <Field label="Price (MAD) *" error={errors.price}>
                        <input type="number" min="0" className={inputClass(!!errors.price)} value={values.price} onChange={(e) => setField("price", e.target.value)} />
                    </Field>
                    <Field label="Listing type *" error={errors.listing_type}>
                        <select className={inputClass(!!errors.listing_type)} value={values.listing_type} onChange={(e) => setField("listing_type", e.target.value)}>
                            {LISTING_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                        </select>
                    </Field>
                    <Field label="Property type *" error={errors.property_type}>
                        <select className={`${inputClass(!!errors.property_type)} capitalize`} value={values.property_type} onChange={(e) => setField("property_type", e.target.value)}>
                            {PROPERTY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                        </select>
                    </Field>
                </div>

                <div className="grid gap-5 sm:grid-cols-3">
                    <Field label="City *" error={errors.city}>
                        <input className={inputClass(!!errors.city)} value={values.city} onChange={(e) => setField("city", e.target.value)} />
                    </Field>
                    <Field label="Country *" error={errors.country}>
                        <input className={inputClass(!!errors.country)} value={values.country} onChange={(e) => setField("country", e.target.value)} />
                    </Field>
                    <Field label="Address" error={errors.address}>
                        <input className={inputClass(!!errors.address)} value={values.address} onChange={(e) => setField("address", e.target.value)} />
                    </Field>
                </div>

                <div className="grid gap-5 sm:grid-cols-3">
                    <Field label="Bedrooms" error={errors.bedrooms}>
                        <input type="number" min="0" step="1" className={inputClass(!!errors.bedrooms)} value={values.bedrooms} onChange={(e) => setField("bedrooms", e.target.value)} />
                    </Field>
                    <Field label="Bathrooms" error={errors.bathrooms}>
                        <input type="number" min="0" step="1" className={inputClass(!!errors.bathrooms)} value={values.bathrooms} onChange={(e) => setField("bathrooms", e.target.value)} />
                    </Field>
                    <Field label="Area (m²)" error={errors.area}>
                        <input type="number" min="0" className={inputClass(!!errors.area)} value={values.area} onChange={(e) => setField("area", e.target.value)} />
                    </Field>
                </div>

                <Field label="Description" error={errors.description}>
                    <textarea rows={5} className={inputClass(!!errors.description)} value={values.description} onChange={(e) => setField("description", e.target.value)} />
                </Field>

                {/* Create mode only: on the edit page, PropertyImages (below the form) handles photos */}
                {!isEdit && <PhotoPicker photos={newPhotos} onChange={setNewPhotos} disabled={saving} />}

                <div className="flex gap-3">
                    <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                        {saving ? progress || "Saving..." : isEdit ? "Save changes" : "Create property"}
                    </button>
                    <Link to={backTo} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                        Cancel
                    </Link>
                </div>
            </form>

            {/* Edit mode: photos are saved right away, with their own requests */}
            {isEdit && <PropertyImages propertyId={id} initialImages={loadedImages} />}
        </div>
    );
};
