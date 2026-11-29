// Small "Are you sure?" dialog. The parent decides when to show it (open)
// and what happens on confirm / cancel.
type ConfirmModalProps = {
    open: boolean;
    title: string;
    text: string;
    confirmLabel: string;
    busy: boolean; // true while the request runs: buttons are disabled
    onConfirm: () => void;
    onCancel: () => void;
};

export const ConfirmModal = ({ open, title, text, confirmLabel, busy, onConfirm, onCancel }: ConfirmModalProps) => {
    if (!open) return null;
    return (
        // Dark full-screen background; clicking it = cancel
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onCancel}>
            {/* stopPropagation: a click inside the box must not reach the background */}
            <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl flex flex-col gap-4" onClick={(e) => e.stopPropagation()}>
                <h2 className="text-lg font-extrabold text-slate-900">{title}</h2>
                <p className="text-sm text-slate-600">{text}</p>
                <div className="flex justify-end gap-3">
                    <button onClick={onCancel} disabled={busy} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
                        Cancel
                    </button>
                    <button onClick={onConfirm} disabled={busy} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                        {busy ? "Please wait..." : confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
};
