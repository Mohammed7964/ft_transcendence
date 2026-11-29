import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { apiFetch } from "../../lib/api";
import { IMAGE_TYPES, MAX_IMAGES, MAX_IMAGE_SIZE, imageSrc, type PropertyImage } from "./property";

// Photos section of the edit page.
// Photos are saved right away (their own requests), not with the "Save changes" button.

// A file chosen in the file input, not uploaded yet
type Pending = { file: File; preview: string };

// Quick check before sending. Returns an error message, or null if the file is ok.
// (The backend checks again, with the real bytes of the file.)
const checkFile = (file: File): string | null => {
    if (!IMAGE_TYPES.includes(file.type)) return `${file.name}: only JPG, PNG or WEBP`;
    if (file.size > MAX_IMAGE_SIZE) return `${file.name}: bigger than 5 MB`;
    return null;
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

export const PropertyImages = ({ propertyId, initialImages }: { propertyId: string; initialImages: PropertyImage[] }) => {
    const [images, setImages] = useState(initialImages); // already on the server, cover first
    const [pending, setPending] = useState<Pending[]>([]);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    // URL.createObjectURL() makes a temporary "blob:" URL to preview a local file.
    // The browser keeps the file in memory until we revoke the URL, so we keep
    // the list here and free them all when the page is left.
    const previewUrls = useRef<string[]>([]);
    useEffect(() => {
        const urls = previewUrls.current; // same array for the whole life of the component
        return () => urls.forEach((url) => URL.revokeObjectURL(url));
    }, []);

    const handleSelect = (e: ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = ""; // so choosing the same file again still triggers onChange
        let room = MAX_IMAGES - images.length - pending.length;
        const problems: string[] = [];
        const accepted: Pending[] = [];
        for (const file of files) {
            const problem = checkFile(file);
            if (problem) {
                problems.push(problem);
            } else if (room <= 0) {
                problems.push(`${file.name}: max ${MAX_IMAGES} photos per property`);
            } else {
                const preview = URL.createObjectURL(file);
                previewUrls.current.push(preview);
                accepted.push({ file, preview });
                room--;
            }
        }
        setError(problems.join(" · "));
        setPending((prev) => [...prev, ...accepted]);
    };

    const removePending = (item: Pending) => {
        URL.revokeObjectURL(item.preview);
        setPending((prev) => prev.filter((p) => p !== item));
    };

    // Upload the chosen files one by one (the backend takes one file per request)
    const uploadAll = async () => {
        setBusy(true);
        setError("");
        for (const item of pending) {
            const body = new FormData();
            body.append("file", item.file); // field name expected by FileInterceptor('file')
            try {
                // No Content-Type header: the browser sets multipart/form-data + boundary itself
                const res = await apiFetch(`/properties/${propertyId}/images`, { method: "POST", body });
                if (!res.ok) {
                    setError(`${item.file.name}: ${await readError(res)}`);
                    break; // stop at the first error, the rest stays in the list
                }
                const saved: PropertyImage = await res.json();
                setImages((prev) => [...prev, saved]);
                removePending(item);
            } catch {
                setError("The server did not answer. Try again.");
                break;
            }
        }
        setBusy(false);
    };

    const deleteImage = async (image: PropertyImage) => {
        setBusy(true);
        setError("");
        try {
            const res = await apiFetch(`/properties/${propertyId}/images/${image.id}`, { method: "DELETE" });
            if (!res.ok) throw new Error("Delete failed");
            // The backend renumbers the images; we do the same here so the next one becomes the cover
            setImages((prev) => prev.filter((i) => i.id !== image.id).map((img, index) => ({ ...img, display_order: index })));
        } catch {
            setError("Couldn't delete the photo. Try again.");
        }
        setBusy(false);
    };

    const full = images.length + pending.length >= MAX_IMAGES;

    return (
        <section className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col gap-4 max-w-3xl">
            <div>
                <h2 className="text-lg font-extrabold text-slate-900">Photos</h2>
                <p className="text-sm text-slate-500">
                    {images.length}/{MAX_IMAGES} · JPG, PNG or WEBP, 5 MB max · The first photo is the cover · Saved right away
                </p>
            </div>

            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {images.map((image, index) => (
                    <div key={image.id} className="relative h-28 overflow-hidden rounded-xl bg-slate-100">
                        <img src={imageSrc(image)} alt={`Photo ${index + 1}`} className="h-full w-full object-cover" />
                        {index === 0 && (
                            <span className="absolute top-2 left-2 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-900">Cover</span>
                        )}
                        <button type="button" onClick={() => deleteImage(image)} disabled={busy} className="absolute top-2 right-2 rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold text-red-700 hover:bg-white disabled:opacity-50">
                            Delete
                        </button>
                    </div>
                ))}
                {pending.map((item) => (
                    <div key={item.preview} className="relative h-28 overflow-hidden rounded-xl border-2 border-dashed border-blue-300 bg-slate-50">
                        <img src={item.preview} alt={item.file.name} className="h-full w-full object-cover opacity-70" />
                        <span className="absolute bottom-2 left-2 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-blue-700">Not uploaded</span>
                        <button type="button" onClick={() => removePending(item)} disabled={busy} className="absolute top-2 right-2 rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-50">
                            Remove
                        </button>
                    </div>
                ))}
            </div>

            <div className="flex flex-wrap gap-3">
                {/* The real <input type="file"> is invisible; the label around it looks like a button */}
                <label className={`rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-900 ${full || busy ? "opacity-50" : "cursor-pointer hover:bg-slate-50"}`}>
                    Choose photos
                    <input type="file" accept=".jpg,.jpeg,.png,.webp" multiple disabled={full || busy} onChange={handleSelect} className="hidden" />
                </label>
                {pending.length > 0 && (
                    <button type="button" onClick={uploadAll} disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                        {busy ? "Uploading..." : `Upload ${pending.length} photo${pending.length > 1 ? "s" : ""}`}
                    </button>
                )}
            </div>
        </section>
    );
};
