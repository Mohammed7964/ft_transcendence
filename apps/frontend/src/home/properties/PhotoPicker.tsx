import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { ImagePlus, X } from "lucide-react";
import { MAX_IMAGES, pickPhotos, type PendingPhoto } from "./property";
import { btnSecondaryClass, errorBoxClass } from "./ui";
import { SecureImage } from "./SecureImage";

// Photos section of the CREATE page.
// The property has no id yet, so nothing is uploaded here: we only keep the
// chosen files (with a preview). PropertyForm uploads them after the POST.
// The list lives in PropertyForm (`photos` / `onChange`) because the submit needs it.

type Props = {
    photos: PendingPhoto[];
    onChange: (photos: PendingPhoto[]) => void;
    disabled: boolean;
};

export const PhotoPicker = ({ photos, onChange, disabled }: Props) => {
    const [error, setError] = useState("");

    // Every preview URL we create, so we can free them all when the page is left
    // (same idea as in PropertyImages: URL.revokeObjectURL is like free()).
    const previewUrls = useRef<string[]>([]);
    useEffect(() => {
        const urls = previewUrls.current;
        return () => urls.forEach((url) => URL.revokeObjectURL(url));
    }, []);

    const handleSelect = (e: ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = ""; // so choosing the same file again still triggers onChange
        const { accepted, problems } = pickPhotos(files, MAX_IMAGES - photos.length);
        accepted.forEach((item) => previewUrls.current.push(item.preview));
        setError(problems.join(" · "));
        onChange([...photos, ...accepted]); // new files go at the end, the order is kept
    };

    const remove = (item: PendingPhoto) => {
        URL.revokeObjectURL(item.preview);
        onChange(photos.filter((p) => p !== item));
    };

    const full = photos.length >= MAX_IMAGES;

    return (
        <section className="flex flex-col gap-3">
            <div>
                <h2 className="text-sm font-medium text-slate-700">Photos</h2>
                <p className="mt-1 text-xs text-slate-500">
                    {photos.length}/{MAX_IMAGES} · JPG, PNG or WEBP, 5 MB max · The first photo is the cover · Uploaded when you create the property
                </p>
            </div>

            {error && <p role="alert" className={errorBoxClass}>{error}</p>}

            {photos.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {photos.map((item, index) => (
                        <div key={item.preview} className="relative h-28 overflow-hidden rounded-xl bg-slate-100">
                            <SecureImage src={item.preview} alt={item.file.name} className="h-full w-full object-cover" />
                            {index === 0 && (
                                <span className="absolute top-2 left-2 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 shadow-sm">Cover</span>
                            )}
                            <button type="button" onClick={() => remove(item)} disabled={disabled} title="Remove" aria-label="Remove photo" className="absolute top-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-slate-600 shadow-sm transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-60">
                                <X size={14} />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            <div>
                {/* The real <input type="file"> is invisible (sr-only, still reachable with Tab);
                    the label around it looks like a button and shows a ring when the input has focus */}
                <label className={`${btnSecondaryClass} ${full || disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"} focus-within:ring-2 focus-within:ring-blue-600/40`}>
                    <ImagePlus size={16} />
                    Choose photos
                    <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={full || disabled} onChange={handleSelect} className="sr-only" />
                </label>
            </div>
        </section>
    );
};
