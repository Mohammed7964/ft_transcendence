# Omar (omaezzem): CRM dashboard, Data export/import, DevOps

> This file describes only my part of the project. It follows the README requirements of the subject
> (Chapter VI) and will be merged into the team's main `README.md`.

## Team Information

- **Login:** omaezzem
- **Role:** Developer (CRM feature, full stack) and DevOps.
- **Responsibilities:**
  - Build the CRM dashboard where an agency follows its leads, from the backend API to the page.
  - Build data export and import for the leads (CSV and JSON).
  - Set up and maintain the Docker environment, nginx (HTTPS, single entry point) and the `make` commands that start the whole project.

## Description

The **CRM dashboard** is where a real estate agency manages its clients ("leads"), from the first
WhatsApp message to the closed deal. Leads come from the WhatsApp AI assistant or are added by hand,
and the team moves each lead through the pipeline: New → Contacted → Interested → Visit Scheduled →
Closed (or Lost).

The **DevOps part** makes the whole platform (frontend, backend, AI service, two databases, WhatsApp
gateway) start with one command, behind one HTTPS address: https://localhost:5173.

## Features List

| Feature | What it does | Who |
|---|---|---|
| Stat cards | Total leads, leads in progress, closed deals and conversion rate (%). | Omar |
| Pipeline | One bar per stage (New, Contacted, Interested, Visit Scheduled, Closed, Lost) showing how many leads are at each step. | Omar |
| Auto refresh | The page reloads the leads every 10 seconds, so leads created by the WhatsApp assistant appear without reloading. | Omar |
| Leads table | Search by name, phone, email or city; filter by status; select several leads and delete them at once (with confirmation). | Omar |
| Lead details | A panel with all the lead's information, where you change the status or delete the lead. | Omar |
| Add lead | Form with name and phone required. If a contact with the same phone already exists in the agency, the lead is linked to it instead of creating a duplicate. | Omar |
| Export | Download all the agency's leads as `leads.csv` or `leads.json`. | Omar |
| Import | Upload a `.csv` or `.json` file (up to 500 leads). Each row is validated; valid rows are saved in one transaction, and invalid rows are listed as `Line N: reason`. | Omar |
| Roles in the CRM | `owner` and `moderator` can import and delete; `staff` can read, add leads and change a status. Checked in the backend, and the buttons are hidden in the UI. | Omar |
| Agency isolation | Every query is filtered by the `organization_id` of the logged-in user. A lead of another agency answers 404. | Omar |
| Docker setup | All services in Docker Compose, started with `make`. | Omar |
| nginx | HTTPS, single entry point, knowledge access check, real client IP, upload size. | Omar |

## Modules

| Module | Type | Points | Who |
|---|---|---|---|
| Data export and import functionality | Minor | 1 | Omar |

**Why this module:** an agency already has its clients in Excel files or in another CRM. Import lets
it bring them in at once, and export lets it take its data out at any time (backup, reports, Excel).

**How it is implemented**, following the 3 points of the subject:

- **Export in multiple formats:** `GET /leads/export?format=csv|json`. The backend builds the file
  from the agency's leads. CSV cells with commas, quotes or line breaks are escaped correctly, so the
  file opens in Excel. The browser downloads it as `leads.csv` or `leads.json`.
- **Import with validation:** the frontend reads the file (a small CSV parser that handles quoted
  cells and the Excel BOM, or `JSON.parse`) and sends the rows to `POST /leads/import`. The backend
  checks every row: name and phone required, valid email, known status, positive budget, whole
  number of bedrooms, maximum lengths. The answer is `{ imported, errors: [{ line, message }] }`, and
  the page shows each refused line with its reason. The rules live in one class, `CreateLeadDto` (`apps/backend/src/dtos/lead.dto.ts`): "Add lead" is checked by NestJS's global `ValidationPipe`, and each imported row is checked with the same class, so both always follow the same rules. Phones are stored in one format (`0612345678` → `+212612345678`, the format WhatsApp uses), so the same client is not created twice.
- **Bulk operations:** up to 500 leads in one import, saved in a single database transaction; bulk
  delete of the selected leads from the table.

**Shared modules I contributed to:** Use an ORM (Prisma queries for `leads` and `visitors`),
Advanced permissions (role checks with `@ROLES('owner', 'moderator')` and a different UI for staff),
Organization system (all lead data scoped per agency).

