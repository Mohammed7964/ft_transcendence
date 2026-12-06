import { useState } from "react";
import { X, CalendarClock, Ban, Loader2 } from "lucide-react";
import {
  formatDate,
  formatTime,
  isCancelled,
  isClosed,
  dateKey,
  getZonedTimeParts,
} from "./bookingHelpers";
import { CustomDatePicker } from "./CustomDatePicker";
import { CustomTimePicker } from "./CustomTimePicker";
import type { Visit } from "./bookingApi";

type VisitDetailsProps = {
  visit: Visit;
  busy: boolean;
  onClose: () => void;
  onCancel: () => void;
  onReschedule: (value: string) => void;
};

export function VisitDetails({
  visit,
  busy,
  onClose,
  onCancel,
  onReschedule,
}: VisitDetailsProps) {
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("");

  const now = new Date();
  const todayStr = dateKey(now);
  const currentTime = getZonedTimeParts(now);

  const currentHHMM =
    `${String(currentTime.hour).padStart(2, "0")}:` +
    `${String(currentTime.minute).padStart(2, "0")}`;
  const minTimeForSelectedDate = rescheduleDate === todayStr ? currentHHMM : undefined;

  const isPastDateTime =
  Boolean(rescheduleDate && rescheduleTime) &&
  `${rescheduleDate}T${rescheduleTime}` <=
    `${dateKey(now)}T${currentHHMM}`;

  const handleRescheduleSubmit = () => {
    if (!rescheduleDate || !rescheduleTime || isPastDateTime) return;
    onReschedule(`${rescheduleDate}T${rescheduleTime}`);
    setRescheduleDate("");
    setRescheduleTime("");
  };

  const cancelled = isCancelled(visit.status);
  const closed = isClosed(visit.status);

  return (
    <>
      <div className="flex items-start justify-between">
        <div>
          <span
            className={`inline-block rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
              cancelled
                ? "bg-red-50 text-red-600 border border-red-200"
                : closed
                ? "bg-slate-100 text-slate-500 border border-slate-300"
                : "bg-blue-50 text-blue-700 border border-blue-200"
            }`}
          >
            {visit.status}
          </span>
          <h2 className="mt-3 text-base font-bold text-slate-900">Private Visit Details</h2>
          <p className="mt-1 text-xs text-slate-500">
            {formatDate(visit.startAt)} · {formatTime(visit.startAt)}
          </p>
        </div>

        <button
          type="button"
          title="Close details"
          onClick={onClose}
          className="rounded-lg border border-slate-200 p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <X size={15} />
        </button>
      </div>

      <div className="mt-5 space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs">
        <p className="font-bold text-slate-800">Visit Details</p>
        <div className="space-y-1.5 text-slate-600">
          <p className="flex justify-between gap-2">
            <span className="text-slate-400">Property:</span>
            <span className="font-semibold text-slate-800 truncate">
              {visit.properties?.title || `${visit.property_id.slice(0, 18)}...`}
            </span>
          </p>
          <p className="flex justify-between gap-2">
            <span className="text-slate-400">Client:</span>
            <span className="font-semibold text-slate-800 truncate">
              {visit.leads?.visitors?.name || visit.leads?.visitors?.phone || `${visit.leadId.slice(0, 18)}...`}
            </span>
          </p>
          <p className="flex justify-between gap-2">
            <span className="text-slate-400">Agent:</span>
            <span className="font-semibold text-slate-800 truncate">
              {visit.users ? `${visit.users.first_name ?? ""} ${visit.users.last_name ?? ""}`.trim() : `${visit.userId.slice(0, 18)}...`}
            </span>
          </p>
        </div>
      </div>

      {!cancelled && !closed && (
        <div className="mt-5 space-y-3">
          <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2.5">
            <div className="flex flex-col">
              <span className="mb-1.5 text-[11px] font-semibold text-slate-700">
                Reschedule Date &amp; Time
              </span>
              <div className="grid grid-cols-2 gap-2">
                <CustomDatePicker
                  disabled={busy}
                  value={rescheduleDate}
                  minDate={dateKey(new Date())}
                  onChange={setRescheduleDate}
                  placeholder="Date"
                  align="right"
                />
                <CustomTimePicker
                  disabled={busy}
                  value={rescheduleTime}
                  minTime={minTimeForSelectedDate}
                  onChange={setRescheduleTime}
                  placeholder="Time"
                  align="right"
                />
              </div>
            </div>

            {isPastDateTime && (
              <p className="text-[11px] font-medium text-red-600">
                Cannot reschedule to a past date or time.
              </p>
            )}

            <button
              type="button"
              disabled={busy || !rescheduleDate || !rescheduleTime || isPastDateTime}
              onClick={handleRescheduleSubmit}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-2xs transition-all hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  Updating...
                </>
              ) : (
                <>
                  <CalendarClock size={14} />
                  Confirm Reschedule
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50/60 px-3 py-2 text-xs font-semibold text-red-600 shadow-2xs transition-all hover:bg-red-100/80 hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-1 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 size={13} className="animate-spin text-red-600" />
                Cancelling...
              </>
            ) : (
              <>
                <Ban size={14} />
                Cancel Visit
              </>
            )}
          </button>
        </div>
      )}
    </>
  );
}
