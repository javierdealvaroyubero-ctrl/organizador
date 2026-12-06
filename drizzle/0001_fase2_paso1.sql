CREATE TABLE "availability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"weekday" integer NOT NULL,
	"start_min" integer NOT NULL,
	"end_min" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "change_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"summary" text NOT NULL,
	"source" text DEFAULT 'usuario' NOT NULL,
	"entries" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "all_day" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "end_date" date;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "priority" "priority" DEFAULT 'media' NOT NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "due_date" date;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "preferences" ADD COLUMN "break_min" integer DEFAULT 15 NOT NULL;--> statement-breakpoint
ALTER TABLE "preferences" ADD COLUMN "max_planned_min_per_day" integer DEFAULT 240 NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring_series" ADD COLUMN "weekdays" integer[];--> statement-breakpoint
ALTER TABLE "availability" ADD CONSTRAINT "availability_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_log" ADD CONSTRAINT "change_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "availability_user_id_index" ON "availability" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "change_log_user_id_created_at_index" ON "change_log" USING btree ("user_id","created_at");--> statement-breakpoint
-- Conversión de datos: cada serie existente se repite en su único día.
UPDATE "recurring_series" SET "weekdays" = ARRAY["weekday"] WHERE "weekdays" IS NULL;--> statement-breakpoint
-- Disponibilidad por defecto para usuarios existentes: tardes entre semana y fines de semana.
INSERT INTO "availability" ("user_id", "weekday", "start_min", "end_min")
SELECT u."id", d.wd, d.s, d.e FROM "users" u
CROSS JOIN (VALUES (0,960,1290),(1,960,1290),(2,960,1290),(3,960,1290),(4,960,1290),(5,600,810),(5,960,1260),(6,600,810),(6,960,1260)) AS d(wd, s, e);
