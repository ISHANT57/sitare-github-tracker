CREATE TABLE "open_source_prs" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"pr_url" text NOT NULL,
	"title" text NOT NULL,
	"repo" text NOT NULL,
	"repo_owner" text NOT NULL,
	"repo_stars" integer DEFAULT 0 NOT NULL,
	"repo_language" text,
	"repo_description" text,
	"merged_at" timestamp with time zone NOT NULL,
	"additions" integer DEFAULT 0 NOT NULL,
	"deletions" integer DEFAULT 0 NOT NULL,
	"labels" text[] DEFAULT '{}' NOT NULL,
	"programs" text[] DEFAULT '{}' NOT NULL,
	"kind" text DEFAULT 'external' NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "open_source_prs_pr_url_unique" UNIQUE("pr_url")
);
--> statement-breakpoint
ALTER TABLE "open_source_prs" ADD CONSTRAINT "open_source_prs_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "open_source_prs_student_idx" ON "open_source_prs" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "open_source_prs_repo_idx" ON "open_source_prs" USING btree ("repo");--> statement-breakpoint
CREATE INDEX "open_source_prs_merged_idx" ON "open_source_prs" USING btree ("merged_at");