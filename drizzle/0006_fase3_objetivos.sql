CREATE TYPE "public"."goal_metric" AS ENUM('manual', 'horas', 'sesiones', 'tareas');--> statement-breakpoint
CREATE TABLE "goal_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_reviews_user_id_week_start_unique" UNIQUE("user_id","week_start")
);
--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "goal_id" uuid;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "metric" "goal_metric" DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "current" numeric DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "subject_id" uuid;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "priority" "priority" DEFAULT 'media' NOT NULL;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "done_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "goal_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "goal_reviews" ADD CONSTRAINT "goal_reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_parent_id_goals_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goals_user_id_level_period_start_index" ON "goals" USING btree ("user_id","level","period_start");--> statement-breakpoint
-- Toda tabla nueva con RLS (en Supabase, sin RLS se podría leer con la clave pública)
ALTER TABLE "goal_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Tareas ya completadas: se toma su fecha de creación como fecha de completado
UPDATE "tasks" SET "done_at" = "created_at" WHERE "done" = true AND "done_at" IS NULL;
