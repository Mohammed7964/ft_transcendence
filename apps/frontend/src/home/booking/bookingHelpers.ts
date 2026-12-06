export const BOOKING_TIME_ZONE = "Africa/Casablanca";

export const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const HOURS = Array.from({ length: 24 }, (_, index) => index);
export const CALENDAR_COLUMNS = "64px repeat(7, minmax(104px, 1fr))";

function getParts(value: Date | string) {
  const date = new Date(value);

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BOOKING_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  return Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
}

export const dateKey = (value: Date) => {
  const parts = getParts(value);
  return `${parts.year}-${parts.month}-${parts.day}`;
};

export const getTodayDate = (value: Date = new Date()) => {
  const parts = getParts(value);

  return new Date(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
  );
};

export const getMonday = (value: Date) => {
  const date = new Date(value);
  const day = date.getDay();

  date.setDate(date.getDate() - (day === 0 ? 6 : day - 1));
  date.setHours(0, 0, 0, 0);

  return date;
};

export const formatDate = (value: Date | string) =>
  new Date(value).toLocaleDateString("en-GB", {
    timeZone: BOOKING_TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  });

export const formatTime = (value: Date | string) =>
  new Date(value).toLocaleTimeString("en-GB", {
    timeZone: BOOKING_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

export const getZonedTimeParts = (value: Date) => {
  const parts = getParts(value);

  return {
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
};

export const getZonedWeekday = (value: Date) => {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: BOOKING_TIME_ZONE,
    weekday: "long",
  }).format(value);

  return DAY_NAMES.indexOf(weekday);
};

export const getZonedDay = (value: Date) => {
  const parts = getParts(value);
  return Number(parts.day);
};

export const isCancelled = (status: string) =>
  ["cancelled", "canceled"].includes(status.toLowerCase());

export const isClosed = (status: string) => status.toLowerCase() === "closed";