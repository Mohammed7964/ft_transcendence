import type { UploadState } from "./property";

export const UploadProgress = ({ state, what = "photos" }: { state: UploadState; what?: string }) => (
    <div className="flex flex-col gap-1.5 rounded-xl bg-blue-50 p-3" role="status" aria-live="polite">
        <div className="flex justify-between gap-3 text-xs font-semibold text-blue-700">
            <span className="truncate">
                Uploading {what} {state.current}/{state.total} · {state.fileName}
            </span>
            <span>{state.percent}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-blue-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={state.percent}>
            <div className="h-full rounded-full bg-blue-600 transition-[width] duration-200" style={{ width: `${state.percent}%` }} />
        </div>
    </div>
);
