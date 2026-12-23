-- Initial schema. Written to be idempotent (IF NOT EXISTS / guarded
-- constraints) so databases created earlier with `drizzle-kit push` can adopt
-- versioned migrations without manual steps.
CREATE TABLE IF NOT EXISTS "students" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"username" text NOT NULL,
	"batch" text NOT NULL,
	"avatar_url" text,
	"bio" text,
	"total_commits" integer DEFAULT 0 NOT NULL,
	"total_repos" integer DEFAULT 0 NOT NULL,
	"total_stars" integer DEFAULT 0 NOT NULL,
	"total_prs" integer DEFAULT 0 NOT NULL,
	"total_prs_merged" integer DEFAULT 0 NOT NULL,
	"score" real DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_sync_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "students_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "daily_activity" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"date" date NOT NULL,
	"commits" integer DEFAULT 0 NOT NULL,
	"repos_created" integer DEFAULT 0 NOT NULL,
	"stars_received" integer DEFAULT 0 NOT NULL,
	"pull_requests" integer DEFAULT 0 NOT NULL,
	"pull_requests_merged" integer DEFAULT 0 NOT NULL,
	"issues_opened" integer DEFAULT 0 NOT NULL,
	"score" real DEFAULT 0 NOT NULL,
	"languages" text[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "daily_activity_student_date_uniq" UNIQUE("student_id","date")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "insights" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"week_start" text NOT NULL,
	"summary" text NOT NULL,
	"strengths" text NOT NULL,
	"weaknesses" text NOT NULL,
	"suggestions" text NOT NULL,
	"generated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "goals" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"weekly_commit_target" integer DEFAULT 0 NOT NULL,
	"weekly_pr_target" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "goals_student_id_unique" UNIQUE("student_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "scoring_config" (
	"id" serial PRIMARY KEY NOT NULL,
	"commit_weight" real DEFAULT 2 NOT NULL,
	"star_weight" real DEFAULT 3 NOT NULL,
	"pr_weight" real DEFAULT 4 NOT NULL,
	"issue_weight" real DEFAULT 1 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"target" text,
	"details" jsonb,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sync_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"trigger" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"succeeded" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "daily_activity" ADD CONSTRAINT "daily_activity_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "insights" ADD CONSTRAINT "insights_username_students_username_fk" FOREIGN KEY ("username") REFERENCES "public"."students"("username") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "goals" ADD CONSTRAINT "goals_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "students_batch_idx" ON "students" USING btree ("batch");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "daily_activity_date_idx" ON "daily_activity" USING btree ("date");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_created_at_idx" ON "audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sync_runs_started_at_idx" ON "sync_runs" USING btree ("started_at");