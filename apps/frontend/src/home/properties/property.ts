import { apiFetch } from "../../lib/api";


// One row of the property_images table. display_order 0 = the cover.
export type PropertyImage = {
    id: string;
    property_id: string;
    image_url: string; // file name on the server disk; the browser never uses it directly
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


// Badge colours: same soft tones as the CRM status chips (leadUtils.statusColors)
export const statusStyle: Record<string, string> = {
    available: "bg-green-50 text-green-600",
    reserved: "bg-amber-50 text-amber-600",
    sold: "bg-blue-50 text-blue-600",
    rented: "bg-indigo-50 text-indigo-600",
    hidden: "bg-slate-100 text-slate-500",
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

// Protected backend path of a photo (needs the token, so show it with <SecureImage>, not <img>).
export const imagePath = (image: PropertyImage) => `/properties/${image.property_id}/images/${image.id}/file`;

// Same limits as the backend (property-images.service.ts). Checked here first for a quick message.
export const MAX_IMAGES = 10;
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// A file chosen in the file input, not uploaded yet
export type PendingPhoto = { file: File; preview: string };

// Quick check before sending. Returns an error message, or null if the file is ok.
// (The backend checks again, with the real bytes of the file.)
const checkFile = (file: File): string | null => {
    if (!IMAGE_TYPES.includes(file.type)) return `${file.name}: only JPG, PNG or WEBP`;
    if (file.size > MAX_IMAGE_SIZE) return `${file.name}: bigger than 5 MB`;
    return null;
};

// Check the chosen files and make a preview URL for the good ones.
// `room` = how many photos can still be added (10 max per property).
// Used by PropertyImages (edit page) and PhotoPicker (create page).
export const pickPhotos = (files: File[], room: number) => {
    const accepted: PendingPhoto[] = [];
    const problems: string[] = [];
    for (const file of files) {
        const problem = checkFile(file);
        if (problem) {
            problems.push(problem);
        } else if (accepted.length >= room) {
            problems.push(`${file.name}: max ${MAX_IMAGES} photos per property`);
        } else {
            accepted.push({ file, preview: URL.createObjectURL(file) });
        }
    }
    return { accepted, problems };
};

// Backend errors look like { message: "..." } or { message: ["..."] }
const readError = async (res: Response) => {
    try {
        const data = await res.json();
        return Array.isArray(data.message) ? data.message[0] : data.message;
    } catch {
        return "Upload failed";
    }
};

// Upload ONE file (the backend takes one file per request).
// Returns the saved image, or an error message. Never throws.
export const uploadPhoto = async (propertyId: string, file: File): Promise<{ image?: PropertyImage; error?: string }> => {
    const body = new FormData();
    body.append("file", file); // field name expected by FileInterceptor('file')
    try {
        // No Content-Type header: the browser sets multipart/form-data + boundary itself
        const res = await apiFetch(`/properties/${propertyId}/images`, { method: "POST", body });
        if (!res.ok) return { error: `${file.name}: ${await readError(res)}` };
        return { image: await res.json() };
    } catch {
        return { error: "The server did not answer. Try again." };
    }
};
