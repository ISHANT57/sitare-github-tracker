import { describe, it, expect } from "vitest";
import { batchLabel, escapeXml, renderCard, renderUnavailableCard } from "./portfolioCard";

const data = { name: "Asha Rao", username: "asha", batch: "2027", score: 123.6, commits30: 42, streak: 5, topLanguages: ["TypeScript", "Python"], radarOverall: 71, rank: 3, of: 140 };

describe("renderCard", () => {
  it("shows the headline numbers", () => {
    const svg = renderCard(data);
    expect(svg).toContain("Asha Rao");
    expect(svg).toContain("@asha");
    expect(svg).toContain(">124<"); // rounded score
    expect(svg).toContain("#3 of 140");
    expect(svg).toContain("TypeScript · Python");
    expect(svg).toContain("profile 71/100");
  });
  it("escapes anything a student controls", () => {
    const svg = renderCard({ ...data, name: `<script>alert("x")</script>`, topLanguages: ["C&C"] });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).toContain("C&amp;C");
  });
  it("is a well-formed svg in both themes", () => {
    for (const theme of ["dark", "light"] as const) {
      const svg = renderCard(data, theme);
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg.trimEnd().endsWith("</svg>")).toBe(true);
    }
  });
  it("copes with a brand-new student", () => {
    const svg = renderCard({ ...data, topLanguages: [], rank: null, of: null, radarOverall: null });
    expect(svg).toContain("No languages yet");
    expect(svg).toContain("n/a");
  });
  it("has a safe placeholder for private profiles", () => {
    expect(renderUnavailableCard()).toContain("not public");
  });
});

describe("escapeXml", () => {
  it("escapes the five XML characters", () => {
    expect(escapeXml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});

describe("batchLabel", () => {
  it("does not repeat the word Batch", () => {
    expect(batchLabel("Batch 2027")).toBe("Batch 2027");
    expect(batchLabel("2028")).toBe("Batch 2028");
    expect(renderCard({ ...data, batch: "Batch 2027" })).not.toContain("Batch Batch");
  });
});
