import { useEffect, useRef } from "react";
import { btnSecondaryClass } from "./ui";

type ConfirmModalProps = {
    open: boolean;
    title: string;
    text: string;
    confirmLabel: string;
    busy: boolean;
    onConfirm: () => void;
    onCancel: () => void;
};

export const ConfirmModal = ({ open, title, text, confirmLabel, busy, onConfirm, onCancel }: ConfirmModalProps) => {
    const cancelRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (open) cancelRef.current?.focus();
    }, [open]);
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !busy) onCancel();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, busy, onCancel]);

    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 sm:p-4" onClick={onCancel}>
            <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text" className="w-full max-w-md rounded-2xl bg-white p-4 shadow-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
                <h2 id="confirm-title" className="text-lg font-bold text-slate-900">{title}</h2>
                <p id="confirm-text" className="mt-1 text-sm text-slate-600">{text}</p>
                <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                    <button ref={cancelRef} onClick={onCancel} disabled={busy} className={btnSecondaryClass}>
                        Cancel
                    </button>
                    <button
                        onClick={onConfirm}
                        disabled={busy}
                        className="rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {busy ? "Please wait..." : confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
};
