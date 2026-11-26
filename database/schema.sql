
CREATE EXTENSION IF NOT EXISTS pgcrypto;


CREATE TABLE IF NOT EXISTS "organizations" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "name" varchar(255) NOT NULL,
    "status" varchar(20) NOT NULL DEFAULT 'active',
    "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS "users" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "organization_id" uuid REFERENCES "organizations" ("id") ON DELETE CASCADE,
    "first_name" varchar(255) NOT NULL,
    "last_name" varchar(255) NOT NULL,
    "email" varchar(255) UNIQUE NOT NULL,
    "password_hash" text ,
    "token_hash" text,
    "phone" varchar(50),
    "role" varchar(20) NOT NULL DEFAULT 'owner',
    "created_at" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reset_token" text,
    "reset_token_expires_at" timestamptz,

    "onboarding_completed" boolean NOT NULL DEFAULT true,
    "google_id" varchar(255) UNIQUE,
    -- 2FA
    "two_fa" boolean NOT NULL DEFAULT false,
    "otp_hash" text,
    "otp_expires_at" timestamptz,
    "otp_attempts" integer NOT NULL DEFAULT 0,
    "otp_last_sent_at" timestamptz
);


CREATE TABLE IF NOT EXISTS "properties" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
    "title" varchar(255) NOT NULL,
    "description" text,
    "property_type" varchar(50) NOT NULL,
    "listing_type" varchar(50) NOT NULL,
    "price" decimal(14,2) NOT NULL,
    "country" varchar(100) NOT NULL,
    "city" varchar(100) NOT NULL,
    "address" text,
    "bedrooms" integer,
    "bathrooms" integer,
    "area" decimal(10,2),
    "status" varchar(50) NOT NULL DEFAULT 'available',
    "metadata" json,
    "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS "property_images" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "property_id" uuid NOT NULL REFERENCES "properties" ("id") ON DELETE CASCADE,
    "image_url" text NOT NULL,
    "display_order" integer NOT NULL DEFAULT 0,
    "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS "property_documents" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "property_id" uuid NOT NULL REFERENCES "properties" ("id") ON DELETE CASCADE,
    "content" text NOT NULL,
    "chunk_index" integer NOT NULL DEFAULT 0,
    "metadata" json,
    "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS "visitors" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
    "name" varchar(255),
    "email" varchar(255),
    "phone" varchar(50),
    "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS "conversations" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "visitor_id" uuid NOT NULL REFERENCES "visitors" ("id") ON DELETE CASCADE,
    "property_id" uuid REFERENCES "properties" ("id") ON DELETE SET NULL,
    "started_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_message_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS "messages" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "conversation_id" uuid NOT NULL REFERENCES "conversations" ("id") ON DELETE CASCADE,
    "sender_type" varchar(20) NOT NULL,
    "content" text NOT NULL,
    "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS "leads" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
    "visitor_id" uuid NOT NULL REFERENCES "visitors" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    "property_id" uuid REFERENCES "properties" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    "status" varchar(50) NOT NULL DEFAULT 'new',
    "score" integer,
    "budget" decimal(14,2),
    "notes" text,
    "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "desired_city" varchar(100),
    "bedrooms" integer
);


CREATE TABLE IF NOT EXISTS "ai_settings" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "organization_id" uuid UNIQUE NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
    "welcome_message" text,
    "qualification_questions" json,
    "booking_enabled" boolean NOT NULL DEFAULT true,
    "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS "whatsapp_sessions" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "organization_id" uuid UNIQUE NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
    "session_name" varchar(255) UNIQUE NOT NULL,
    "booking_enabled" boolean NOT NULL DEFAULT true,
    "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS "AgentAvailability" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "userId" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "startTime" timestamp NOT NULL,
    "endTime" timestamp NOT NULL
);

CREATE INDEX IF NOT EXISTS "AgentAvailability_userId_startTime_idx" ON "AgentAvailability" ("userId", "startTime");


CREATE TABLE IF NOT EXISTS "WeeklyAvailability" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "userId" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
    "dayOfWeek" integer NOT NULL,
    "startTime" text NOT NULL,
    "endTime" text NOT NULL,
    "slotDuration" integer NOT NULL DEFAULT 30
);


CREATE TABLE IF NOT EXISTS "Visit" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "userId" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "property_id" uuid NOT NULL REFERENCES "properties" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "leadId" uuid NOT NULL REFERENCES "leads" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "date_of_visit" timestamp NOT NULL,
    "status" text NOT NULL DEFAULT 'PENDING',
    "startAt" timestamp NOT NULL,
    "endAt" timestamp NOT NULL
);


CREATE TABLE IF NOT EXISTS "CalendarException" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "userId" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "startTime" timestamp NOT NULL,
    "endTime" timestamp NOT NULL,
    "reason" text
);


CREATE TABLE IF NOT EXISTS "VisitStatusHistory" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "visitId" uuid NOT NULL REFERENCES "Visit" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "status" text NOT NULL,
    "changedAt" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "property_matches" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    "lead_id" uuid NOT NULL REFERENCES "leads" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
    "property_id" uuid NOT NULL REFERENCES "properties" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
    "match_score" decimal(5,2),
    "reason" text,
    "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE ("lead_id", "property_id")
);


CREATE TABLE IF NOT EXISTS "EventType" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "title" varchar(255) NOT NULL,
    "duration" integer NOT NULL DEFAULT 30,
    "description" text,
    "isActive" boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS "NotificationLog" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "visitId" uuid NOT NULL REFERENCES "Visit" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "type" varchar(50) NOT NULL,
    "recipient" varchar(255) NOT NULL,
    "status" text NOT NULL DEFAULT 'PENDING',
    "sentAt" timestamp
);