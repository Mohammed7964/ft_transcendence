import { useState } from "react";
import type { ChangeEvent } from "react";
import toast from "react-hot-toast";
import { Download, Eye, FilePlus, FileText, Trash2 } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useAuth } from "../../auth/AuthContext";
import { MAX_PDFS, checkPdf, downloadFile, imagePath, openFile, uploadFile, type PropertyImage, type UploadState } from "./property";
import { UploadProgress } from "./UploadProgress";
import { btnSecondaryClass, cardClass, cardNoteClass, cardTitleClass, errorBoxClass } from "./ui";

// PDF files of a property (brochure, floor plan...).
// They live in the same table as the photos; the backend names them "<uuid>.pdf".
// Like photos, they are private: opened / downloaded with the token (see property.ts).

const smallBtnClass = "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60";

// The list itself. Used by the detail page (read only) and by PropertyDocuments (with delete).
export const DocumentList = ({ documents, onDelete, busy = false }: { documents: PropertyImage[]; onDelete?: (doc: PropertyImage) => void; busy?: boolean }) => {
    const open = async (doc: PropertyImage) => {
        if (!(await openFile(imagePath(doc)))) toast.error("Couldn't open the PDF", { position: "top-right" });
    };
    const download = async (doc: PropertyImage, index: number) => {
        if (!(await downloadFile(imagePath(doc), `document-${index + 1}.pdf`))) toast.error("Couldn't download the PDF", { position: "top-right" });
    };

    return (
        <ul className="flex flex-col gap-2">
            {documents.map((doc, index) => (
                <li key={doc.id} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
                    {/* The icon is the "preview" of a PDF; "Open" shows the real file */}
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-red-50 text-red-600">
                        <FileText size={18} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">Document {index + 1} · PDF</span>
                    <button type="button" onClick={() => open(doc)} className={`${smallBtnClass} text-slate-700 hover:bg-white`} title="Open in a new tab">
                        <Eye size={14} /> Open
                    </button>
                    <button type="button" onClick={() => download(doc, index)} className={`${smallBtnClass} text-slate-700 hover:bg-white`} title="Download">
                        <Download size={14} /> Download
                    </button>
                    {onDelete && (
                        <button type="button" onClick={() => onDelete(doc)} disabled={busy} className={`${smallBtnClass} text-red-600 hover:bg-red-50`} title="Delete" aria-label="Delete PDF">
                            <Trash2 size={14} />
                        </button>
                    )}
                </li>
            ))}
        </ul>
    );
};

// Documents section of the EDIT page: add (uploaded right away, with a % bar) and delete.
export const PropertyDocuments = ({ propertyId, initialDocuments }: { propertyId: string; initialDocuments: PropertyImage[] }) => {
    const [documents, setDocuments] = useState(initialDocuments);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [upload, setUpload] = useState<UploadState | null>(null);
    const { accessToken } = useAuth();

    const handleSelect = async (e: ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = ""; // so choosing the same file again still triggers onChange
        // Client-side checks first (type, size, how many): quick message, no request
        const problems = files.map(checkPdf).filter((p): p is string => p !== null);
        if (documents.length + files.length > MAX_PDFS) problems.push(`max ${MAX_PDFS} PDFs per property`);
        if (problems.length > 0) {
            setError(problems.join(" · "));
            return;
        }
        setError("");
        setBusy(true);
        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const onProgress = (percent: number) => setUpload({ current: i + 1, total: files.length, fileName: file.name, percent });
            onProgress(0);
            const { image, error } = await uploadFile(propertyId, file, accessToken, onProgress);
            if (!image) {
                setError(error ?? "Upload failed");
                break;
            }
            setDocuments((prev) => [...prev, image]);
            toast.success(`${file.name} uploaded`, { position: "top-right" });
        }
        setUpload(null);
        setBusy(false);
    };

    const deleteDocument = async (doc: PropertyImage) => {
        setBusy(true);
        setError("");
        try {
            // Same route as photos: the backend deletes the row and the file on disk
            const res = await apiFetch(`/properties/${propertyId}/images/${doc.id}`, { method: "DELETE" });
            if (!res.ok) throw new Error("Delete failed");
            setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
            toast.success("PDF deleted", { position: "top-right" });
        } catch {
            setError("Couldn't delete the PDF. Try again.");
        }
        setBusy(false);
    };

    const full = documents.length >= MAX_PDFS;

    return (
        <section className={`${cardClass} flex flex-col gap-4`}>
            <div>
                <h2 className={cardTitleClass}>Documents</h2>
                <p className={cardNoteClass}>
                    {documents.length}/{MAX_PDFS} · Brochure, floor plan… · PDF only, 10 MB max · Saved right away
                </p>
            </div>

            {error && <p role="alert" className={errorBoxClass}>{error}</p>}
            {upload && <UploadProgress state={upload} what="PDFs" />}
            {documents.length > 0 && <DocumentList documents={documents} onDelete={deleteDocument} busy={busy} />}

            <div>
                {/* Same trick as for photos: sr-only file input (keyboard can reach it) inside a label that looks like a button */}
                <label className={`${btnSecondaryClass} ${full || busy ? "cursor-not-allowed opacity-60" : "cursor-pointer"} focus-within:ring-2 focus-within:ring-blue-600/40`}>
                    <FilePlus size={16} />
                    {upload ? `Uploading ${upload.current}/${upload.total}...` : "Add PDF"}
                    <input type="file" accept="application/pdf,.pdf" multiple disabled={full || busy} onChange={handleSelect} className="sr-only" />
                </label>
            </div>
        </section>
    );
};
