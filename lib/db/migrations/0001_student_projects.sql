CREATE TABLE IF NOT EXISTS "student_projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"repo_full_name" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"url" text NOT NULL,
	"homepage" text,
	"language" text,
	"topics" text[] DEFAULT '{}' NOT NULL,
	"stars" integer DEFAULT 0 NOT NULL,
	"commits_30d" integer DEFAULT 0 NOT NULL,
	"latest_message" text,
	"last_activity_at" timestamp,
	"is_owner" boolean DEFAULT true NOT NULL,
	"is_fork" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "student_projects_student_repo_uniq" UNIQUE("student_id","repo_full_name")
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "student_projects" ADD CONSTRAINT "student_projects_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "student_projects_last_activity_idx" ON "student_projects" USING btree ("last_activity_at");
