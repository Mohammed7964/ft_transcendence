*This project has been created as part of the 42 curriculum by zkhourba, bael-bad, ilallali, omaezzem, mel-badd.*

# Auto Estate

## Description

Auto Estate is an AI-powered real estate CRM and automation platform for real estate agencies. Its goal is to centralize property listings, customer leads, agent availability and visit scheduling while automating customer interactions through WhatsApp.

The platform supports multiple agencies with isolated data, role-based access, an AI assistant, agency-specific knowledge retrieval and voice note transcription.

## Instructions

### Prerequisites

- Git, Docker Engine or Docker Desktop, Docker Compose v2, Make and Python 3.
- A Gemini API key and a supported generation model for the AI features.
- A WhatsApp account and a compatible WAHA edition supporting the configured sessions and media downloads.
- Gmail SMTP credentials for email-based 2FA and password recovery, and Google OAuth credentials for Google sign-in.

### Installation

```bash
git clone https://github.com/kiro999-dev/ft_transcendence.git
cd ft_transcendence
make setup
```

Configure `dk/.env` using `dk/.env.example` as a reference. Setup generates missing local secrets. Configure `GEMINI_API_KEY`, `GEMINI_MODEL`, `GOOGLE_EMAIL`, `GOOGLE_PASSWORD`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for the corresponding features. Never commit the `.env` file.

```bash
make
```

Open https://localhost:5173, accept the local self-signed certificate and create an agency owner account. Add properties, configure agent availability and connect WhatsApp using the QR code. Upload agency knowledge as a `.txt` document to test the AI preview.

Use `make status` to check services, `make logs` to view logs and `make down` to stop the application. `make fclean` and `make re` are destructive for the regular database and WhatsApp session volumes; the external AI SQLite volume is managed separately.

## Team Information

| Login | Role | Responsibilities |
|---|---|---|
| ilallali | Product Owner, Developer | Product vision, feature priorities, AI and WhatsApp integration. |
| bael-bad | Project Manager, Developer | Planning, task tracking, coordination, property management. |
| zkhourba | Technical Lead, Developer | Architecture, authentication, organizations, permissions and integration. |
| omaezzem | Developer, DevOps | CRM, data import/export and deployment. |
| mel-badd | Developer | Booking, availability and calendar interfaces. |

## Project Management

The project was divided into full-stack feature slices: authentication and organizations, properties, CRM, booking, and AI integration. Trello was used to track tasks and deadlines. GitHub branches and pull requests were used to integrate and review changes. The Product Owner prioritized workflows, the Project Manager coordinated tasks, and the Technical Lead maintained shared architecture and integration contracts.

The team communicated through Discord and held in-person meetings to discuss progress, coordinate tasks and resolve blockers.

## Technical Stack

| Layer | Technologies | Reason |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS | Responsive dashboard and reusable components. |
| Backend | NestJS, TypeScript, Prisma | Modular API, validation, authorization and typed database queries. |
| Business database | PostgreSQL 17 | Relational data, constraints and transactions. |
| AI service | Python 3.12, FastAPI, Gemini | AI generation, tool calling, embeddings and transcription. |
| AI storage | SQLite, PostgreSQL 17 with pgvector | Persistent conversations and agency-scoped semantic retrieval. |
| Authentication | JWT, Passport, bcrypt, email OTP | Secure sessions, password hashing, OAuth and 2FA. |
| Validation | Zod, class-validator, Pydantic | Frontend and backend input validation. |
| Integration | WAHA, HTTP APIs, SSE | WhatsApp communication and streamed AI responses. |
| Deployment | Docker Compose, Nginx, HTTPS, Make | Repeatable deployment and a single HTTPS entry point. |

## Database Schema

### Business database (PostgreSQL)

All business tables use UUID primary keys. Foreign keys connect agency-owned records and booking data.

