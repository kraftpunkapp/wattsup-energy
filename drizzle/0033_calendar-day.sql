CREATE TABLE "calendar_day" (
	"calendar" text NOT NULL,
	"date" date NOT NULL,
	"special" boolean NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_day_calendar_date_pk" PRIMARY KEY("calendar","date")
);
