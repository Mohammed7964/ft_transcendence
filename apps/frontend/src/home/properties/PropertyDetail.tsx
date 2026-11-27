import { useParams, Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";
import { canManageProperties, imageSrc, restoreProperty, statusStyle, type Property, type PropertyImage } from "./property";
import { ConfirmModal } from "./ConfirmModal";
import { useAuth } from "../../auth/AuthContext";
import { ViewOnlyBanner } from "./ViewOnlyBanner";

// Box dyal state (loading / 404 / error), b7al list
const StateBox = ({ title, text }: { title: string; text: string }) => (
    <div className="p-8">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center flex flex-col items-center gap-3">
            <h2 className="text-lg font-extrabold text-slate-900">{title}</h2>
            <p className="text-sm text-slate-600 max-w-sm">{text}</p>
            <Link to="/properties" className="text-sm font-semibold text-blue-600 hover:text-blue-700">
                Back to properties
            </Link>
        </div>
    </div>
);

// Wa7d mn "Key facts" (label sghir + value kbira)
const Fact = ({ label, value }: { label: string; value: string }) => (
    <div className="rounded-xl bg-slate-50 p-4">
        <p className="text-xs text-slate-500">{label}</p>
        <p className="mt-1 text-xl font-extrabold text-slate-900">{value}</p>
    </div>
);

// Wa7d mn "All details" (label limen, value lisr)
const Detail = ({ label, value }: { label: string; value: string }) => (
    <div className="flex justify-between border-b border-slate-100 py-3 text-sm">
        <dt className="text-slate-500">{label}</dt>
        <dd className="font-semibold text-slate-900 capitalize">{value}</dd>
    </div>
);

// Big photo + small thumbnails; clicking a thumbnail shows it big.
const Gallery = ({ images, title }: { images: PropertyImage[]; title: string }) => {
    const [selected, setSelected] = useState(0); // index of the big photo (0 = cover)
    if (images.length === 0) return null;
    const big = images[Math.min(selected, images.length - 1)];
    return (
        <section className="flex flex-col gap-3">
            <div className="h-80 overflow-hidden rounded-2xl bg-slate-200">
                <img src={imageSrc(big)} alt={title} className="h-full w-full object-cover" />
            </div>
            {images.length > 1 && (
                <div className="flex gap-2 overflow-x-auto">
                    {images.map((image, index) => (
                        <button key={image.id} onClick={() => setSelected(index)} className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 ${index === selected ? "border-blue-600" : "border-transparent"}`}>
                            <img src={imageSrc(image)} alt={`Photo ${index + 1}`} className="h-full w-full object-cover" />
                        </button>
                    ))}
                </div>
            )}
        </section>
    );
};

export const PropertyDetail = () => {
    const { id } = useParams();
    const [property, setProperty] = useState<Property | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [notFound, setNotfound] = useState(false);
    const { user } = useAuth();
    const canManage = canManageProperties(user?.role); // owner / moderator
    const navigate = useNavigate();
    const [confirmOpen, setConfirmOpen] = useState(false); // archive modal
    const [busy, setBusy] = useState(false); // archive / restore request running

    useEffect(() => {
        const load = async () => {
            try {
                const res = await apiFetch(`/properties/${id}`);
                if (res.status === 404 || res.status === 400) {
                    setNotfound(true);
                    setLoading(false);
                    return;
                }
                if (!res.ok) {
                    throw new Error("Failed to load property");
                }
                const data = await res.json();
                setProperty(data);
            } catch {
                setError(true);
            }
            setLoading(false);
        };
        load();
    }, [id]);

    // Archive = DELETE /properties/:id. The backend only sets status to "hidden",
    // nothing is really deleted, so it can be restored later.
    const handleArchive = async () => {
        setBusy(true);
        try {
            const res = await apiFetch(`/properties/${id}`, { method: "DELETE" });
            if (!res.ok) throw new Error("Archive failed");
            toast.success("Property archived", { position: "top-right" });
            navigate("/properties");
        } catch {
            toast.error("Couldn't archive the property. Try again.", { position: "top-right" });
            setBusy(false);
            setConfirmOpen(false);
        }
    };

    const handleRestore = async () => {
        if (!id) return;
        setBusy(true);
        const restored = await restoreProperty(id).catch(() => null); // network error -> null
        if (restored) {
            setProperty(restored); // show the new status without reloading the page
            toast.success("Property restored", { position: "top-right" });
        } else {
            toast.error("Couldn't restore the property. Try again.", { position: "top-right" });
        }
        setBusy(false);
    };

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
        return <StateBox title="This property isn't available" text="It was archived, or it belongs to another agency." />;
    }
    if (error || !property) {
        return <StateBox title="We couldn't load this property" text="The server did not answer. Try again in a moment." />;
    }

    // 7sab sghir: price l m² (ghir ila area kayna)
    const price = Number(property.price);
    const pricePerM2 = property.area ? Math.round(price / Number(property.area)) : null;

    return (
        <div className="p-8 flex flex-col gap-6">
            {/* Breadcrumb */}
            <p className="text-sm text-slate-500">
                <Link to="/properties" className="hover:text-slate-900">Properties</Link> / {property.title}
            </p>

            {!canManage && <ViewOnlyBanner />}
            {property.status === "hidden" && (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                    This property is archived. It is hidden from the list and from clients.
                </p>
            )}

            <ConfirmModal
                open={confirmOpen}
                title="Archive this property?"
                text="It will be hidden from the list and from clients. You can restore it later from the Hidden tab."
                confirmLabel="Archive"
                busy={busy}
                onConfirm={handleArchive}
                onCancel={() => setConfirmOpen(false)}
            />

            {/* Header: badges + title + address */}
            <div className="flex flex-col gap-2">
                <div className="flex flex-wrap gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusStyle[property.status]}`}>
                        {property.status}
                    </span>
                    <span className="rounded-full px-2.5 py-1 text-xs font-semibold bg-slate-100 text-slate-700">
                        {property.listing_type === "sale" ? "For sale" : "For rent"}
                    </span>
                    <span className="rounded-full px-2.5 py-1 text-xs font-semibold bg-slate-100 text-slate-700 capitalize">
                        {property.property_type}
                    </span>
                </div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">{property.title}</h1>
                    {/* hidden (not disabled) for staff */}
                    {canManage && (
                        <div className="flex gap-2">
                            <Link to={`/properties/${property.id}/edit`} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                                Edit
                            </Link>
                            {property.status === "hidden" ? (
                                <button onClick={handleRestore} disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                                    Restore
                                </button>
                            ) : (
                                <button onClick={() => setConfirmOpen(true)} className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">
                                    Archive
                                </button>
                            )}
                        </div>
                    )}
                </div>
                <p className="text-sm text-slate-600">
                    {property.address && `${property.address}, `}{property.city}, {property.country}
                </p>
            </div>

            <Gallery images={property.property_images ?? []} title={property.title} />

            {/* Body: 2 colonnes (main + aside) */}
            <div className="grid gap-6 lg:grid-cols-3 items-start">
                <div className="lg:col-span-2 flex flex-col gap-6">
                    {/* Key facts */}
                    <section className="bg-white rounded-2xl border border-slate-200 p-6">
                        <h2 className="mb-4 text-lg font-extrabold text-slate-900">Key facts</h2>
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                            <Fact label="Bedrooms" value={property.bedrooms !== null ? String(property.bedrooms) : "—"} />
                            <Fact label="Bathrooms" value={property.bathrooms !== null ? String(property.bathrooms) : "—"} />
                            <Fact label="Area" value={property.area ? `${Number(property.area)} m²` : "—"} />
                            <Fact label="Price per m²" value={pricePerM2 ? `${pricePerM2.toLocaleString("en-US")} MAD` : "—"} />
                        </div>
                    </section>

                    {/* Description (ghir ila kayna) */}
                    {property.description && (
                        <section className="bg-white rounded-2xl border border-slate-200 p-6">
                            <h2 className="mb-3 text-lg font-extrabold text-slate-900">Description</h2>
                            <p className="text-sm leading-relaxed text-slate-600 max-w-prose">{property.description}</p>
                        </section>
                    )}

                    {/* All details */}
                    <section className="bg-white rounded-2xl border border-slate-200 p-6">
                        <h2 className="mb-3 text-lg font-extrabold text-slate-900">All details</h2>
                        <dl className="grid gap-x-8 sm:grid-cols-2">
                            <Detail label="Property type" value={property.property_type} />
                            <Detail label="Listing type" value={property.listing_type} />
                            <Detail label="City" value={property.city} />
                            <Detail label="Country" value={property.country} />
                            <Detail label="Created" value={new Date(property.created_at).toLocaleDateString("en-GB")} />
                            <Detail label="Last updated" value={new Date(property.updated_at).toLocaleDateString("en-GB")} />
                        </dl>
                    </section>
                </div>

                {/* Aside: price */}
                <aside className="bg-white rounded-2xl border border-slate-200 p-6">
                    <p className="text-sm text-slate-500">Price</p>
                    <p className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">
                        {price.toLocaleString("en-US")} MAD
                        {property.listing_type === "rent" && <span className="text-base font-semibold text-slate-500"> / month</span>}
                    </p>
                </aside>
            </div>
        </div>
    );
};