| Table | Key fields and types | Relationships |
|---|---|---|
| `organizations` | `id` UUID, `name` varchar, `status` varchar | Parent of agency data. |
| `users` | `organization_id` UUID, `email` varchar, `role` varchar, `password_hash` text, `token_hash` text, `google_id` varchar, `two_fa` boolean, OTP/reset fields | Optional organization; has visits and availability. |
| `properties` | `organization_id` UUID, `title` varchar, `property_type` varchar, `listing_type` varchar, `price` decimal(14,2), `city` varchar, `area` decimal(10,2), `status` varchar | Belongs to organization; has photos, leads and visits. |
| `property_images` | `property_id` UUID, `image_url` text, `display_order` integer | Belongs to property. |
| `visitors` | `organization_id` UUID, `name`, `email`, `phone` varchar | Belongs to organization; has leads. |
| `leads` | `organization_id`, `visitor_id`, `property_id` UUID, `status` varchar, `budget` decimal(14,2), `desired_city` varchar, `bedrooms` integer, `notes` text | Belongs to organization and visitor; optional property; has visits. |
| `whatsapp_sessions` | `organization_id` UUID unique, `session_name` varchar unique | One optional WhatsApp session per organization. |
| `WeeklyAvailability` | `userId` UUID, `dayOfWeek` integer, `startTime`, `endTime` text, `slotDuration` integer | Belongs to agent. |
| `CalendarException` | `userId` UUID, `startTime`, `endTime` timestamp, `reason` text | Belongs to agent. |
| `Visit` | `userId`, `property_id`, `leadId` UUID, `startAt`, `endAt`, `date_of_visit` timestamp, `status` text | Links agent, property and lead. |
| `VisitStatusHistory` | `visitId` UUID, `status` text | Belongs to visit. |

The `leads.property_id` and `leads.visitor_id` foreign keys use `ON DELETE NO ACTION`. Visit status history stores the visit ID and status.

### AI conversation database (SQLite)

| Table | Key fields and types |
|---|---|
| `conversations` | `id` text PK, `created_at` text |
| `messages` | `id` integer PK, `conversation_id` text FK, `role`, `content`, `created_at` text |
| `whatsapp_chats` | `session`, `phone` text composite PK, `conversation_id` text |
| `conversation_contexts` | `conversation_id` text PK/FK, `context` text |
| `whatsapp_slots` | `conversation_id` text PK, `slots` text, `selected` integer, `code` text |
| `whatsapp_replies` | `message_id` text PK, `reply` text, `sent` integer |
| `whatsapp_photo_listings` | `conversation_id` text PK, `listings` text |
| `whatsapp_pending_photos` | `message_id`, `image_id` text composite PK, `title` text, `jpeg` blob |

Conversation IDs link messages, customer context and booking state. Message IDs link cached replies and pending photos.

### AI knowledge database (PostgreSQL + pgvector)

`ai_document_chunks`: `id` bigserial PK, `document_id` UUID, `organization_id` UUID, `title` text, `chunk_index` integer, `content` text and `embedding` vector(768). Documents are grouped by `document_id` and filtered by agency. The organization ID is a logical cross-database reference.

Schema files: [business SQL](database/schema.sql), [Prisma](apps/backend/prisma/schema.prisma), [RAG SQL](ai-service/database/rag.sql).

## Features List

