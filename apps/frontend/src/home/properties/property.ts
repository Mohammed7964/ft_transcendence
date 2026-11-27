
export type Property = {
    id: string;
    title: string;
    description: string | null;
    property_type: string;
    listing_type: string;
    price: string;
    country: string;
    city: string;
    address: string | null;
    bedrooms: number | null;
    bathrooms: number | null;
    area: string | null;
    status: string;
    created_at: string;
    updated_at: string;
};


export const statusStyle: Record<string, string> = {
    available: "bg-green-100 text-green-800",
    reserved: "bg-amber-100 text-amber-800",
    sold: "bg-slate-100 text-slate-800",
    rented: "bg-slate-100 text-slate-800",
    hidden: "bg-gray-100 text-gray-800",
};

// Same lists as the backend DTO (@IsIn). If you add a type, add it in both places.
export const PROPERTY_TYPES = ["apartment", "villa", "house", "riad", "land", "office"];
export const LISTING_TYPES = [
    { value: "sale", label: "For sale" },
    { value: "rent", label: "For rent" },
];

// Roles allowed to create / edit / archive / upload. Same list as @ROLES('owner', 'moderator')
// on the backend. Hiding buttons is only for UX: the backend guard is the real protection.
export const canManageProperties = (role: string | undefined) =>
    role === "owner" || role === "moderator";
