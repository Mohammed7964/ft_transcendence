import { useState, useEffect } from "react";
import { apiFetch } from "../../lib/api";
import { Link } from "react-router-dom";
import { canManageProperties, imagePath, restoreProperty, statusStyle, type Property } from "./property";
import toast from "react-hot-toast";
import { useAuth } from "../../auth/AuthContext";
import { ViewOnlyBanner } from "./ViewOnlyBanner";
import { Spinner } from "../../organization/componenets/Spinner";
import { StateCard } from "./StateCard";
import { SecureImage } from "./SecureImage";
import { AlertCircle, Bath, BedDouble, Building2, ChevronLeft, ChevronRight, Maximize, Plus, SearchX } from "lucide-react";
import { badgeClass, btnPrimaryClass, btnSecondaryClass, cardClass, fieldErrorClass, inputClass, pageClass, pageInnerClass, subtitleClass, titleClass } from "./ui";


// onRestore is only given on the Hidden tab, for owner / moderator
const PropertyCard = ({ p, onRestore }: { p: Property; onRestore?: () => void }) => {
    const cover = p.property_images?.[0]; // the list only sends the cover
    return (
        <article className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:rounded-3xl">
            {/* "place of the pic" */}
            <div className="relative h-48 bg-slate-200">
                {cover && <SecureImage src={imagePath(cover)} alt={p.title} className="h-full w-full object-cover" />}
                <span className={`${badgeClass} absolute top-3 left-3 capitalize ${statusStyle[p.status]}`}>{p.status}</span>
                <span className={`${badgeClass} absolute top-3 right-3 bg-white text-slate-700 shadow-sm`}>
                    {p.listing_type === "sale" ? "For sale" : "For rent"}
                </span>
            </div>

            {/* {body} */}
            <div className="flex flex-1 flex-col gap-1.5 p-4 sm:p-5">
                <p className="text-xl font-bold text-slate-900">{Number(p.price).toLocaleString("en-US")} MAD</p>
                <h2 className="text-sm font-semibold text-slate-900 wrap-break-word">
                    <Link to={`/properties/${p.id}`} className="transition-colors hover:text-blue-600">{p.title}</Link>
                </h2>
                <p className="text-xs text-slate-500">{p.city}</p>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                    {/* bedrooms / bathrooms / area can be null: show them only when they exist */}
                    {p.bedrooms !== null && <span className="inline-flex items-center gap-1"><BedDouble size={14} className="text-slate-400" />{p.bedrooms} beds</span>}
                    {p.bathrooms !== null && <span className="inline-flex items-center gap-1"><Bath size={14} className="text-slate-400" />{p.bathrooms} baths</span>}
                    {p.area && <span className="inline-flex items-center gap-1"><Maximize size={14} className="text-slate-400" />{Number(p.area)} m²</span>}
                </div>
                {/* {footer} */}
                <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <span className="capitalize">{p.property_type}</span>
                    {onRestore && (
                        <button onClick={onRestore} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-700">
                            Restore
                        </button>
                    )}
                </div>
            </div>
        </article>
    );
};