| Feature | Description | Contributors |
|---|---|---|
| Authentication | Sign-up, login, logout, JWT refresh, Google OAuth, email 2FA, password recovery and change, validation and rate limiting. | zkhourba |
| Organizations and users | Agency onboarding, rename/delete, member management, profile updates, role-based UI and permissions. | zkhourba |
| Legal pages and shared frontend | Protected routing, API client, Privacy Policy and Terms of Service. | zkhourba |
| Properties | Create, edit, view, archive and restore listings; filters, sorting and pagination; secure photo uploads, previews, gallery and deletion. | bael-bad |
| CRM | Manual and automatic lead creation, contact reuse, lead pipeline, statistics, search, status filters, bulk deletion and periodic refresh. | omaezzem; ilallali (AI integration) |
| Import/export | Validated CSV and JSON import, export and bulk operations. | omaezzem |
| Availability | Weekly working hours, slot duration, blocked time and free-slot calculation. | mel-badd |
| Booking | Calendar, visit creation, rescheduling, cancellation, automatic closure and status history. | mel-badd; ilallali (AI booking integration); omaezzem (query alignment) |
| Shared controls | Custom dropdown, date and time pickers, and sidebar navigation. | mel-badd; team |
| WhatsApp | QR pairing, session management, webhooks, customer identity and message delivery. | ilallali |
| AI assistant | Darija, French and English customer conversations, property search and photos, confirmed visit booking and rescheduling, conversation memory and off-topic screening. | ilallali |
| AI knowledge | Text document ingestion, semantic retrieval and streamed preview with supporting evidence. | ilallali |
| Voice notes | Secure audio download and transcription for assistant interactions. | ilallali |
| Multi-agency security | Tenant-scoped queries, role checks, validation and transaction-based concurrency protection. | Team |
| Deployment | Docker services, networks, healthchecks, environment setup and HTTPS reverse proxy. | omaezzem |
| Browser support | Chrome, Firefox and Edge; shared custom controls and Playwright tests on desktop and mobile-sized viewports. | mel-badd, Team |
| Microservices | Separate business backend and AI service communicating through authenticated HTTP APIs. | zkhourba, ilallali, omaezzem |

## Modules

### Mandatory Part

| Module | Type | Points | Justification and implementation | Contributors |
|---|---|---:|---|---|
| Frontend and backend frameworks | Major | 2 | React and NestJS provide structured UI and API development; FastAPI supports AI operations. | Team |
| Advanced permissions system | Major | 2 | Protect agency data with user CRUD, role management, backend guards and role-based views. | zkhourba, bael-bad, omaezzem, mel-badd, ilallali |
| Organization system | Major | 2 | Support independent agencies through organization CRUD, membership and scoped data. | zkhourba (lead), Team (integration) |
| Complete LLM system interface | Major | 2 | Automate customer assistance with Gemini generation, tool calls, SSE preview, rate limiting and error handling. | ilallali |
| ORM | Minor | 1 | Manage relational business data using Prisma models, typed queries and transactions. | Team (business backend) |
| Advanced search | Minor | 1 | Find listings quickly with server-side filters, sorting and pagination. | bael-bad |
| Complete 2FA | Minor | 1 | Protect accounts with email OTP, hashing, expiry, attempt limits and resend cooldown. | zkhourba |
| Support for additional browsers | Minor | 1 | Support Chrome, Firefox and Edge with consistent custom controls and Playwright testing; see [Browser Support](docs/browser-support.md) for results and limitations. | mel-badd, Team |
| OAuth 2.0 | Minor | 1 | Simplify sign-in using Google OAuth, account linking and onboarding. | zkhourba |
| Voice/speech integration | Minor | 1 | Allow customers to speak instead of typing through WhatsApp audio transcription. | ilallali |
| **Total** | | **14** | **4 major modules (8 points) + 6 minor modules (6 points).** | |

### Bonus Part

| Module | Type | Points | Justification and implementation | Contributors |
|---|---|---:|---|---|
| Backend as microservices | Major | 2 | Separate business operations (NestJS) from AI processing (FastAPI), with authenticated HTTP APIs and independent Docker services. | zkhourba, ilallali, omaezzem |
| Data export/import | Minor | 1 | Move agency leads between systems using CSV and JSON, row validation and bulk operations. | omaezzem |
| Complete RAG system | Major | 2 | Ground answers in multiple agency documents (up to 50,000 characters each) using chunking, embeddings, pgvector retrieval and Gemini. | ilallali |
| **Total** | | **5** | **2 major modules (4 points) + 1 minor module (1 point).** | |

