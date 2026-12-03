import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { apiFetch } from "../../lib/api";
import toast from "react-hot-toast";
import { ImagePlus, Trash2, Upload, X } from "lucide-react";
import { MAX_IMAGES, imagePath, pickPhotos, uploadFile, type PendingPhoto, type PropertyImage, type UploadState } from "./property";
import { useAuth } from "../../auth/AuthContext";
import { UploadProgress } from "./UploadProgress";
import { SecureImage } from "./SecureImage";
import { btnPrimaryClass, btnSecondaryClass, cardClass, cardNoteClass, cardTitleClass, errorBoxClass } from "./ui";

// Photos section of the edit page (the create page uses PhotoPicker).
// Photos are saved right away (their own requests), not with the "Save changes" button.
// The checks and the upload request live in property.ts (shared with PhotoPicker).

export const PropertyImages = ({ propertyId, initialImages }: { propertyId: string; initialImages: PropertyImage[] }) => {
    const [images, setImages] = useState(initialImages); // already on the server, cover first
    const [pending, setPending] = useState<PendingPhoto[]>([]);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [upload, setUpload] = useState<UploadState | null>(null); // the % bar, null when not uploading
    const { accessToken } = useAuth(); // sent in the upload request (XMLHttpRequest, see property.ts)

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
        const { accepted, problems } = pickPhotos(files, MAX_IMAGES - images.length - pending.length);
        accepted.forEach((item) => previewUrls.current.push(item.preview));
        setError(problems.join(" · "));
        setPending((prev) => [...prev, ...accepted]);
    };

    const removePending = (item: PendingPhoto) => {
        URL.revokeObjectURL(item.preview);
        setPending((prev) => prev.filter((p) => p !== item));
    };

    // Upload the chosen files one by one (the backend takes one file per request)
    const uploadAll = async () => {
        setBusy(true);
        setError("");
        let uploaded = 0; // only used for the success toast
        const files = [...pending]; // `pending` changes while we upload, so we copy it first
        for (let i = 0; i < files.length; i++) {
            const item = files[i];
            const onProgress = (percent: number) => setUpload({ current: i + 1, total: files.length, fileName: item.file.name, percent });
            onProgress(0);
            const { image, error } = await uploadFile(propertyId, item.file, accessToken, onProgress);
            if (!image) {
                setError(error ?? "Upload failed");
                break; // stop at the first error (or expired session), the rest stays in the list
            }
            setImages((prev) => [...prev, image]);
            removePending(item);
            uploaded++;
        }
        if (uploaded > 0) {
            toast.success(uploaded === 1 ? "Photo uploaded" : `${uploaded} photos uploaded`, { position: "top-right" });
        }
        setUpload(null);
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
            toast.success("Photo deleted", { position: "top-right" });
        } catch {
            setError("Couldn't delete the photo. Try again.");
        }
        setBusy(false);
    };

    const full = images.length + pending.length >= MAX_IMAGES;

    return (
        <section className={`${cardClass} flex flex-col gap-4`}>
            <div>
                <h2 className={cardTitleClass}>Photos</h2>
                <p className={cardNoteClass}>
                    {images.length}/{MAX_IMAGES} · JPG, PNG or WEBP, 5 MB max · The first photo is the cover · Saved right away
                </p>
            </div>

            {error && <p role="alert" className={errorBoxClass}>{error}</p>}
            {upload && <UploadProgress state={upload} />}

            {images.length + pending.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {images.map((image, index) => (
                        <div key={image.id} className="relative h-28 overflow-hidden rounded-xl bg-slate-100">
                            <SecureImage src={imagePath(image)} alt={`Photo ${index + 1}`} className="h-full w-full object-cover" />
                            {index === 0 && (
                                <span className="absolute top-2 left-2 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 shadow-sm">Cover</span>
                            )}
                            <button type="button" onClick={() => deleteImage(image)} disabled={busy} title="Delete photo" aria-label="Delete photo" className="absolute top-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-red-600 shadow-sm transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60">
                                <Trash2 size={14} />
                            </button>
                        </div>
                    ))}
                    {pending.map((item) => (
                        <div key={item.preview} className="relative h-28 overflow-hidden rounded-xl border-2 border-dashed border-blue-300 bg-slate-50">
                            <SecureImage src={item.preview} alt={item.file.name} className="h-full w-full object-cover opacity-70" />
                            <span className="absolute bottom-2 left-2 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-blue-600 shadow-sm">Not uploaded</span>
                            <button type="button" onClick={() => removePending(item)} disabled={busy} title="Remove" aria-label="Remove photo" className="absolute top-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-slate-600 shadow-sm transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-60">
                                <X size={14} />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row">
                {/* The real <input type="file"> is invisible (sr-only, still reachable with Tab);
                    the label around it looks like a button and shows a ring when the input has focus */}
                <label className={`${btnSecondaryClass} ${full || busy ? "cursor-not-allowed opacity-60" : "cursor-pointer"} focus-within:ring-2 focus-within:ring-blue-600/40`}>
                    <ImagePlus size={16} />
                    Choose photos
                    <input type="file" accept=".jpg,.jpeg,.png,.webp" multiple disabled={full || busy} onChange={handleSelect} className="sr-only" />
                </label>
                {pending.length > 0 && (
                    <button type="button" onClick={uploadAll} disabled={busy} className={btnPrimaryClass}>
                        <Upload size={16} />
                        {upload ? `Uploading ${upload.current}/${upload.total}...` : busy ? "Please wait..." : `Upload ${pending.length} photo${pending.length > 1 ? "s" : ""}`}
                    </button>
                )}
            </div>
        </section>
    );
};