export const Properties = () => {
    const [properties, setProperties] = useState<Property[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [city, setCity] = useState("");
    const [listingType, setListingType] = useState("");
    const [sort, setSort] = useState("newest");
    const [property_type, setProperty_Type] = useState("");
    const [bedrooms, setBedrooms] = useState("")
    const [minPrice, setMinPrice] = useState("");
    const [maxPrice, setMaxPrice] = useState("");
    const [page, setPage] = useState(1);
    const limit = 3;
    const [hasNext, setHasnext] = useState(false);
    const [retry, setRetry] = useState(0);
    const [showHidden, setShowHidden] = useState(false); // "Active" tab or "Hidden" tab
    const { user } = useAuth();
    const canManage = canManageProperties(user?.role); // owner / moderator
    const [cities, setCities] = useState<string[]>([]); // options of the City filter

    // Cities used by MY agency's properties (GET /properties/cities), A -> Z.
    // Loaded once, and again on "Try again". If it fails, the filter just shows "All cities".
    useEffect(() => {
        const loadCities = async () => {
            try {
                const res = await apiFetch("/properties/cities");
                if (res.ok) setCities(await res.json());
            } catch {
                setCities([]);
            }
        };
        loadCities();
    }, [retry]);

    // Min price bigger than max price: no request (the backend would answer 400), a message instead
    const priceError = minPrice !== "" && maxPrice !== "" && Number(minPrice) > Number(maxPrice)
        ? "Min price must be lower than max price" : "";

    useEffect(() => {
        if (priceError) return;
        // Typing "150000" in Min price starts 6 requests. If an old one answers last,
        // it must not replace the newest list: `ignore` becomes true when the filters change.
        let ignore = false;
        const load = async () => {
            try {
                const params = new URLSearchParams();
                if (city) params.set("city", city);
                if (listingType) params.set("listing_type", listingType);
                if (sort) params.set("sort", sort);
                if (property_type) params.set("property_type", property_type);
                if (bedrooms) params.set("bedrooms", bedrooms);
                if (maxPrice) params.set("maxPrice", maxPrice);
                if (minPrice) params.set("minPrice", minPrice);
                // Without status, the backend returns every status except "hidden"
                if (showHidden) params.set("status", "hidden");
                params.set("page", String(page));
                params.set("limit", String(limit));
                const res = await apiFetch(`/properties?${params}`);
                if (!res.ok) throw new Error("Failed to load properties");
                const data = await res.json();
                // Is there a next page? Ask for it only when this page is full.
                let next = false;
                if (data.length === limit) {
                    params.set("page", String(page + 1));
                    const nextRes = await apiFetch(`/properties?${params}`);
                    const nextData = nextRes.ok ? await nextRes.json() : [];
                    next = nextData.length > 0;
                }
                if (ignore) return; // the filters changed meanwhile: a newer request will answer
                setProperties(data);
                setHasnext(next);
                setError(false);
            } catch {
                if (ignore) return;
                setProperties([]);   // remove cards l9dam
                setError(true);
                setHasnext(false);
            }
            setLoading(false);
        };
        load();
        return () => { ignore = true; };
    }, [city, listingType, sort, property_type, bedrooms, maxPrice, minPrice, page, retry, showHidden, priceError])
    const handleRestore = async (id: string) => {
        const restored = await restoreProperty(id).catch(() => null);
        if (restored) {
            toast.success("Property restored", { position: "top-right" });
            setRetry(retry + 1); // reload the list: the restored property leaves the Hidden tab
        } else {
            toast.error("Couldn't restore the property. Try again.", { position: "top-right" });
        }
    };

    const switchTab = (hidden: boolean) => {
        setShowHidden(hidden);
        setPage(1);
    };
    const tabClass = (active: boolean) =>
        `rounded-full px-4 py-2 text-xs font-semibold transition-colors ${active ? "bg-blue-600 text-white" : "border border-slate-200 text-slate-600 hover:bg-slate-50"}`;

    const hasFilters = city !== "" || listingType !== "" || property_type !== "" || bedrooms !== "" || minPrice !== "" || maxPrice !== "";
    return (
        <div className={pageClass}>
            <div className={pageInnerClass}>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h1 className={titleClass}>Properties</h1>
                        <p className={subtitleClass}>All listings of your agency.</p>
                    </div>
                    {/* hidden (not disabled) for staff */}
                    {canManage && (
                        <Link to="/properties/new" className={`${btnPrimaryClass} shrink-0`}>
                            <Plus size={16} />
                            Add property
                        </Link>
                    )}
                </div>

                <div className="mt-8 space-y-6">
                    {!canManage && <ViewOnlyBanner />}

                    {/* Filters card: tabs on top, then the selects (like the CRM leads table) */}
                    <section className={cardClass}>
                        <div className="flex flex-wrap gap-2">
                            <button className={tabClass(!showHidden)} aria-pressed={!showHidden} onClick={() => switchTab(false)}>Active</button>
                            <button className={tabClass(showHidden)} aria-pressed={showHidden} onClick={() => switchTab(true)}>Hidden</button>
                        </div>
                        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <select aria-label="City" className={inputClass()} value={city} onChange={(e) => {setCity(e.target.value); setPage(1);}}>
                                <option value="">All cities</option>
                                {cities.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>

                            <select aria-label="Listing type" className={inputClass()} value={listingType} onChange={(e) => {setListingType(e.target.value); setPage(1);}}>
                                <option value="">All listings</option>
                                <option value="sale">For sale</option>
                                <option value="rent">For rent</option>
                            </select>

                            <select aria-label="Sort" className={inputClass()} value={sort} onChange={(e) => {setSort(e.target.value);setPage(1);}}>
                                <option value="newest">Newest first</option>
                                <option value="price_asc">Price: low to high</option>
                                <option value="price_desc">Price: high to low</option>
                            </select>

                            <select aria-label="Property type" className={inputClass()} value={property_type} onChange={(e) => {setProperty_Type(e.target.value); setPage(1);}}>
                                <option value="">All types</option>
                                <option value="apartment">Apartment</option>
                                <option value="villa">Villa</option>
                                <option value="house">House</option>
                                <option value="riad">Riad</option>
                                <option value="land">Land</option>
                                <option value="office">Office</option>
                            </select>

                            <select aria-label="Bedrooms" className={inputClass()} value={bedrooms} onChange={(e) => {setBedrooms(e.target.value); setPage(1);}}>
                                <option value="">Any</option>
                                <option value="1">1+</option>
                                <option value="2">2+</option>
                                <option value="3">3+</option>
                                <option value="4">4+</option>
                            </select>

                            <input type="number" min="0" placeholder="Min price" aria-label="Min price"
                                    aria-invalid={!!priceError} aria-describedby={priceError ? "price-error" : undefined}
                                    className={inputClass(!!priceError)}
                                    value={minPrice} onChange={(e) => {
                                        if (Number(e.target.value) >= 0) {setMinPrice(e.target.value); setPage(1);}
                                    }}/>
                            <input type="number" min="0" placeholder="Max price" aria-label="Max price"
                                    aria-invalid={!!priceError} aria-describedby={priceError ? "price-error" : undefined}
                                    className={inputClass(!!priceError)}
                                    value={maxPrice} onChange={(e) => {
                                        if (Number(e.target.value) >= 0) {setMaxPrice(e.target.value);setPage(1);}
                                    }}/>
                        </div>
                        {priceError && <p id="price-error" role="alert" className={fieldErrorClass}>{priceError}</p>}
                    </section>

                    {loading && <Spinner />}

                    {!loading && !error && !priceError && properties.length === 0 && hasFilters && (
                        <StateCard icon={<SearchX size={30} />} title="No properties match" text="Try changing or clearing your filters.">
                            <button onClick={() => { setCity(""); setListingType(""); setProperty_Type(""); setBedrooms(""); setMaxPrice(""); setMinPrice(""); setPage(1);}} className={btnPrimaryClass}>
                                Clear all filters
                            </button>
                        </StateCard>
                    )}

                    {!loading && !error && properties.length === 0 && !hasFilters && (
                        <StateCard
                            icon={<Building2 size={30} />}
                            title={showHidden ? "No archived properties" : "No properties yet"}
                            text={showHidden ? "Properties you archive will appear here." : "Add your first listing. Clients and the assistant will see it once it is available."}
                        />
                    )}

                    {error && (
                        <StateCard icon={<AlertCircle size={30} className="text-red-500" />} title="Couldn't load properties" text="The server did not answer. Your listings are safe. Check your connection and try again.">
                            <button onClick={() => setRetry(retry + 1)} className={btnPrimaryClass}>Try again</button>
                        </StateCard>
                    )}

                    {properties.length > 0 && !priceError && (
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
                            {properties.map((p) => (
                                <PropertyCard
                                    key={p.id}
                                    p={p}
                                    onRestore={showHidden && canManage ? () => handleRestore(p.id) : undefined}
                                />
                            ))}
                        </div>
                    )}

                    <div className="flex items-center justify-center gap-3">
                        <button onClick={() => setPage(page - 1)} disabled={page === 1} className={btnSecondaryClass}>
                            <ChevronLeft size={16} />
                            Previous
                        </button>
                        <span className="text-sm font-semibold text-slate-700">Page {page}</span>
                        <button onClick={() => setPage(page + 1)} disabled={!hasNext} className={btnSecondaryClass}>
                            Next
                            <ChevronRight size={16} />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};