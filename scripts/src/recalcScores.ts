import { db, studentsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

// Score formula: totalRepos*5 + totalStars*3 + totalCommits*2
function calculateScore(commits: number, repos: number, stars: number, prs = 0, issues = 0) {
  return commits * 2 + repos * 5 + stars * 3 + prs * 4 + issues * 1;
}

async function main() {
  const students = await db.select().from(studentsTable);
  console.log(`Recalculating scores for ${students.length} students...`);

  for (const s of students) {
    const newScore = calculateScore(s.totalCommits, s.totalRepos, s.totalStars);
    await db.update(studentsTable).set({ score: newScore }).where(eq(studentsTable.id, s.id));
  }

  console.log(`Done. Updated ${students.length} students.`);

  const sorted = (await db.select().from(studentsTable))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  console.log("\nTop 10 (formula: repos×5 + stars×3 + commits×2):");
  sorted.forEach((s, i) =>
    console.log(
      `${i + 1}. ${s.name.padEnd(25)} repos:${s.totalRepos} stars:${s.totalStars} commits:${s.totalCommits} → score:${s.score}`
    )
  );

  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
