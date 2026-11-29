import { API_URL, apiFetch } from "../../lib/api";


// One row of the property_images table. display_order 0 = the cover.
export type PropertyImage = {
    id: string;
    image_url: string; // path on the backend, e.g. "/properties/images/file/<uuid>.jpg"
    display_order: number;
};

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
    // The list sends only the cover, the detail page sends all images (cover first)
    property_images?: PropertyImage[];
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

// Restore an archived property. Returns the updated property, or null if it failed.
export const restoreProperty = async (id: string): Promise<Property | null> => {
    const res = await apiFetch(`/properties/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "available" }),
    });
    return res.ok ? res.json() : null;
};

// image_url is a path on the backend: add the backend address in front for <img src>.
export const imageSrc = (image: PropertyImage) => `${API_URL}${image.image_url}`;

// Same limits as the backend (property-images.service.ts). Checked here first for a quick message.
export const MAX_IMAGES = 10;
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
