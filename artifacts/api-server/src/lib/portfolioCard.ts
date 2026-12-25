/**
 * The embeddable SVG card students can put in their GitHub profile README.
 * Pure string building; every dynamic value is escaped.
 */
export interface CardData {
  name: string;
  username: string;
  batch: string;
  score: number;
  commits30: number;
  streak: number;
  topLanguages: string[];
  radarOverall: number | null;
  rank: number | null;
  of: number | null;
}

export type CardTheme = "dark" | "light";

const THEMES: Record<CardTheme, { bg: string; border: string; text: string; muted: string; accent: string }> = {
  dark: { bg: "#0d1117", border: "#30363d", text: "#e6edf3", muted: "#8b949e", accent: "#f0883e" },
  light: { bg: "#ffffff", border: "#d0d7de", text: "#1f2328", muted: "#656d76", accent: "#c2410c" },
};

/** "Batch 2027" stays as is; a bare "2027" becomes "Batch 2027". */
export function batchLabel(batch: string): string {
  return /^batch\b/i.test(batch.trim()) ? batch.trim() : `Batch ${batch.trim()}`;
}

export function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

function clip(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

export function renderCard(d: CardData, theme: CardTheme = "dark"): string {
  const t = THEMES[theme];
  const stat = (x: number, label: string, value: string) =>
    `<text x="${x}" y="98" font-size="22" font-weight="700" fill="${t.text}">${escapeXml(value)}</text>` +
    `<text x="${x}" y="118" font-size="11" fill="${t.muted}">${escapeXml(label)}</text>`;
  const rank = d.rank && d.of ? `#${d.rank} of ${d.of}` : "n/a";
  const langs = d.topLanguages.length ? d.topLanguages.slice(0, 3).join(" · ") : "No languages yet";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="168" viewBox="0 0 460 168" role="img" aria-label="${escapeXml(d.name)} on Sitare GitHub Tracker">
<style>text{font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif}</style>
<rect x="0.5" y="0.5" width="459" height="167" rx="10" fill="${t.bg}" stroke="${t.border}"/>
<text x="24" y="38" font-size="18" font-weight="700" fill="${t.text}">${escapeXml(clip(d.name, 28))}</text>
<text x="24" y="58" font-size="12" fill="${t.muted}">@${escapeXml(d.username)} · ${escapeXml(batchLabel(d.batch))}</text>
<text x="436" y="38" font-size="11" text-anchor="end" fill="${t.accent}">Sitare GitHub Tracker</text>
${stat(24, "Score", String(Math.round(d.score)))}
${stat(120, "Commits (30d)", String(d.commits30))}
${stat(236, "Day streak", String(d.streak))}
${stat(330, "Cohort rank", rank)}
<text x="24" y="150" font-size="12" fill="${t.muted}">${escapeXml(clip(langs, 48))}${d.radarOverall !== null ? `  ·  profile ${d.radarOverall}/100` : ""}</text>
</svg>`;
}

export function renderUnavailableCard(theme: CardTheme = "dark"): string {
  const t = THEMES[theme];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="80" viewBox="0 0 460 80" role="img" aria-label="Card not available">
<rect x="0.5" y="0.5" width="459" height="79" rx="10" fill="${t.bg}" stroke="${t.border}"/>
<text x="24" y="38" font-family="Segoe UI,Arial,sans-serif" font-size="14" fill="${t.text}">This profile is not public.</text>
<text x="24" y="58" font-family="Segoe UI,Arial,sans-serif" font-size="12" fill="${t.muted}">The student can turn the card on from their profile page.</text>
</svg>`;
}
