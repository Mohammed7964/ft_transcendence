
import {
  DAY_NAMES,
  CALENDAR_COLUMNS,
  HOURS,
  formatTime,
  dateKey,
  isCancelled,
  isClosed,
  getZonedTimeParts,
  getZonedWeekday,
  getZonedDay,
} from "./bookingHelpers";
import type { Visit } from "./bookingApi";

export type CalendarDay = {
  date: Date;
  key: string;
  visits: Visit[];
};

type WeekCalendarProps = {
  days: CalendarDay[];
  statusFilter: string;
  selectedDate: string;
  onSelectDate: (key: string) => void;
  onSelectVisit: (visit: Visit) => void;
};

type PositionedVisit = {
  visit: Visit;
  start: number;
  end: number;
  lane: number;
  laneCount: number;
};

// Distribute overlapping visits into separate columns.
function positionVisits(visits: Visit[]): PositionedVisit[] {
  const sorted = visits
    .map((visit) => {
      const start = new Date(visit.startAt).getTime();
      const parsedEnd = new Date(visit.endAt).getTime();

      return {
        visit,
        start,
        end: Number.isNaN(parsedEnd) || parsedEnd <= start
          ? start + 30 * 60 * 1000
          : parsedEnd,
      };
    })
    .filter((item) => !Number.isNaN(item.start))
    .sort((a, b) => a.start - b.start);

  const result: PositionedVisit[] = [];
  let group: typeof sorted = [];
  let groupEnd = 0;

  const finishGroup = () => {
    if (group.length === 0) return;

    const laneEnds: number[] = [];
    const positioned = group.map((item) => {
      let lane = laneEnds.findIndex((end) => end <= item.start);

      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(item.end);
      } else {
        laneEnds[lane] = item.end;
      }

      return {
        visit: item.visit,
        start: item.start,
        end: item.end,
        lane,
        laneCount: 0,
      };
    });

    const laneCount = laneEnds.length;

    positioned.forEach((item) => {
      item.laneCount = laneCount;
      result.push(item);
    });

    group = [];
    groupEnd = 0;
  };

  sorted.forEach((item) => {
    if (group.length > 0 && item.start >= groupEnd) {
      finishGroup();
    }

    group.push(item);
    groupEnd = Math.max(groupEnd, item.end);
  });

  finishGroup();

  return result;
}

export function WeekCalendar({
  days,
  statusFilter,
  selectedDate,
  onSelectDate,
  onSelectVisit,
}: WeekCalendarProps) {
  const todayKey = dateKey(new Date());

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="min-w-198">
        <div
          className="grid border-b border-slate-200 bg-slate-50"
          style={{ gridTemplateColumns: CALENDAR_COLUMNS }}
        >
          <div />
          {days.map((day) => {
            const isToday = day.key === todayKey;
            const isSelected = selectedDate === day.key;

            return (
              <button
                type="button"
                key={day.key}
                onClick={() => onSelectDate(day.key)}
                className={`border-l border-slate-200 px-2 py-2.5 text-center transition focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-inset ${
                  isSelected
                    ? "bg-blue-50 text-blue-700"
                    : isToday
                    ? "bg-blue-50/40 text-slate-800 hover:bg-slate-100"
                    : "text-slate-500 hover:bg-slate-100"
                }`}
              >
                <div className="flex items-center justify-center gap-1">
                  <p className={`text-[10px] font-semibold uppercase ${isToday ? "text-blue-600 font-bold" : ""}`}>
                    {DAY_NAMES[getZonedWeekday(day.date)].slice(0, 3)}
                  </p>
                  {isToday && (
                    <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wider text-blue-700">
                      Today
                    </span>
                  )}
                </div>
                <p className={`text-sm font-bold ${isToday ? "text-blue-700 font-extrabold" : ""}`}>
                  {getZonedDay(day.date)}
                </p>
              </button>
            );
          })}
        </div>

        <div
          className="grid"
          style={{ gridTemplateColumns: CALENDAR_COLUMNS }}
        >
          <div className="bg-slate-50">
            {HOURS.map((hour) => (
              <div
                key={hour}
                className="h-14 border-b border-r border-slate-100 pt-2 text-center text-[10px] text-slate-400"
              >
                {String(hour).padStart(2, "0")}:00
              </div>
            ))}
          </div>

          <div className="col-span-7 grid grid-cols-7">
            {days.map((day) => {
              const filteredDayVisits = day.visits.filter(
                (visit) =>
                  statusFilter === "all" ||
                  visit.status.toLowerCase() === statusFilter,
              );

              const positionedVisits = positionVisits(filteredDayVisits);

              return (
                <div
                  key={day.key}
                  className="relative border-r border-slate-100"
                >
                  {HOURS.map((hour) => (
                    <div
                      key={hour}
                      className="h-14 border-b border-slate-100"
                    />
                  ))}

                  {positionedVisits.map((item) => {
                    const { visit, start, end, lane, laneCount } = item;

                    const visitDate = getZonedTimeParts(new Date(visit.startAt));

                    const top =
                      visitDate.hour * 56 +
                      visitDate.minute * (56 / 60);

                    const duration = (end - start) / 60000;
                    const height = duration * (56 / 60);

                    const cancelled = isCancelled(visit.status);
                    const pending = visit.status.toLowerCase() === "pending";
                    const closed = isClosed(visit.status);

                    const colorClasses = cancelled
                      ? "border-red-300 bg-red-50 hover:border-red-500"
                      : closed
                      ? "border-slate-300 bg-slate-100 hover:border-slate-400"
                      : pending
                      ? "border-amber-300 bg-amber-50 hover:border-amber-500"
                      : "border-blue-200 bg-blue-50 hover:border-blue-500";

                    const statusTextClasses = cancelled
                      ? "text-red-700"
                      : closed
                      ? "text-slate-500"
                      : pending
                      ? "text-amber-700"
                      : "text-blue-700";

                    const laneWidth = 100 / laneCount;

                    return (
                      <button
                        type="button"
                        key={visit.id}
                        onClick={() => onSelectVisit(visit)}
                        className={`absolute overflow-hidden rounded-md border p-1.5 text-left text-[10px] shadow-sm transition hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${colorClasses}`}
                        style={{
                          top: `${Math.max(0, top)}px`,
                          height: `${Math.max(24, height)}px`,
                          left: `calc(${lane * laneWidth}% + 2px)`,
                          width: `calc(${laneWidth}% - 4px)`,
                          zIndex: lane + 1,
                        }}
                      >
                        <b className={`block truncate uppercase ${statusTextClasses}`}>
                          {visit.status}
                        </b>
                        <span className="mt-1 block truncate font-semibold">
                          {visit.properties?.title ||
                            `${visit.property_id.slice(0, 8)}...`}
                        </span>
                        <span className="block truncate text-slate-500">
                          {formatTime(visit.startAt)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
