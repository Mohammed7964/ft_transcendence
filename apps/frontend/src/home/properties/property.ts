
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
