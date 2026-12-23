ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "private_contributions_30d" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "student_projects" ADD COLUMN IF NOT EXISTS "latest_commit_url" text;
