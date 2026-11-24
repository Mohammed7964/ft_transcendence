# Database Schema

This document describes the database of **ft_transcendence**: what each table stores, how the tables are related, and which constraints protect the data.

- **Database system:** PostgreSQL 17, running in its own Docker container (`postgres`), reachable only from the backend's private Docker network.
- **Source of truth:** [`database/schema.sql`](database/schema.sql). PostgreSQL runs it automatically the first time the database volume is created (`/docker-entrypoint-initdb.d/`).
- **Access from the backend:** [Prisma ORM](https://www.prisma.io/). `apps/backend/prisma/schema.prisma` is generated from the real database with `npx prisma db pull`, then `npx prisma generate` creates the typed client used by the NestJS services.

> **Changing the schema:** edit `database/schema.sql` → `docker compose down -v` (recreates the database, **deletes all data**) → `make` → `npx prisma db pull` → `npx prisma generate`.

## Why PostgreSQL

- **Relational data:** agencies, users, clients, leads, properties and visits are strongly linked to each other. Foreign keys let the database itself guarantee that every link is valid.
- **Integrity rules in the database:** `NOT NULL`, `UNIQUE`, foreign keys and `ON DELETE` behaviours are enforced by PostgreSQL, not only by the application code.
- **Transactions:** several writes can succeed or fail together (for example, creating a visitor and their lead).
- **Exact numbers:** `decimal` types store prices and budgets without rounding errors.

## Overview

The 16 tables are organised in 5 groups. Almost every table belongs, directly or indirectly, to an **organization** (a real-estate agency).

| Group | Tables |
|---|---|
| Accounts | `organizations`, `users` |
| Properties | `properties`, `property_images`, `property_documents` |
| Clients (CRM) | `visitors`, `leads` |
| AI / WhatsApp | `conversations`, `messages`, `ai_settings`, `whatsapp_sessions` |
| Calendar / booking | `AgentAvailability`, `WeeklyAvailability`, `Visit`, `CalendarException`, `VisitStatusHistory` |

## Entity-relationship diagram

```mermaid
erDiagram
    organizations ||--o{ users : "employs"
    organizations ||--o{ properties : "lists"
    organizations ||--o{ visitors : "has contacts"
    organizations ||--o{ leads : "owns"
    organizations ||--o| ai_settings : "configures"
    organizations ||--o| whatsapp_sessions : "connects"

    properties ||--o{ property_images : "has"
    properties ||--o{ property_documents : "has"
    properties |o--o{ leads : "may concern"
    properties |o--o{ conversations : "may concern"
    properties ||--o{ Visit : "is visited in"

    visitors ||--o{ leads : "makes"
    visitors ||--o{ conversations : "chats in"
    conversations ||--o{ messages : "contains"

    users ||--o{ AgentAvailability : "is available"
    users ||--o{ WeeklyAvailability : "has weekly rules"
    users ||--o{ CalendarException : "is unavailable"
    users ||--o{ Visit : "conducts"
    leads ||--o{ Visit : "leads to"
    Visit ||--o{ VisitStatusHistory : "records"

    organizations {
        uuid id PK
        varchar name
        varchar status
    }
    users {
        uuid id PK
        uuid organization_id FK
        varchar email UK
        text password_hash
        varchar role
        boolean two_fa
    }
    properties {
        uuid id PK
        uuid organization_id FK
        varchar title
        decimal price
        varchar city
        varchar status
    }
    property_images {
        uuid id PK
        uuid property_id FK
        text image_url
    }
    property_documents {
        uuid id PK
        uuid property_id FK
        text content
    }
    visitors {
        uuid id PK
        uuid organization_id FK
        varchar name
        varchar phone
    }
    leads {
        uuid id PK
        uuid organization_id FK
        uuid visitor_id FK
        uuid property_id FK
        varchar status
        decimal budget
    }
    conversations {
        uuid id PK
        uuid visitor_id FK
        uuid property_id FK
    }
    messages {
        uuid id PK
        uuid conversation_id FK
        varchar sender_type
        text content
    }
    ai_settings {
        uuid id PK
        uuid organization_id FK,UK
    }
    whatsapp_sessions {
        uuid id PK
        uuid organization_id FK,UK
        varchar session_name UK
    }
    AgentAvailability {
        uuid id PK
        uuid userId FK
        timestamp startTime
        timestamp endTime
    }
    WeeklyAvailability {
        uuid id PK
        uuid userId FK
        integer dayOfWeek
        integer slotDuration
    }
    Visit {
        uuid id PK
        uuid userId FK
        uuid property_id FK
        uuid leadId FK
        timestamp startAt
        text status
    }
    CalendarException {
        uuid id PK
        uuid userId FK
        timestamp startTime
        timestamp endTime
    }
    VisitStatusHistory {
        uuid id PK
        uuid visitId FK
        text status
    }
```

Legend: `||--o{` one-to-many, `||--o|` one-to-zero-or-one, `|o--o{` optional parent (the foreign key can be `NULL`).

## Tables

### Accounts

#### `organizations`: a real-estate agency

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | primary key, default `gen_random_uuid()` |
| `name` | `varchar(255)` | not null |
| `status` | `varchar(20)` | not null, default `'active'` |
| `created_at`, `updated_at` | `timestamp` | not null, default now |

Created at sign-up. It is the root of the **multi-tenancy** model: its `id` is stored in the user's JWT (`organizationId`), and every query of the backend is filtered with it, so an agency only ever sees its own data.

#### `users`: a person who logs in (agency staff)

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | primary key |
| `organization_id` | `uuid` | foreign key → `organizations.id`, **`ON DELETE CASCADE`**, nullable |
| `first_name`, `last_name` | `varchar(255)` | not null |
| `email` | `varchar(255)` | **unique**, not null |
| `password_hash` | `text` | not null (bcrypt hash, never the plain password) |
| `token_hash` | `text` | hash of the current refresh token |
| `phone` | `varchar(50)` | |
| `role` | `varchar(20)` | not null, default `'owner'` (`owner`, `moderator`, `staff`) |
| `reset_token`, `reset_token_expires_at` | `text`, `timestamptz` | password reset |
| `two_fa` | `boolean` | not null, default `false` |
| `otp_hash`, `otp_expires_at`, `otp_attempts`, `otp_last_sent_at` | | 2FA one-time codes (attempts default `0`) |
| `created_at`, `updated_at` | `timestamptz` | not null, default now |

- The `UNIQUE` constraint on `email` makes two accounts with the same email impossible, even under concurrent sign-ups.
- Dates use `timestamptz` (with time zone) because they are compared with "now" for token and code expiry.

### Properties

#### `properties`: a house or flat listed by an agency

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | primary key |
| `organization_id` | `uuid` | not null, foreign key → `organizations.id`, **`ON DELETE CASCADE`** |
| `title` | `varchar(255)` | not null |
| `description`, `address` | `text` | |
| `property_type`, `listing_type` | `varchar(50)` | not null (e.g. villa / sale) |
| `price` | `decimal(14,2)` | not null, exact amount |
| `country`, `city` | `varchar(100)` | not null |
| `bedrooms`, `bathrooms` | `integer` | |
| `area` | `decimal(10,2)` | |
| `status` | `varchar(50)` | not null, default `'available'` |
| `metadata` | `json` | free-form extra data |
| `created_at`, `updated_at` | `timestamp` | not null, default now |

#### `property_images` and `property_documents`

| Table | Key columns | Constraints |
|---|---|---|
| `property_images` | `image_url` (text), `display_order` (int, default 0) | `property_id` not null → `properties.id`, **`ON DELETE CASCADE`** |
| `property_documents` | `content` (text), `chunk_index` (int, default 0), `metadata` (json) | `property_id` not null → `properties.id`, **`ON DELETE CASCADE`** |

`property_documents` stores pieces of text about a property, used by the AI service to answer questions.

### Clients (CRM)

The CRM separates **who** a client is from **what** they want:

#### `visitors`: a client (a person who contacted the agency)

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | primary key |
| `organization_id` | `uuid` | not null, foreign key → `organizations.id`, **`ON DELETE CASCADE`** |
| `name`, `email` | `varchar(255)` | optional |
| `phone` | `varchar(50)` | optional (stored as text: `+`, leading zeros) |
| `created_at`, `updated_at` | `timestamp` | not null, default now |

Visitors never log in. They are created by an agent in the CRM or by the WhatsApp AI. Inside one agency, the backend identifies a person by their **phone number**: adding a lead for a known phone reuses the same visitor.

#### `leads`: one request from a client ("a flat in Marrakech, 2 bedrooms, 250 000")

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | primary key |
| `organization_id` | `uuid` | not null, foreign key → `organizations.id`, **`ON DELETE CASCADE`** |
| `visitor_id` | `uuid` | not null, foreign key → `visitors.id`, `ON DELETE NO ACTION` |
| `property_id` | `uuid` | optional, foreign key → `properties.id`, `ON DELETE NO ACTION` |
| `status` | `varchar(50)` | not null (pipeline: `New`, `Contacted`, `Interested`, `Visit Scheduled`, `Closed`, `Lost`) |
| `score` | `integer` | optional (AI) |
| `budget` | `decimal(14,2)` | optional, exact amount |
| `desired_city` | `varchar(100)` | optional |
| `bedrooms` | `integer` | optional |
| `notes` | `text` | optional |
| `created_at`, `updated_at` | `timestamp` | not null, default now |

- **One visitor → many leads** (one-to-many): a person can come back with new requests without duplicating their contact details (normalization).
- `leads` keeps its own `organization_id` so the CRM can filter leads directly by agency, without going through `visitors`.
- `visitor_id` uses `NO ACTION`: a person cannot be deleted while they still have requests, so no lead can point to a missing person.
- The allowed status values are validated by the backend (`400` otherwise).

### AI / WhatsApp

| Table | Purpose | Key constraints |
|---|---|---|
| `conversations` | a WhatsApp chat with a visitor | `visitor_id` not null → `visitors.id`, **`ON DELETE CASCADE`**; `property_id` optional → `properties.id`, **`ON DELETE SET NULL`** |
| `messages` | one message of a conversation (`sender_type`: visitor or AI) | `conversation_id` not null → `conversations.id`, **`ON DELETE CASCADE`** |
| `ai_settings` | the AI configuration of an agency (welcome message, questions, booking enabled) | `organization_id` **unique**, not null → `organizations.id`, **`ON DELETE CASCADE`** |
| `whatsapp_sessions` | the WhatsApp connection of an agency | `organization_id` **unique**, not null → `organizations.id`, **`ON DELETE CASCADE`**; `session_name` **unique** |

The `UNIQUE` constraint on `organization_id` turns `ai_settings` and `whatsapp_sessions` into **one-to-one** relations: an agency has at most one of each.

### Calendar / booking

| Table | Purpose | Key constraints |
|---|---|---|
| `AgentAvailability` | a time slot when an agent is free | `userId` not null → `users.id`, **`ON DELETE CASCADE`**; **index** on (`userId`, `startTime`) |
| `WeeklyAvailability` | an agent's recurring weekly rules (`dayOfWeek`, start/end, `slotDuration` default 30) | `userId` not null → `users.id`, **`ON DELETE CASCADE`** |
| `CalendarException` | a time when an agent is not available (`reason`) | `userId` not null → `users.id`, **`ON DELETE CASCADE`** |
| `Visit` | an appointment: agent + property + lead + time (`status` default `'PENDING'`) | `userId` → `users.id`, `property_id` → `properties.id`, `leadId` → `leads.id`, all not null and **`ON DELETE CASCADE`** |
| `VisitStatusHistory` | every status change of a visit | `visitId` not null → `Visit.id`, **`ON DELETE CASCADE`** |

The index on `AgentAvailability(userId, startTime)` speeds up the most common query: the free slots of one agent in a time range.

## Constraints summary

| Constraint | Where | What it guarantees |
|---|---|---|
| **Primary keys** (`uuid`, `gen_random_uuid()` from the `pgcrypto` extension) | every table | each row has a unique, non-guessable id (no `/leads/1`, `/leads/2`) |
| **Foreign keys** | 22 relations | a row can only point to a row that exists |
| **`UNIQUE`** | `users.email`, `ai_settings.organization_id`, `whatsapp_sessions.organization_id`, `whatsapp_sessions.session_name` | no duplicate accounts; one AI configuration and one WhatsApp session per agency |
| **`NOT NULL`** | ids, names, prices, owners of each row… | required data can never be missing |
| **`DEFAULT`** | ids, dates, statuses, counters, flags | sensible values when none is given |
| **Index** | `AgentAvailability(userId, startTime)` | fast availability searches |

## Delete behaviour

`ON DELETE` decides what happens to child rows when their parent is deleted:

- **`CASCADE`:** the children are deleted too.
- **`SET NULL`:** the children are kept, and their foreign key becomes `NULL`.
- **`NO ACTION`:** PostgreSQL refuses to delete the parent while children still point to it.

Deleting an **organization** (owner only, after password confirmation) removes the whole agency in one statement, through the cascade chain:

```
organizations
├── users ── AgentAvailability, WeeklyAvailability, CalendarException, Visit ── VisitStatusHistory
├── properties ── property_images, property_documents, Visit
├── visitors ── conversations ── messages
├── leads ── Visit
├── ai_settings
└── whatsapp_sessions
```

Other agencies are never affected, because every cascade follows the `organization_id` links of the deleted agency only.

`NO ACTION` is kept where deleting would silently lose important data: a visitor with leads cannot be deleted on their own, and a property referenced by a lead cannot be deleted on its own (properties are archived with a `status` instead of being deleted).

`conversations.property_id` uses `SET NULL`: if a property disappears, the chat history is kept but no longer points to it. When the whole organization is deleted, the conversation is deleted anyway through its visitor.

This behaviour was tested on PostgreSQL with two agencies that each had a user, a property with images and documents, a visitor, a conversation with messages, a lead, a visit and its history: deleting Agency A removed all of its rows, and every row of Agency B was still there.

## Relationship summary

| Relation | Type |
|---|---|
| organization → users, properties, visitors, leads | one-to-many |
| organization → ai_settings, whatsapp_sessions | one-to-one (unique foreign key) |
| property → images, documents, visits | one-to-many |
| property → leads, conversations | one-to-many, optional on the child side (`property_id` can be `NULL`) |
| visitor → leads, conversations | one-to-many |
| conversation → messages | one-to-many |
| user → availability slots, weekly rules, exceptions, visits | one-to-many |
| lead → visits | one-to-many |
| visit → status history | one-to-many |
