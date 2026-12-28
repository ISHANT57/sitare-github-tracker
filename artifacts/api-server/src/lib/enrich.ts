/**
 * Loaders shared by several routes: the cohort radar, project health and
 * outside contributions. Network-backed results are cached so a profile view,
 * a PDF report and a portfolio page do not each cost GitHub quota.
 */
import { db, studentProjectsTable, type Student } from "@workspace/db";
import { and, desc, eq } from "drizzle-orm";
import { TtlCache } from "./cache";
import { todayStr, daysAgoStr } from "./dateUtils";
import { activitySince, listStudents, toActivityLite } from "./queries";
import { buildRadarRaw, computeRadar, type RadarProfile } from "./devRadar";
import { collectRepoSignals, scoreProjectHealth, type ProjectHealth } from "./projectHealth";
import { fetchOutsideContributions, type OutsideContributions } from "./outside";
import { storedOutside } from "./openSource";
import { runConcurrent } from "./sync";
import { logger } from "./logger";
import { config } from "./config";

/** Radar for every active student, plus any extra students asked for (e.g. an archived one). */
export async function loadRadar(extra: Student[] = []): Promise<Map<number, RadarProfile>> {
  const today = todayStr();
  const active = await listStudents(undefined, true);
  const cohort = [...active, ...extra.filter((e) => !active.some((a) => a.id === e.id))];
  const rows = await activitySince(daysAgoStr(89));
  const languagesByStudent = new Map<number, string[][]>();
  for (const r of rows) {
    if (r.languages.length === 0) continue;
    languagesByStudent.set(r.studentId, [...(languagesByStudent.get(r.studentId) ?? []), r.languages]);
  }
  const raws = buildRadarRaw(
    cohort.map((s) => ({ studentId: s.id, stars: s.totalStars, languages: languagesByStudent.get(s.id) ?? [] })),
    toActivityLite(rows),
    today,
    config.commitDailyCap,
  );
  return computeRadar(raws);
}

const healthCache = new TtlCache<ProjectHealth | null>(12 * 60 * 60 * 1000, 2000);

/** Health for each of a student's own, non-fork projects (at most 6). */
export async function loadProjectHealth(student: Pick<Student, "id">): Promise<ProjectHealth[]> {
  const projects = await db
    .select()
    .from(studentProjectsTable)
    .where(and(eq(studentProjectsTable.studentId, student.id), eq(studentProjectsTable.isOwner, true), eq(studentProjectsTable.isFork, false)))
    .orderBy(desc(studentProjectsTable.commits30d))
    .limit(6);
  const results = await runConcurrent(
    projects.map((p) => () =>
      healthCache
        .getOrLoad(p.repoFullName.toLowerCase(), async () => {
          try {
            const signals = await collectRepoSignals(p.repoFullName);
            // Fall back to what the sync already stored if GitHub cannot be reached.
            return scoreProjectHealth(
              signals ?? {
                fullName: p.repoFullName,
                description: p.description,
                homepage: p.homepage,
                topics: p.topics,
                licenseSpdx: null,
                archived: false,
                isFork: p.isFork,
                pushedAt: p.lastActivityAt?.toISOString() ?? null,
                rootFiles: null,
                hasWorkflows: null,
              },
            );
          } catch (err) {
            logger.warn({ err, repo: p.repoFullName }, "Project health lookup failed");
            return null;
          }
        })
        .catch(() => null),
    ),
    3,
  );
  return results.filter((h): h is ProjectHealth => h !== null);
}

const outsideCache = new TtlCache<OutsideContributions>(6 * 60 * 60 * 1000, 500);

/**
 * Outside contributions for a profile or report. Uses the stored open-source
 * data (refreshed daily) once it exists; before the first open-source sync it
 * falls back to a live, cached GitHub search.
 */
export async function loadOutside(username: string): Promise<OutsideContributions> {
  const stored = await storedOutside(username);
  if (stored) return stored;
  return outsideCache.getOrLoad(username.toLowerCase(), () => fetchOutsideContributions(username));
}