**Total module points: 19 (14 mandatory + 5 bonus).** Shared modules are counted once.

## Individual Contributions

### zkhourba — Technical Lead

Implemented the shared NestJS and React architecture, PostgreSQL/Prisma schema, authentication, token refresh, Google OAuth, email 2FA, password recovery, organization and member management, permissions and legal pages. Reviewed and integrated branches.

Challenges: concurrent token refresh requests were handled using a shared refresh promise; OTP abuse was mitigated with expiry, attempt limits and throttling; schema conflicts were resolved by aligning Prisma and SQL.

### bael-bad — Project Manager

Coordinated planning, task tracking and integration. Implemented the properties API and catalogue, listing forms, details, archiving, image management, role-aware views and unit tests.

Challenges: cross-agency access was prevented through scoped queries; fake image types were detected using file signatures; concurrent uploads were controlled with a transaction and row lock.

### ilallali — Product Owner

Defined product priorities and implemented the FastAPI AI service, Gemini integration, WhatsApp pairing and webhooks, customer identity, RAG, SSE preview, property and photo retrieval, voice transcription and confirmed booking workflows.

Challenges: agency isolation was handled with scoped credentials and retrieval; appointments were confirmed and revalidated using business APIs; duplicate webhook handling was mitigated with locks and persisted replies.

### omaezzem — Developer / DevOps

Implemented the CRM dashboard, lead API, contact reuse, import/export, bulk operations, Docker Compose, Nginx, environment setup and deployment commands. Also contributed booking query alignment and repository cleanup.

Challenges: duplicate contacts were handled through visitor reuse; malformed CSV rows were validated individually and valid rows saved in a transaction; Nginx upload limits and forwarded client IP handling were configured.

### mel-badd — Developer

Implemented booking and availability APIs, weekly working hours, blocked time, slot calculation, calendar and visit forms, rescheduling, cancellation, automatic visit closure and reusable form controls.

Challenges: past slots were excluded using the Africa/Casablanca time zone; overlapping visits were checked inside transactions; a scheduled job closes completed visits; Prisma relations were reconciled after merges.

## Resources

- [React](https://react.dev/) and [MDN Web Docs](https://developer.mozilla.org/)
- [Playwright](https://playwright.dev/) and [Browser Support](docs/browser-support.md)
- [NestJS](https://docs.nestjs.com/) and [Prisma](https://www.prisma.io/docs)
- [PostgreSQL](https://www.postgresql.org/docs/), [SQLite](https://www.sqlite.org/docs.html) and [pgvector](https://github.com/pgvector/pgvector)
- [FastAPI](https://fastapi.tiangolo.com/) and [Gemini API](https://ai.google.dev/gemini-api/docs)
- [WAHA](https://waha.devlike.pro/docs/) and [RAG paper](https://arxiv.org/abs/2005.11401)
- [Docker Compose](https://docs.docker.com/compose/) and [Nginx](https://nginx.org/en/docs/)
- [OWASP Cheat Sheets](https://cheatsheetseries.owasp.org/) and [RFC 4180](https://www.rfc-editor.org/rfc/rfc4180)
- 42 ft_transcendence subject, version 21.2.

### AI usage

- **zkhourba:** Claude and Codex for repetitive UI boilerplate, JWT/cookie/Prisma debugging, security review and documentation.
- **bael-bad:** Claude for explanations, debugging and reviews; Claude Code for property details, forms, photos, role-aware UI and tests from his specification.
- **ilallali:** AI assistance for learning Python/FastAPI, architecture, security, AI workflows and documentation.
- **omaezzem:** AI assistance for debugging and reviewing code in the CRM and deployment components.
- **mel-badd:** Claude Code for shared dropdowns, slot-duration validation, automatic visit closure, browser/API testing and booking documentation.

ChatGPT was used to consolidate the individual READMEs and compare them against the subject. Gemini is also a runtime component for generation, intent classification, embeddings and audio transcription.
