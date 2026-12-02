import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { apiFetch } from "../../lib/api";

// Shows a photo that needs a login.
// <img src="http://backend/..."> can't send our Bearer token, so the backend would answer 401.
// Instead: 1) apiFetch(src) sends the request WITH the token,
//          2) we read the answer as a blob (the raw bytes of the image),
//          3) URL.createObjectURL(blob) gives a local "blob:" URL that <img> can show,
//          4) we revoke that URL when the photo changes or the component disappears (frees memory).
// `src` can also be a "blob:" URL already (a local preview in the forms): it is shown as is.

type Props = {
    src: string; // backend path, e.g. "/properties/<id>/images/<imageId>/file", or a "blob:" URL
    alt: string;
    className?: string;
};

export const SecureImage = ({ src, alt, className = "" }: Props) => {
    const isLocal = src.startsWith("blob:");
    // We remember for WHICH src the result is, so an old result is never shown for a new src.
    const [result, setResult] = useState<{ src: string; url?: string; failed?: boolean } | null>(null);

    useEffect(() => {
        if (isLocal) return; // nothing to download
        let objectUrl: string | null = null;
        let cancelled = false; // true when src changed or the component is gone
        const load = async () => {
            try {
                const res = await apiFetch(src);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const blob = await res.blob();
                if (cancelled) return;
                objectUrl = URL.createObjectURL(blob);
                setResult({ src, url: objectUrl });
            } catch {
                if (!cancelled) setResult({ src, failed: true });
            }
        };
        load();
        return () => {
            cancelled = true;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [src, isLocal]);

    if (isLocal) return <img src={src} alt={alt} className={className} />;

    const current = result?.src === src ? result : null;
    if (current?.url) return <img src={current.url} alt={alt} className={className} />;
    if (current?.failed) {
        return (
            <div role="img" aria-label={`${alt} (could not load)`} className={`${className} grid place-items-center bg-slate-100 text-slate-400`}>
                <ImageOff size={20} />
            </div>
        );
    }
    // Still loading: a grey box that pulses
    return <div aria-label={`Loading ${alt}`} className={`${className} animate-pulse bg-slate-200`} />;
};
