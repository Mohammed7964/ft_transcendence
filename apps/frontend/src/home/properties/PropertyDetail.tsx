import { useParams, Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";
import { canManageProperties, imagePath, isPdf, restoreProperty, statusStyle, type Property, type PropertyImage } from "./property";
import { ConfirmModal } from "./ConfirmModal";
import { useAuth } from "../../auth/AuthContext";
import { ViewOnlyBanner } from "./ViewOnlyBanner";
import { Spinner } from "../../organization/componenets/Spinner";
import { StateCard } from "./StateCard";
import { SecureImage } from "./SecureImage";
import { DocumentList } from "./PropertyDocuments";
import { Archive, ArrowLeft, Building2, MapPin, Pencil, RotateCcw } from "lucide-react";
import { backLinkClass, badgeClass, btnDangerClass, btnPrimaryClass, btnSecondaryClass, cardClass, cardTitleClass, pageClass, pageInnerClass, titleClass } from "./ui";

// Box dyal state (loading / 404 / error), b7al list
const StateBox = ({ title, text }: { title: string; text: string }) => (
    <div className={pageClass}>
        <div className={pageInnerClass}>
            <StateCard icon={<Building2 size={30} />} title={title} text={text}>
                <Link to="/properties" className={btnSecondaryClass}>
                    <ArrowLeft size={16} />
                    Back to properties
                </Link>
            </StateCard>
        </div>
    </div>
);

// Wa7d mn "Key facts" (label sghir + value kbira)
const Fact = ({ label, value }: { label: string; value: string }) => (
    <div className="rounded-2xl bg-slate-50 p-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</p>
        <p className="mt-2 text-xl font-bold text-slate-900">{value}</p>
    </div>
);

// Wa7d mn "All details" (label limen, value lisr)
const Detail = ({ label, value }: { label: string; value: string }) => (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-2.5 text-sm">
        <dt className="text-slate-500">{label}</dt>
        <dd className="text-right font-semibold text-slate-900 capitalize">{value}</dd>
    </div>
);

// Big photo + small thumbnails; clicking a thumbnail shows it big.
const Gallery = ({ images, title }: { images: PropertyImage[]; title: string }) => {
    const [selected, setSelected] = useState(0); // index of the big photo (0 = cover)
    if (images.length === 0) return null;
    const big = images[Math.min(selected, images.length - 1)];
    return (
        <section className="flex flex-col gap-3">
            <div className="h-56 overflow-hidden rounded-2xl bg-slate-200 shadow-sm sm:h-80 sm:rounded-3xl">
                <SecureImage src={imagePath(big)} alt={title} className="h-full w-full object-cover" />
            </div>
            {images.length > 1 && (
                <div className="flex gap-2 overflow-x-auto">
                    {images.map((image, index) => (
                        <button key={image.id} onClick={() => setSelected(index)} aria-label={`Show photo ${index + 1}`} aria-pressed={index === selected} className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 transition-colors ${index === selected ? "border-blue-600" : "border-transparent hover:border-slate-300"}`}>
                            <SecureImage src={imagePath(image)} alt={`Photo ${index + 1}`} className="h-full w-full object-cover" />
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
            <div className={pageClass}>
                <div className={pageInnerClass}>
                    <Spinner />
                </div>
            </div>
        );
    }
    if (notFound) {
        return <StateBox title="This property isn't available" text="It doesn't exist, or it belongs to another agency." />;
    }
    if (error || !property) {
        return <StateBox title="We couldn't load this property" text="The server did not answer. Try again in a moment." />;
    }

    // 7sab sghir: price l m² (ghir ila area kayna)
    const price = Number(property.price);
    const pricePerM2 = property.area ? Math.round(price / Number(property.area)) : null;

    return (
        <div className={pageClass}>
            <div className={`${pageInnerClass} flex flex-col gap-6`}>
                <Link to="/properties" className={`${backLinkClass} self-start`}>
                    <ArrowLeft size={16} />
                    Back to properties
                </Link>

                {!canManage && <ViewOnlyBanner />}
                {property.status === "hidden" && (
                    <p className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-sm">
                        <Archive size={16} className="mt-0.5 shrink-0 text-slate-400" />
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
                <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap gap-2">
                        <span className={`${badgeClass} capitalize ${statusStyle[property.status]}`}>
                            {property.status}
                        </span>
                        <span className={`${badgeClass} bg-slate-100 text-slate-600`}>
                            {property.listing_type === "sale" ? "For sale" : "For rent"}
                        </span>
                        <span className={`${badgeClass} bg-slate-100 text-slate-600 capitalize`}>
                            {property.property_type}
                        </span>
                    </div>
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                            <h1 className={`${titleClass} wrap-break-word`}>{property.title}</h1>
                            <p className="mt-1 flex items-start gap-1.5 text-sm text-slate-500">
                                <MapPin size={15} className="mt-0.5 shrink-0 text-slate-400" />
                                <span>{property.address && `${property.address}, `}{property.city}, {property.country}</span>
                            </p>
                        </div>
                        {/* hidden (not disabled) for staff */}
                        {canManage && (
                            <div className="flex shrink-0 flex-wrap gap-2">
                                <Link to={`/properties/${property.id}/edit`} className={btnSecondaryClass}>
                                    <Pencil size={15} />
                                    Edit
                                </Link>
                                {property.status === "hidden" ? (
                                    <button onClick={handleRestore} disabled={busy} className={btnPrimaryClass}>
                                        <RotateCcw size={15} />
                                        Restore
                                    </button>
                                ) : (
                                    <button onClick={() => setConfirmOpen(true)} className={btnDangerClass}>
                                        <Archive size={15} />
                                        Archive
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* property_images has photos AND PDFs: photos go to the gallery, PDFs to "Documents" */}
                <Gallery images={(property.property_images ?? []).filter((f) => !isPdf(f))} title={property.title} />

                {/* Body: 2 colonnes (main + aside) */}
                <div className="grid items-start gap-6 lg:grid-cols-3">
                    <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
                        {/* Key facts */}
                        <section className={cardClass}>
                            <h2 className={`${cardTitleClass} mb-4`}>Key facts</h2>
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                <Fact label="Bedrooms" value={property.bedrooms !== null ? String(property.bedrooms) : "—"} />
                                <Fact label="Bathrooms" value={property.bathrooms !== null ? String(property.bathrooms) : "—"} />
                                <Fact label="Area" value={property.area ? `${Number(property.area)} m²` : "—"} />
                                <Fact label="Price per m²" value={pricePerM2 ? `${pricePerM2.toLocaleString("en-US")} MAD` : "—"} />
                            </div>
                        </section>

                        {/* Description (ghir ila kayna) */}
                        {property.description && (
                            <section className={cardClass}>
                                <h2 className={`${cardTitleClass} mb-3`}>Description</h2>
                                <p className="max-w-prose text-sm leading-relaxed text-slate-600 wrap-break-word">{property.description}</p>
                            </section>
                        )}

                        {/* Documents (PDF): everyone of the agency can open / download them */}
                        {property.property_images?.some(isPdf) && (
                            <section className={cardClass}>
                                <h2 className={`${cardTitleClass} mb-3`}>Documents</h2>
                                <DocumentList documents={property.property_images.filter(isPdf)} />
                            </section>
                        )}

                        {/* All details */}
                        <section className={cardClass}>
                            <h2 className={`${cardTitleClass} mb-2`}>All details</h2>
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
                    <aside className={cardClass}>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Price</p>
                        <p className="mt-2 text-3xl font-bold text-slate-900">
                            {price.toLocaleString("en-US")} MAD
                            {property.listing_type === "rent" && <span className="text-base font-semibold text-slate-500"> / month</span>}
                        </p>
                    </aside>
                </div>
            </div>
        </div>
    );
};
