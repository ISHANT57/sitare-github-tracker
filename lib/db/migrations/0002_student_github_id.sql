ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "github_id" bigint;--> statement-breakpoint
-- Backfill from saved avatar URLs (avatars.githubusercontent.com/u/<id>), so
-- students synced before this change can already be followed after a rename.
-- An id shared by two rows is left empty to keep the unique index valid.
UPDATE "students" AS s
SET "github_id" = d.gid
FROM (
	SELECT id, gid, count(*) OVER (PARTITION BY gid) AS n
	FROM (
		SELECT id, (substring(avatar_url FROM 'avatars\.githubusercontent\.com/u/([0-9]+)'))::bigint AS gid
		FROM "students"
		WHERE "github_id" IS NULL AND avatar_url ~ 'avatars\.githubusercontent\.com/u/[0-9]+'
	) AS parsed
) AS d
WHERE s.id = d.id AND d.n = 1
	AND NOT EXISTS (SELECT 1 FROM "students" o WHERE o."github_id" = d.gid);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "students_github_id_uniq" ON "students" USING btree ("github_id");
