import { useState, useEffect } from "react";
import { apiFetch } from "../../lib/api";
import { Link } from "react-router-dom";
import { canManageProperties, imageSrc, restoreProperty, statusStyle, type Property } from "./property";
import toast from "react-hot-toast";
import { useAuth } from "../../auth/AuthContext";
import { ViewOnlyBanner } from "./ViewOnlyBanner";


// onRestore is only given on the Hidden tab, for owner / moderator
const PropertyCard = ({ p, onRestore }: { p: Property; onRestore?: () => void }) => {
    const cover = p.property_images?.[0]; // the list only sends the cover
    return (
        <article className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition flex flex-col">
            {/* "place of the pic" */}
            <div className="relative h-48 bg-slate-200 rounded-t-2xl overflow-hidden">
                {cover && <img src={imageSrc(cover)} alt={p.title} loading="lazy" className="h-full w-full object-cover" />}
                <span className={`absolute top-3 left-3 rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusStyle[p.status]}`}>{p.status}</span>
                <span className="absolute top-3 right-3 rounded-full px-2.5 py-1 text-xs font-semibold bg-white text-slate-900">
                    {p.listing_type === "sale" ? "For sale" : "For rent"}
                </span>
            </div>
        

            {/* {body} */}
            <div className="p-4 flex flex-col gap-2 flex-1">
                <p className="text-lg font-extrabold tracking-tight text-slate-900">{Number(p.price).toLocaleString("en-US")} MAD</p>
                <h2 className="text-[15px] font-semibold text-slate-900">
                    <Link to={`/properties/${p.id}`}>{p.title}</Link>
                </h2>
                <p className="text-[13px] text-slate-500">{p.city}</p>
                <div className="flex gap-4 text-[13px] text-slate-700">
                    {/* bedrooms / bathrooms / area can be null: show them only when they exist */}
                    {p.bedrooms !== null && <span>{p.bedrooms} beds</span>}
                    {p.bathrooms !== null && <span>{p.bathrooms} baths</span>}
                    {p.area && <span>{Number(p.area)} m²</span>}
                </div>
                {/* {footer} */}
                <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>{p.property_type}</span>
                    {onRestore && (
                        <button onClick={onRestore} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">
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

    useEffect(() => {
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
                    if (!res.ok)
                    {
                        throw new Error("Failed to load properties")
                    }
                    const data = await res.json();
                    setProperties(data)
                    if (data.length < limit){
                        setHasnext(false);
                    }else {
                        params.set("page", String(page + 1));
                        const nextRes = await apiFetch(`/properties?${params}`);
                        const nextData = nextRes.ok ? await nextRes.json() : [];
                        setHasnext(nextData.length > 0);
                    }
                    setError(false)
                } catch{
                    setProperties([]);   // remove cards l9dam
                    setError(true);
                    setHasnext(false);
                }
                setLoading(false);
            };
            load();
    }, [city, listingType, sort, property_type, bedrooms, maxPrice, minPrice, page, retry, showHidden])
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
        `rounded-lg px-4 py-2 text-sm font-semibold ${active ? "bg-slate-900 text-white" : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"}`;

    const hasFilters = city !== "" || listingType !== "" || property_type !== "" || bedrooms !== "" || minPrice !== "" || maxPrice !== "";
    return (
        <div className="p-8">
            <p className="text-sm text-slate-500">Dashboard / Properties</p>
            <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
                <div>
                    <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Properties</h1>
                    <p className="text-sm text-slate-600">All listings of your agency.</p>
                </div>
                {/* hidden (not disabled) for staff */}
                {canManage && (
                    <Link to="/properties/new" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
                        Add property
                    </Link>
                )}
            </div>
            {!canManage && <div className="mb-4"><ViewOnlyBanner /></div>}
            <div className="mb-4 flex gap-2">
                <button className={tabClass(!showHidden)} onClick={() => switchTab(false)}>Active</button>
                <button className={tabClass(showHidden)} onClick={() => switchTab(true)}>Hidden</button>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center">
            <select className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900" value={city} onChange={(e) => {setCity(e.target.value); setPage(1);}}>
                <option value="">All cities</option>
                <option value="Marrakech">Marrakech</option>
                <option value="Casablanca">Casablanca</option>
                <option value="Rabat">Rabat</option>
            </select>

            <select className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900" value={listingType} onChange={(e) => {setListingType(e.target.value); setPage(1);}}>
                <option value="">All listings</option>
                <option value="sale">For sale</option>
                <option value="rent">For rent</option>
            </select>

            <select className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900" value={sort} onChange={(e) => {setSort(e.target.value);setPage(1);}}>
                <option value="newest">Newest first</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
            </select>

            <select className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900" value={property_type} onChange={(e) => {setProperty_Type(e.target.value); setPage(1);}}>
                <option value="">All types</option>
                <option value="apartment">Apartment</option>
                <option value="villa">Villa</option>
                <option value="house">House</option>
                <option value="riad">Riad</option>
                <option value="land">Land</option>
                <option value="office">Office</option>
            </select>

            <select className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900" value={bedrooms} onChange={(e) => {setBedrooms(e.target.value); setPage(1);}}>
                <option value="">Any</option>
                <option value="1">1+</option>
                <option value="2">2+</option>
                <option value="3">3+</option>
                <option value="4">4+</option>    
            </select>
            
            <input type="number" placeholder="Min price"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                    value={minPrice} onChange={(e) => {
                        if (Number(e.target.value) >= 0) {setMinPrice(e.target.value); setPage(1);}
                    }}/>
            <input type="number" placeholder="Max price" 
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                    value={maxPrice} onChange={(e) => {
                        if (Number(e.target.value) >= 0) {setMaxPrice(e.target.value);setPage(1);}
                    }}/>
            </div>
            {loading && (
                <div className=" bg-white rounded-2xl border border-slate-200 p-8 flex flex-col items-center gap-3">
                    <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600"/>
                    <p className="text-sm text-slate-500">Loading properties...</p>
                </div>
            )}
            {!loading && !error && properties.length === 0 && hasFilters && (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center flex flex-col items-center gap-3">
                    <h2 className="text-lg font-extrabold text-slate-900">No properties match</h2>
                    <p className="text-sm text-slate-600 max-w-sm">Try changing or clearing your filters.</p>
                    <button onClick={() => { setCity(""); setListingType(""); setProperty_Type(""); setBedrooms(""); setMaxPrice(""); setMinPrice(""); setPage(1);}} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
                        Clear all filters
                    </button>
                </div>
            )}

            {!loading && !error && properties.length === 0 && !hasFilters && (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center flex flex-col items-center gap-3">
                    <h2 className="text-lg font-extrabold text-slate-900">{showHidden ? "No archived properties" : "No properties yet"}</h2>
                    <p className="text-sm text-slate-600 max-w-sm">
                        {showHidden ? "Properties you archive will appear here." : "Add your first listing. Clients and the assistant will see it once it is available."}
                    </p>
                </div>
            )}

            {error && (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center flex flex-col items-center gap-3">
                    <h2 className="text-lg font-extrabold text-slate-900">Couldn't load properties</h2>
                    <p className="text-sm text-slate-600 max-w-sm">The server did not answer. Your listings are safe. Check your connection and try again.</p>
                    <button onClick={() => setRetry(retry + 1)}  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Try again</button>
                </div>
            )}
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {properties.map((p) => (
                    <PropertyCard
                        key={p.id}
                        p={p}
                        onRestore={showHidden && canManage ? () => handleRestore(p.id) : undefined}
                    />
                ))}
            </div>
            <div className="flex items-center justify-center gap-3 mt-6">
                <button onClick={() => setPage(page - 1)} disabled={page === 1} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">Previous</button>
                <span className="text-sm text-slate-600">Page {page}</span>
                <button onClick={() => setPage(page + 1)} disabled={!hasNext} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">Next</button>
            </div>
        </div>
    );
};