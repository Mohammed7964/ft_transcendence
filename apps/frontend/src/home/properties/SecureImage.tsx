import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { apiFetch } from "../../lib/api";

type Props = {
    src: string;
    alt: string;
    className?: string;
};

export const SecureImage = ({ src, alt, className = "" }: Props) => {
    const isLocal = src.startsWith("blob:");
    const [result, setResult] = useState<{ src: string; url?: string; failed?: boolean } | null>(null);

    useEffect(() => {
        if (isLocal) return;
        let objectUrl: string | null = null;
        let cancelled = false;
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
    return <div aria-label={`Loading ${alt}`} className={`${className} animate-pulse bg-slate-200`} />;
};