## Technical Stack (my part)

- **Frontend:** React + TypeScript + Tailwind CSS (CRM page in `apps/frontend/src/home/crm`).
- **Backend:** NestJS + Prisma (`apps/backend/src/leads`), protected by the team's `AuthenticationGuard` and `AuthorizationGuard`.
- **Database:** PostgreSQL 17 (tables `visitors` and `leads`).
- **DevOps:** Docker Compose, nginx 1.27 (alpine), a Makefile and a setup script (`dk/`).

**Technical choices:**

- **Polling every 10 seconds instead of WebSockets:** leads change slowly (a new WhatsApp message, a
  status change), so a simple refresh is enough, easy to explain and has no extra server to run.
- **Parsing the CSV in the browser:** the user gets an error immediately if the file is not readable,
  and the backend receives clean JSON rows, which it still validates one by one.
- **One transaction for the import:** valid rows are saved together, so a crash in the middle never
  leaves half an import in the database.
- **nginx as the only open port:** the databases and the WhatsApp gateway cannot be reached from
  outside Docker; everything goes through HTTPS.

## Database Schema (my tables)

```
organizations (team's table)
   │ 1
   │
   ├──< visitors                       a person who contacted the agency
   │      id               uuid  PK
   │      organization_id  uuid  FK → organizations.id
   │      name             varchar(255)
   │      email            varchar(255)
   │      phone            varchar(50)
   │      created_at       timestamp
   │        │ 1
   │        │
   └──< leads >─┘                      one request of a visitor (a visitor can have several leads)
          id               uuid  PK
          organization_id  uuid  FK → organizations.id
          visitor_id       uuid  FK → visitors.id
          property_id      uuid  FK → properties.id (optional)
          status           varchar(50)   New | Contacted | Interested | Visit Scheduled | Closed | Lost
          budget           decimal(14,2)
          desired_city     varchar(100)
          bedrooms         integer
          notes            text
          created_at, updated_at  timestamp
```

The contact information (name, phone, email) lives in `visitors`, and what the person wants
(budget, city, bedrooms, status) lives in `leads`. The same phone number in the same agency is
always the same visitor.

## API (CRM)

All routes need `Authorization: Bearer <access token>`. Through nginx they are under `/api`.

| Method | Path | Roles | What it does |
|---|---|---|---|
| GET | `/leads` | all | All the agency's leads, newest first. |
| POST | `/leads` | all | Create a lead: `{ name, phone, email?, city?, budget?, bedrooms?, status?, notes? }`. |
| PATCH | `/leads/:id` | all | Change the status: `{ "status": "Contacted" }`. Any other value answers 400. |
| DELETE | `/leads/:id` | owner, moderator | Delete a lead. |
| GET | `/leads/export?format=csv` | all | Download as CSV (`format=json` for JSON). |
| POST | `/leads/import` | owner, moderator | `{ "leads": [ ... ] }`, max 500 rows. Answers `{ imported, errors }`. |

Errors: 400 invalid data, 401 no or expired token, 403 wrong role, 404 lead not in your agency.

## DevOps

Everything is in [`dk/`](dk).

| Service | Image | Network | Reachable from outside? |
|---|---|---|---|
| nginx | nginx:1.27-alpine | frontend_net | **Yes**: https://localhost:5173 |
| frontend | node:22 (Vite) | frontend_net | No (through nginx) |
| backend | oven/bun:1 (NestJS) | frontend_net, backend_net | No (through nginx `/api/`) |
| postgres | postgres:17 | backend_net | No |
| ai-service | python:3.12 (FastAPI) | frontend_net, backend_net | No (only `/api/knowledge/` through nginx) |
| ai-rag-db | pgvector/pgvector:pg17 | backend_net | No |
| waha | devlikeapro/waha | backend_net | No |

