# Booking & Availability

Agents set their working hours and block off time they're unavailable. Visits are booked into the free slots that remain. Visits can be booked from the dashboard or by the AI assistant during a WhatsApp conversation.

Code:
- Backend: [apps/backend/src/booking](apps/backend/src/booking)
- Frontend: [apps/frontend/src/home/booking](apps/frontend/src/home/booking) (`/booking`) and [apps/frontend/src/home/availibility](apps/frontend/src/home/availibility) (`/availability`)

## How it works

```
WeeklyAvailability  ──┐
(working hours/day)   │
                      ├──►  free slots  ──►  Visit (confirmed)
CalendarException  ───┤                         │
(blocked time)        │                         ├──► reschedule
existing Visits  ─────┘                         └──► cancel
```

1. **Weekly rules**: each agent has opening hours per weekday (`dayOfWeek` 0 = Sunday … 6 = Saturday) and a slot length. If an agent has no rules yet, the API suggests a default of Monday–Friday, 09:00–18:00, with 60‑minute slots (`isDefault: true`). Nothing is saved until the agent saves it.
2. **Exceptions**: an agent blocks a time range on a given day, for example a doctor's appointment. An exception cannot be created over an existing visit (409).
3. **Availability**: for a property and a date, the backend splits the agent's hours into slots. It then removes slots in the past, slots that overlap an exception, and slots that overlap a non‑cancelled visit.
4. **Booking**: before saving, the visit is checked again inside a `Serializable` transaction. It must fall inside the weekly hours, avoid every exception, and not overlap another visit for the same agent **or** the same property. The visit is saved as `confirmed`, a `VisitStatusHistory` row is added, and the lead moves to **Visit Scheduled** if it was `New`, `Contacted` or `Interested`.
5. **Reschedule**: the visit is moved to a new start time and goes through the same checks. If no duration is given, the visit keeps its current length.
6. **Cancel**: sets the status to `cancelled`. If the lead has no other active visit, the lead goes back from **Visit Scheduled** to **Interested**.

### Time zone

All booking times use the **`Africa/Casablanca`** time zone. Dates are converted to exact UTC instants with the Temporal API ([booking-time.ts](apps/backend/src/booking/booking-time.ts)), so a "day" is the local day, including on days when the clock changes. API responses return ISO timestamps in UTC.

## Data model (Prisma)

| Model | Key fields |
|---|---|
| `WeeklyAvailability` | `userId`, `dayOfWeek` (0–6), `startTime` / `endTime` (`"HH:mm"`), `slotDuration` (minutes, default 60) |
| `CalendarException` | `userId`, `startTime` / `endTime` (timestamps), `reason?` |
| `Visit` | `userId` (agent), `property_id`, `leadId`, `startAt`, `endAt`, `date_of_visit`, `status` |
| `VisitStatusHistory` | `visitId`, `status`, `changedAt` |

## Endpoints

All endpoints need `Authorization: Bearer <access token>` and go through `AuthenticationGuard` + `AuthorizationGuard`. Every query is limited to the caller's `organizationId`.

### Availability settings: `/api/availability`

The owner can manage any agent in their agency. Other users can manage only their own calendar.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/availability/rules?userId=<uuid>` | Weekly rules and `slotDuration` (or the default rules if none are saved). |
| PUT | `/api/availability/rules` | Replace all of an agent's rules. Body: `{ userId, slotDuration (60, 90 or 120), rules: [{ dayOfWeek, startTime, endTime }] }`. Times use `HH:mm`, and the start must be before the end. |
| GET | `/api/availability/exceptions?userId=<uuid>` | An agent's exceptions, oldest first. |
| POST | `/api/availability/exceptions` | Block time. Body: `{ userId, date: "YYYY-MM-DD", isUnavailable: true, startTime: "HH:mm", endTime: "HH:mm", reason? }`. Returns 409 if it overlaps a visit. |
| DELETE | `/api/availability/exceptions/:id` | Remove an exception. |

### Visits: `/internal/ai`

Used by the dashboard (`owner`, `moderator`, `staff`) and the AI assistant (`ai_assistant`). An assistant token is tied to one customer. With that token, the assistant can only book, view and reschedule that customer's visits, and only for properties with status `available`.

| Method | Path | What it does |
|---|---|---|
| POST | `/internal/ai/availability` | Free slots. Body: `{ property_id, preferred_date: "YYYY-MM-DD", timezone, duration_minutes? }`. Returns `{ property_id, date, slots: [{ starts_at, ends_at, agent_id, agent_name }] }`. Slots are computed for the calling user's calendar. Past dates return 400. |
| POST | `/internal/ai/visits` | Book. Body: `{ lead_id, contact_id, property_id, agent_id, starts_at, duration_minutes? (default 30), customer_notes? }`. |
| GET | `/internal/ai/visits` | All visits of the agency, with lead, visitor, property and agent name. |
| GET | `/internal/ai/leads/:leadId/properties/:propertyId/upcoming-visits` | A lead's future confirmed visits for one property. |
| PATCH | `/internal/ai/visits/:id/reschedule` | Body: `{ starts_at, duration_minutes? }`. `starts_at` can include an offset (`Z`, `+01:00`). Without one, it is read as Casablanca local time. The service accepts durations from 60 to 120 minutes. |
| PATCH | `/internal/ai/visits/:id/cancel` | Cancel a visit. |

### Errors

- **400**: invalid body, date or time; a date or time in the past; a visit that is already cancelled.
- **403**: an agent who isn't the caller and the caller isn't the owner; an assistant acting for a different customer.
- **404**: the property, agent, lead, visit or exception isn't in your agency.
- **409**: `{ error: "SLOT_UNAVAILABLE", message }` when the time is outside working hours, overlaps an exception, or overlaps another visit.

## Frontend

- **`/availability`**: edit weekly hours per day and the slot length, and add or remove blocked time.
- **`/booking`**: week calendar of visits with stats, a toolbar, a **create visit** form (property → lead → free slot), and a visit details panel with reschedule and cancel.

API calls are in [bookingApi.ts](apps/frontend/src/home/booking/bookingApi.ts) and [availabilityApi.ts](apps/frontend/src/home/availibility/availabilityApi.ts).

## Tests

```bash
cd apps/backend
bun ./node_modules/jest/bin/jest.js src/booking
```

- [booking-time.spec.ts](apps/backend/src/booking/booking-time.spec.ts): checks local-day boundaries, days when the clock changes, and invalid dates and times.
- [reschedule.spec.ts](apps/backend/src/booking/reschedule.spec.ts): checks the reschedule query and update. Both of its tests currently fail. The mock has no `weeklyAvailability`, and one test uses a 150‑minute duration, which the service now rejects.

### Manual check

1. Log in, open **Availability**, set Monday 09:00–12:00 with 60‑minute slots, and save.
2. Add an exception next Monday from 10:00 to 11:00.
3. Open **Booking** → create a visit for next Monday. Only 09:00 and 11:00 are offered.
4. Book 09:00. Try to book the same time again (409), then reschedule it to 11:00 and cancel it. The lead's status changes accordingly.

## Known limitations

- The time zone is fixed to `Africa/Casablanca`. The `timezone` field in the availability request is accepted but not used yet.
- An exception can only block time (`isUnavailable: true`). Custom working hours for a single day aren't supported yet.
- The DTO lets `duration_minutes` go from 15 to 1440, but reschedule only accepts 60–120.
