import type { UploadState } from "./property";

// "Uploading photos 2/3" + the file name + a bar that fills from 0 to 100 %.
// The percent is real: it comes from xhr.upload.onprogress (see uploadFile in property.ts).
// `what` = the word in the text: "photos" (default) or "PDFs".
export const UploadProgress = ({ state, what = "photos" }: { state: UploadState; what?: string }) => (
    <div className="flex flex-col gap-1.5 rounded-xl bg-blue-50 p-3" role="status" aria-live="polite">
        <div className="flex justify-between gap-3 text-xs font-semibold text-blue-700">
            <span className="truncate">
                Uploading {what} {state.current}/{state.total} · {state.fileName}
            </span>
            <span>{state.percent}%</span>
        </div>
        {/* role="progressbar" so screen readers read the percent too */}
        <div className="h-2 overflow-hidden rounded-full bg-blue-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={state.percent}>
            <div className="h-full rounded-full bg-blue-600 transition-[width] duration-200" style={{ width: `${state.percent}%` }} />
        </div>
    </div>
);
