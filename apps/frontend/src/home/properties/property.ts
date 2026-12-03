import { API_URL, apiFetch, refreshAccessToken } from "../../lib/api";


// One row of the property_images table. display_order 0 = the cover.
export type PropertyImage = {
    id: string;
    property_id: string;
    image_url: string; // file name on the server disk ("<uuid>.png" or "<uuid>.pdf"); never used as a URL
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

// Protected backend path of a photo or PDF (needs the token, so show it with <SecureImage>, not <img>).
export const imagePath = (image: PropertyImage) => `/properties/${image.property_id}/images/${image.id}/file`;

// PDFs (brochure, floor plan) are saved in the same table as photos.
// The backend names them "<uuid>.pdf", so the end of the name tells us the type.
export const isPdf = (file: PropertyImage) => file.image_url.toLowerCase().endsWith(".pdf");

// Download a protected file with the token, as a blob, and give it a local "blob:" URL.
// Returns null if it failed. The caller must URL.revokeObjectURL() it when done.
const fileObjectUrl = async (path: string) => {
    try {
        const res = await apiFetch(path);
        if (!res.ok) return null;
        return URL.createObjectURL(await res.blob());
    } catch {
        return null;
    }
};

// Save a protected file on the user's computer (the "Download" button). Returns false if it failed.
export const downloadFile = async (path: string, fileName: string) => {
    const url = await fileObjectUrl(path);
    if (!url) return false;
    const link = document.createElement("a"); // a hidden <a download> that we click by code
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    return true;
};

// Show a protected PDF in a new tab (the browser's PDF viewer = the preview).
// The tab is opened right away, inside the click, otherwise the browser blocks it as a pop-up.
export const openFile = async (path: string) => {
    const tab = window.open("", "_blank");
    const url = await fileObjectUrl(path);
    if (!url) {
        tab?.close();
        return false;
    }
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000); // the tab has loaded it by then
    return true;
};

// Same limits as the backend (property-images.service.ts). Checked here first for a quick message.
export const MAX_IMAGES = 10;
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PDFS = 3;
export const MAX_PDF_SIZE = 10 * 1024 * 1024; // 10 MB

// Quick check of a PDF before sending. Returns an error message, or null if ok.
// (The backend checks again: the file must really start with "%PDF-".)
export const checkPdf = (file: File): string | null => {
    if (file.type !== "application/pdf") return `${file.name}: only PDF files`;
    if (file.size > MAX_PDF_SIZE) return `${file.name}: bigger than 10 MB`;
    return null;
};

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

// Backend errors look like { message: "..." } or { message: ["..."] }.
// A proxy in front of the backend (nginx) answers with an HTML page instead:
// then we use the status code to still say something useful.
const readError = (text: string, status: number) => {
    const fallback = status === 413 ? "file too large" : "Upload failed";
    try {
        const data = JSON.parse(text);
        return Array.isArray(data.message) ? data.message[0] : data.message ?? fallback;
    } catch {
        return fallback;
    }
};

// Send ONE multipart request with XMLHttpRequest instead of fetch().
// Why: fetch() can't tell us how much of the file is sent yet, XMLHttpRequest can
// (xhr.upload.onprogress). That's what drives the % bar.
// Like apiFetch, it sends the Bearer token and the cookies (withCredentials).
const postWithProgress = (path: string, body: FormData, token: string | null, onProgress: (percent: number) => void) =>
    new Promise<{ status: number; text: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${API_URL}${path}`);
        xhr.withCredentials = true;
        if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        // No Content-Type header: the browser sets multipart/form-data + boundary itself
        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText });
        xhr.onerror = () => reject(new Error("network error"));
        xhr.send(body);
    });

export const SESSION_EXPIRED = "Your session expired. Please log in again, then add the photos.";

// What uploadFile returns: the saved image, or an error message.
// expired = true when the login is over (the caller should stop uploading the next files).
export type UploadResult = { image?: PropertyImage; error?: string; expired?: boolean };

// Upload ONE file, a photo or a PDF (the backend takes one file per request), with progress in %.
// `token` comes from useAuth(). Never throws.
export const uploadFile = async (propertyId: string, file: File, token: string | null, onProgress: (percent: number) => void = () => {}): Promise<UploadResult> => {
    const body = new FormData();
    body.append("file", file); // field name expected by FileInterceptor('file')
    const path = `/properties/${propertyId}/images`;
    try {
        let res = await postWithProgress(path, body, token, onProgress);
        if (res.status === 401) {
            // The access token lives 15 min: ask for a new one ONCE and try again.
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

// State of the upload bar: "Uploading photos 2/3 · photo.jpg · 45%"
export type UploadState = { current: number; total: number; fileName: string; percent: number };
