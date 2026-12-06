import { apiFetch } from "../../lib/api";


export type PropertyImage = {
    id: string;
    property_id: string;
    image_url: string;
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
    property_images?: PropertyImage[];
};


export const statusStyle: Record<string, string> = {
    available: "bg-green-50 text-green-600",
    reserved: "bg-amber-50 text-amber-600",
    sold: "bg-blue-50 text-blue-600",
    rented: "bg-indigo-50 text-indigo-600",
    hidden: "bg-slate-100 text-slate-500",
};

export const PROPERTY_TYPES = ["apartment", "villa", "house", "riad", "land", "office"];
export const LISTING_TYPES = [
    { value: "sale", label: "For sale" },
    { value: "rent", label: "For rent" },
];

export const canManageProperties = (role: string | undefined) =>
    role === "owner" || role === "moderator";

export const restoreProperty = async (id: string): Promise<Property | null> => {
    const res = await apiFetch(`/properties/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "available" }),
    });
    return res.ok ? res.json() : null;
};

export const imagePath = (image: PropertyImage) => `/properties/${image.property_id}/images/${image.id}/file`;

export const MAX_IMAGES = 10;
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export type PendingPhoto = { file: File; preview: string };

const checkFile = (file: File): string | null => {
    if (!IMAGE_TYPES.includes(file.type)) return `${file.name}: only JPG, PNG or WEBP`;
    if (file.size > MAX_IMAGE_SIZE) return `${file.name}: bigger than 5 MB`;
    return null;
};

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

const readError = async (res: Response) => {
    const fallback = res.status === 413 ? "file too large" : "Upload failed";
    try {
        const data = await res.json();
        return Array.isArray(data.message) ? data.message[0] : data.message ?? fallback;
    } catch {
        return fallback;
    }
};

export const SESSION_EXPIRED = "Your session expired. Please log in again, then add the photos.";

export type UploadResult = { image?: PropertyImage; error?: string; expired?: boolean };

export const uploadFile = async (propertyId: string, file: File): Promise<UploadResult> => {
    const body = new FormData();
    body.append("file", file);
    try {
        const res = await apiFetch(`/properties/${propertyId}/images`, { method: "POST", body });
        if (res.status === 401) return { error: SESSION_EXPIRED, expired: true };
        if (!res.ok) return { error: `${file.name}: ${await readError(res)}` };
        return { image: await res.json() };
    } catch {
        return { error: "The server did not answer. Try again." };
    }
};
