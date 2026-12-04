ALTER TABLE "user" ADD COLUMN "sleeping" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
UPDATE "user" SET "last_seen_at" = (SELECT max("updated_at") AT TIME ZONE 'UTC' FROM "session" WHERE "session"."user_id" = "user"."id");
