import { API_URL, apiFetch, refreshAccessToken } from "../../lib/api";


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

export const isPdf = (file: PropertyImage) => file.image_url.toLowerCase().endsWith(".pdf");

const fileObjectUrl = async (path: string) => {
    try {
        const res = await apiFetch(path);
        if (!res.ok) return null;
        return URL.createObjectURL(await res.blob());
    } catch {
        return null;
    }
};

export const downloadFile = async (path: string, fileName: string) => {
    const url = await fileObjectUrl(path);
    if (!url) return false;
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    return true;
};

export const openFile = async (path: string) => {
    const tab = window.open("", "_blank");
    const url = await fileObjectUrl(path);
    if (!url) {
        tab?.close();
        return false;
    }
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
};

export const MAX_IMAGES = 10;
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PDFS = 3;
export const MAX_PDF_SIZE = 10 * 1024 * 1024;

export const checkPdf = (file: File): string | null => {
    if (file.type !== "application/pdf") return `${file.name}: only PDF files`;
    if (file.size > MAX_PDF_SIZE) return `${file.name}: bigger than 10 MB`;
    return null;
};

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

const readError = (text: string, status: number) => {
    const fallback = status === 413 ? "file too large" : "Upload failed";
    try {
        const data = JSON.parse(text);
        return Array.isArray(data.message) ? data.message[0] : data.message ?? fallback;
    } catch {
        return fallback;
    }
};

const postWithProgress = (path: string, body: FormData, token: string | null, onProgress: (percent: number) => void) =>
    new Promise<{ status: number; text: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${API_URL}${path}`);
        xhr.withCredentials = true;
        if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText });
        xhr.onerror = () => reject(new Error("network error"));
        xhr.send(body);
    });

export const SESSION_EXPIRED = "Your session expired. Please log in again, then add the photos.";

export type UploadResult = { image?: PropertyImage; error?: string; expired?: boolean };

export const uploadFile = async (propertyId: string, file: File, token: string | null, onProgress: (percent: number) => void = () => {}): Promise<UploadResult> => {
    const body = new FormData();
    body.append("file", file);
    const path = `/properties/${propertyId}/images`;
    try {
        let res = await postWithProgress(path, body, token, onProgress);
        if (res.status === 401) {
            const newToken = await refreshAccessToken();
            if (!newToken) return { error: SESSION_EXPIRED, expired: true };
            onProgress(0);
            res = await postWithProgress(path, body, newToken, onProgress);
            if (res.status === 401) return { error: SESSION_EXPIRED, expired: true };
        }
        if (res.status < 200 || res.status >= 300) return { error: `${file.name}: ${readError(res.text, res.status)}` };
        return { image: JSON.parse(res.text) };
    } catch {
        return { error: "The server did not answer. Try again." };
    }
};

export type UploadState = { current: number; total: number; fileName: string; percent: number };