- **HTTPS:** nginx creates a self-signed certificate when the image is built. An `http://` request on the port is redirected to `https://`.
- **Routing:** `/` → frontend, `/api/` → backend. `/api/knowledge/` goes to the AI service only after the backend confirms the user may use it (nginx `auth_request`).
- **Real client IP:** nginx sends `X-Forwarded-For` and `X-Real-IP`. The backend uses `trust proxy`, and the AI service runs uvicorn with `--proxy-headers` (it is not reachable from outside Docker, so only nginx can send it these headers). Rate limits and login protection therefore work per user.
- **Upload size:** `client_max_body_size 6m` on `/api/`, so 5 MB property photos are accepted (nginx's default is 1 MB).
- **Database ready before the backend:** PostgreSQL has a healthcheck, and the backend starts only when the database accepts connections.
- **Secrets:** the database containers get only their own variables. `make setup` creates `dk/.env` with random secrets and never overwrites existing ones. No secret is sent to the frontend.

## Instructions

**Prerequisites:** Git, Docker with Docker Compose, Make, Python 3. A Gemini API key for the AI parts.

```bash
cd dk
make setup          # creates dk/.env with generated secrets (add GEMINI_API_KEY if needed)
make                # builds and starts all services
```

Open https://localhost:5173, accept the self-signed certificate, and create an agency owner account.

| Command | What it does |
|---|---|
| `make` / `make up` | Build and start everything (keeps the data). |
| `make status` | Show the containers and their health. |
| `make logs` | Follow the logs. |
| `make down` | Stop everything (keeps the data). |
| `make fclean` | Remove containers, images and **all data**. |
| `make re` | `fclean` then `up`. |

**Test the CRM:**

1. Log in as an **owner**, open **CRM dashboard**, click **Add Lead**, save a name and a phone: the lead appears in the table, the cards and the pipeline.
2. Open the lead and set its status to **Closed**: the Closed bar and the conversion rate change.
3. **Export → CSV file**, add two rows to the file (one with `abc` as email) and **Import** it: 1 lead is imported and the other line is shown with `Invalid email "abc"`.
4. Select two leads with the checkboxes and delete them.
5. Log in as **staff**: no import or delete buttons, and `DELETE /api/leads/:id` answers 403.

```bash
curl -k -H "Authorization: Bearer $TOKEN" "https://localhost:5173/api/leads/export?format=csv"
curl -k -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"leads":[{"name":"Sara","phone":"0612345678","status":"New"}]}' \
  https://localhost:5173/api/leads/import
```

## Individual Contributions

**CRM (frontend and backend)**
- Backend `leads` module: list, create, status update, delete, export, import, with validation and agency scoping.
- CRM page: stat cards, pipeline, leads table (search, status filter, multi-select delete), lead details, add-lead form, 10-second refresh.
- Import/export buttons, the CSV parser and the import error report.
- Role rules in the CRM (backend `@ROLES` + hidden buttons for staff).

**DevOps**
- Docker Compose for the 7 services, private networks, the database healthcheck and volumes.
- nginx: HTTPS, routing, knowledge access check, real client IP, upload limit.
- Makefile and environment setup; Google OAuth settings in `.env.example`; no secrets in the frontend.

**Other work**
- Booking queries aligned with the Prisma models and scoped by agency.
- Repository cleanup (unused files, pycache, a duplicate `Properties.tsx` that broke the build on Windows).

## Challenges

- **Duplicate contacts:** the same person could be created many times. Leads are now linked to an existing visitor with the same phone in the same agency.
- **Imports with bad rows:** one bad row should not cancel the whole file. Each row is validated alone; good rows are saved in one transaction and bad rows are reported with their line number.
- **CSV files from Excel:** quoted cells, commas inside values and the invisible BOM at the start of the file broke a simple `split(',')`. I wrote a small parser that handles them.
- **Uploads refused by nginx (413):** nginx accepts only 1 MB by default, while photos can be 5 MB. Fixed with `client_max_body_size`.
- **Everyone had the same IP:** behind nginx, the backend saw nginx's IP for every user, so rate limits were shared and one person could lock others out of login. Fixed by forwarding the client IP and trusting only nginx.
- **Too much on one page:** I first built a full analytics dashboard (charts, filters, PDF report). We kept the CRM simple instead: stat cards and the pipeline.

## Resources

- [NestJS documentation](https://docs.nestjs.com/): controllers, guards.
- [Prisma documentation](https://www.prisma.io/docs): queries and transactions.
- [React documentation](https://react.dev/): state and effects.
- [Docker Compose documentation](https://docs.docker.com/compose/): networks, healthchecks, `depends_on`.
- [nginx documentation](https://nginx.org/en/docs/): `proxy_set_header`, `auth_request`, `client_max_body_size`.
- [RFC 4180](https://www.rfc-editor.org/rfc/rfc4180): the CSV format.

**AI usage:** <!-- TODO Omar: write in your own words for which tasks and which parts you used AI. -->
