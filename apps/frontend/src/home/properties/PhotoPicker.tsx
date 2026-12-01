import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { MAX_IMAGES, pickPhotos, type PendingPhoto } from "./property";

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
                <h2 className="text-sm font-semibold text-slate-700">Photos</h2>
                <p className="text-xs text-slate-500">
                    {photos.length}/{MAX_IMAGES} · JPG, PNG or WEBP, 5 MB max · The first photo is the cover · Uploaded when you create the property
                </p>
            </div>

            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

            {photos.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {photos.map((item, index) => (
                        <div key={item.preview} className="relative h-28 overflow-hidden rounded-xl bg-slate-100">
                            <img src={item.preview} alt={item.file.name} className="h-full w-full object-cover" />
                            {index === 0 && (
                                <span className="absolute top-2 left-2 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-900">Cover</span>
                            )}
                            <button type="button" onClick={() => remove(item)} disabled={disabled} className="absolute top-2 right-2 rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-50">
                                Remove
                            </button>
                        </div>
                    ))}
                </div>
            )}

            <div>
                {/* The real <input type="file"> is invisible; the label around it looks like a button */}
                <label className={`inline-block rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-900 ${full || disabled ? "opacity-50" : "cursor-pointer hover:bg-slate-50"}`}>
                    Choose photos
                    <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={full || disabled} onChange={handleSelect} className="hidden" />
                </label>
            </div>
        </section>
    );
};
