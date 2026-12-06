ALTER TABLE "recurring_series" ALTER COLUMN "weekdays" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "recurring_series" DROP COLUMN "weekday";