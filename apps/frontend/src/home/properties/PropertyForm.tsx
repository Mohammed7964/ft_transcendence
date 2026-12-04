import { useEffect, useState } from "react";
import type { FocusEvent, FormEvent, ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { apiFetch } from "../../lib/api";
import { canManageProperties, isPdf, LISTING_TYPES, PROPERTY_TYPES, uploadFile, type PendingPhoto, type Property, type PropertyImage, type UploadState } from "./property";
import { PropertyImages } from "./PropertyImages";
import { PropertyDocuments } from "./PropertyDocuments";
import { PhotoPicker } from "./PhotoPicker";
import { useAuth } from "../../auth/AuthContext";
import { UploadProgress } from "./UploadProgress";
import { ViewOnlyBanner } from "./ViewOnlyBanner";
import { MOROCCAN_CITIES } from "./moroccanCities";
import { Spinner } from "../../organization/componenets/Spinner";
import { StateCard } from "./StateCard";
import { ArrowLeft, Building2 } from "lucide-react";
import { backLinkClass, btnPrimaryClass, btnSecondaryClass, cardClass, cardNoteClass, cardTitleClass, errorBoxClass, fieldErrorClass, inputClass, labelClass, pageClass, pageInnerClass, pageNarrowClass, subtitleClass, titleClass } from "./ui";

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
// One message per field, plus "general" for errors that belong to no field,
// plus "conflict" when someone else changed the property meanwhile (409).
type FormErrors = Partial<Record<FieldName | "general" | "conflict", string>>;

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

// Same limits as the backend DTO (create-property.dto.ts), which match the DB columns.
const MAX_TITLE = 255;
const MAX_ADDRESS = 255;
const MAX_DESCRIPTION = 5000;
const MAX_PRICE = 999999999999; // Decimal(14, 2)
const MAX_AREA = 99999999; // Decimal(10, 2)
const MAX_ROOMS = 100;

// "1500.5" -> 1, "1500" -> 0: the DB keeps 2 decimals for price and area
const decimals = (text: string) => (text.split(".")[1] ?? "").length;

// Client-side checks, one rule per field. They are only for a nicer UX:
// the backend DTO checks everything again (never trust the browser).
const validate = (v: FormValues): FormErrors => {
    const errors: FormErrors = {};
    if (!v.title.trim()) errors.title = "Title is required";
    else if (v.title.trim().length > MAX_TITLE) errors.title = `Title must be ${MAX_TITLE} characters max`;
    if (!v.city.trim()) errors.city = "City is required";
    else if (!MOROCCAN_CITIES.includes(v.city)) errors.city = "Choose a city from the list";
    if (!v.country.trim()) errors.country = "Country is required";
    if (!PROPERTY_TYPES.includes(v.property_type)) errors.property_type = "Choose a property type";
    if (!LISTING_TYPES.some((t) => t.value === v.listing_type)) errors.listing_type = "Choose sale or rent";
    if (v.price === "") errors.price = "Price is required";
    else if (Number(v.price) <= 0) errors.price = "Price must be more than 0";
    else if (Number(v.price) > MAX_PRICE) errors.price = "Price is too big";
    else if (decimals(v.price) > 2) errors.price = "Price can have 2 decimals max";
    if (v.area !== "") {
        if (Number(v.area) <= 0) errors.area = "Area must be more than 0";
        else if (Number(v.area) > MAX_AREA) errors.area = "Area is too big";
        else if (decimals(v.area) > 2) errors.area = "Area can have 2 decimals max";
    }
    for (const field of ["bedrooms", "bathrooms"] as const) {
        const n = Number(v[field]);
        if (v[field] !== "" && (!Number.isInteger(n) || n < 0 || n > MAX_ROOMS))
            errors[field] = `Must be a whole number from 0 to ${MAX_ROOMS}`;
    }
    if (v.address.trim().length > MAX_ADDRESS) errors.address = `Address must be ${MAX_ADDRESS} characters max`;
    if (v.description.trim().length > MAX_DESCRIPTION) errors.description = `Description must be ${MAX_DESCRIPTION} characters max`;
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

// Label + input + error message under it
const Field = ({ label, error, children }: { label: string; error?: string; children: ReactNode }) => (
    <label className="block min-w-0">
        <span className={labelClass}>{label}</span>
        {children}
        {error && <span role="alert" className={`block ${fieldErrorClass}`}>{error}</span>}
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
    const [upload, setUpload] = useState<UploadState | null>(null); // the % bar, null when not uploading
    // updated_at of the version shown in the form. Sent back on save: if someone else
    // saved or archived the property meanwhile, the backend answers 409 instead of erasing their work.
    const [loadedVersion, setLoadedVersion] = useState("");
    const [reloadKey, setReloadKey] = useState(0); // +1 = load the property again ("Reload" button)
    const { user, accessToken } = useAuth(); // the token is sent with each photo (XMLHttpRequest)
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
                    setLoadedVersion(data.updated_at);
                    setLoadedImages(data.property_images ?? []);
                    setErrors({});
                }
            } catch {
                setErrors({ general: "We couldn't load this property. Try again in a moment." });
            }
            setLoading(false);
        };
        load();
    }, [id, isEdit, reloadKey]);

    // Controlled inputs: every keystroke updates `values`, React re-renders the input.
    // The old message of THIS field goes away as soon as the user changes it
    // (it is checked again when the user leaves the field, see handleBlur).
    const setField = (name: FieldName, value: string) => {
        setValues((prev) => ({ ...prev, [name]: value }));
        setErrors((prev) => ({ ...prev, [name]: undefined }));
    };

    // The user leaves a field (Tab or click elsewhere): check only that field.
    // One handler on the <form>: React's onBlur bubbles up from every input,
    // and e.target.name tells which field it was (each input has a name="...").
    const handleBlur = (e: FocusEvent<HTMLFormElement>) => {
        const name = (e.target as Element).getAttribute("name") ?? ""; // the element that lost focus
        if (!FIELD_NAMES.includes(name)) return; // buttons, file inputs...
        const field = name as FieldName;
        setErrors((prev) => ({ ...prev, [field]: validate(values)[field] }));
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
                body: JSON.stringify(isEdit ? { ...toPayload(values), expected_updated_at: loadedVersion } : toPayload(values)),
            });
            if (res.status === 409) {
                // Another user saved (or archived) this property after we opened the form
                const data = await res.json();
                setErrors({ conflict: data.message });
                return;
            }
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
            let expired = false;
            if (!isEdit) {
                for (let i = 0; i < newPhotos.length; i++) {
                    const file = newPhotos[i].file;
                    const onProgress = (percent: number) => setUpload({ current: i + 1, total: newPhotos.length, fileName: file.name, percent });
                    onProgress(0);
                    const result = await uploadFile(saved.id, file, accessToken, onProgress);
                    if (result.expired) {
                        // Logged out: the next files would fail too, so stop here
                        expired = true;
                        failed = newPhotos.length - i;
                        break;
                    }
                    if (!result.image) failed++; // keep going: one bad photo should not block the others
                }
            }

            if (expired) {
                toast.error(`Property saved, but your session expired: ${failed} photo(s) not uploaded. Log in again and add them from Edit.`, { position: "top-right", duration: 10000 });
            } else if (failed > 0) {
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
            setUpload(null);
        }
    };

    // Staff who type /properties/new in the address bar: no form for them.
    // (Even if they forced it, the backend would answer 403.)
    if (!canManage) {
        return (
            <div className={pageClass}>
                <div className={`${pageNarrowClass} flex flex-col items-start gap-4`}>
                    <ViewOnlyBanner />
                    <Link to="/properties" className={backLinkClass}>
                        <ArrowLeft size={16} />
                        Back to properties
                    </Link>
                </div>
            </div>
        );
    }
    if (loading) {
        return (
            <div className={pageClass}>
                <div className={pageInnerClass}>
                    <Spinner />
                </div>
            </div>
        );
    }
    if (notFound) {
        return (
            <div className={pageClass}>
                <div className={pageInnerClass}>
                    <StateCard icon={<Building2 size={30} />} title="This property isn't available" text="It belongs to another agency, or it doesn't exist.">
                        <Link to="/properties" className={btnSecondaryClass}>
                            <ArrowLeft size={16} />
                            Back to properties
                        </Link>
                    </StateCard>
                </div>
            </div>
        );
    }

    const backTo = isEdit ? `/properties/${id}` : "/properties";

    return (
        <div className={pageClass}>
          <div className={`${pageNarrowClass} flex flex-col gap-6`}>
            <Link to={backTo} className={`${backLinkClass} self-start`}>
                <ArrowLeft size={16} />
                {isEdit ? "Back to property" : "Back to properties"}
            </Link>
            <div>
                <h1 className={titleClass}>
                    {isEdit ? "Edit property" : "Add property"}
                </h1>
                <p className={subtitleClass}>
                    {isEdit ? "Update the details of this listing." : "Fill in the details of the new listing. Fields with * are required."}
                </p>
            </div>

            {/* noValidate: we show our own messages instead of the browser bubbles */}
            <form onSubmit={handleSubmit} onBlur={handleBlur} noValidate className={`${cardClass} flex flex-col gap-5`}>
                <div>
                    <h2 className={cardTitleClass}>Listing details</h2>
                    <p className={cardNoteClass}>Shown to your team, to clients and to the assistant.</p>
                </div>

                {errors.general && (
                    <p role="alert" className={errorBoxClass}>{errors.general}</p>
                )}
                {errors.conflict && (
                    <div role="alert" className={`${errorBoxClass} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
                        <span>{errors.conflict}</span>
                        {/* Loads the new version: what was typed here is replaced */}
                        <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={`${btnSecondaryClass} shrink-0`}>
                            Reload
                        </button>
                    </div>
                )}

                <Field label="Title *" error={errors.title}>
                    <input name="title" maxLength={MAX_TITLE} aria-invalid={!!errors.title} className={inputClass(!!errors.title)} value={values.title} onChange={(e) => setField("title", e.target.value)} />
                </Field>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                    <Field label="Price (MAD) *" error={errors.price}>
                        <input name="price" type="number" min="0" max={MAX_PRICE} step="0.01" aria-invalid={!!errors.price} className={inputClass(!!errors.price)} value={values.price} onChange={(e) => setField("price", e.target.value)} />
                    </Field>
                    <Field label="Listing type *" error={errors.listing_type}>
                        <select name="listing_type" className={inputClass(!!errors.listing_type)} value={values.listing_type} onChange={(e) => setField("listing_type", e.target.value)}>
                            {LISTING_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                        </select>
                    </Field>
                    <Field label="Property type *" error={errors.property_type}>
                        <select name="property_type" className={`${inputClass(!!errors.property_type)} capitalize`} value={values.property_type} onChange={(e) => setField("property_type", e.target.value)}>
                            {PROPERTY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                        </select>
                    </Field>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                    <Field label="City *" error={errors.city}>
                        {/* Only cities from the fixed list (the backend refuses the others) */}
                        <select name="city" aria-invalid={!!errors.city} className={inputClass(!!errors.city)} value={values.city} onChange={(e) => setField("city", e.target.value)}>
                            <option value="">Choose a city</option>
                            {/* Edit of an old property whose city is not in the list (e.g. "Tanja"):
                                show it so the user sees it, but it can't be chosen again */}
                            {values.city !== "" && !MOROCCAN_CITIES.includes(values.city) && (
                                <option value={values.city} disabled>{values.city} (not in the list)</option>
                            )}
                            {MOROCCAN_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                    </Field>
                    <Field label="Country" error={errors.country}>
                        {/* Fixed: the app is for Moroccan agencies */}
                        <input readOnly name="country" className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500 focus:outline-none" value={values.country} />
                    </Field>
                    <Field label="Address" error={errors.address}>
                        <input name="address" maxLength={MAX_ADDRESS} aria-invalid={!!errors.address} className={inputClass(!!errors.address)} value={values.address} onChange={(e) => setField("address", e.target.value)} />
                    </Field>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                    <Field label="Bedrooms" error={errors.bedrooms}>
                        <input name="bedrooms" type="number" min="0" max={MAX_ROOMS} step="1" aria-invalid={!!errors.bedrooms} className={inputClass(!!errors.bedrooms)} value={values.bedrooms} onChange={(e) => setField("bedrooms", e.target.value)} />
                    </Field>
                    <Field label="Bathrooms" error={errors.bathrooms}>
                        <input name="bathrooms" type="number" min="0" max={MAX_ROOMS} step="1" aria-invalid={!!errors.bathrooms} className={inputClass(!!errors.bathrooms)} value={values.bathrooms} onChange={(e) => setField("bathrooms", e.target.value)} />
                    </Field>
                    <Field label="Area (m²)" error={errors.area}>
                        <input name="area" type="number" min="0" max={MAX_AREA} step="0.01" aria-invalid={!!errors.area} className={inputClass(!!errors.area)} value={values.area} onChange={(e) => setField("area", e.target.value)} />
                    </Field>
                </div>

                <Field label="Description" error={errors.description}>
                    <textarea name="description" rows={5} maxLength={MAX_DESCRIPTION} aria-invalid={!!errors.description} className={`${inputClass(!!errors.description)} resize-y`} value={values.description} onChange={(e) => setField("description", e.target.value)} />
                </Field>

                {/* Create mode only: on the edit page, PropertyImages (below the form) handles photos */}
                {!isEdit && <PhotoPicker photos={newPhotos} onChange={setNewPhotos} disabled={saving} />}
                {upload && <UploadProgress state={upload} />}

                <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row">
                    <button type="submit" disabled={saving} className={btnPrimaryClass}>
                        {saving ? (upload ? `Uploading ${upload.current}/${upload.total}...` : "Saving...") : isEdit ? "Save changes" : "Create property"}
                    </button>
                    <Link to={backTo} className={btnSecondaryClass}>
                        Cancel
                    </Link>
                </div>
            </form>

            {/* Edit mode: photos and PDFs are saved right away, with their own requests.
                loadedImages has both; the file name tells them apart (isPdf). */}
            {isEdit && <PropertyImages propertyId={id} initialImages={loadedImages.filter((f) => !isPdf(f))} />}
            {isEdit && <PropertyDocuments propertyId={id} initialDocuments={loadedImages.filter(isPdf)} />}
          </div>
        </div>
    );
};
