import { describe, expect, it } from "vitest";
import type { WeekAggregate } from "@hearth/engine";
import { weekLines, sentSummary } from "../src/app/shareSummary";
import { readableWeek } from "../src/app/labels";

const week: WeekAggregate = {
  isoWeek: "2026-W40",
  daysWithData: 7,
  indexMean: 0.24,
  daysElevated: 0,
  domainMeans: { activity: 0.19, rhythm: 0.24, sleep: 0.12, body: 0.4, mobility: 0.27 },
  topContributors: ["home_stay", "resting_hr", "walking_speed"],
  ema: { n: 2, mood_low: 2, enjoyment: 3.5, energy: 4.5 },
  phq2: null,
  phq9: null,
  phq9Flagged: null,
  contexts: [],
  markerMeans: null,
  note: null,
};

/** A request body the way the router sends task D: the user message holds the input after "Input:". */
const body = (weeks: WeekAggregate[]) =>
  JSON.stringify({
    contents: [{ role: "user", parts: [{ text: `Input:\n${JSON.stringify({ variant: "full", "number of weeks": weeks.length, weeks: weeks.map((w) => readableWeek(w)) })}\n\nReturn only JSON that matches the schema.` }] }],
    generationConfig: { responseMimeType: "application/json" },
  });

describe("what is shared, in plain words", () => {
  it("names every part of the weekly summary and what is not in it", () => {
    const lines = weekLines(week);
    expect(lines[0]).toBe("The week of 28 Sept: 7 days with data");
    expect(lines).toContain("Change from your usual pattern: 0.24, with 0 days that looked different");
    expect(lines.find((l) => l.startsWith("Change by area:"))).toBe("Change by area: heart 0.4, places 0.27, daily rhythm 0.24, activity 0.19, sleep 0.12");
    expect(lines.find((l) => l.startsWith("Signals that moved most:"))).toContain("Resting heart rate");
    expect(lines).toContain("Check-ins: 2 answered · feeling down 2 of 7 · enjoyment 3.5 of 7 · energy 4.5 of 7");
    expect(lines[lines.length - 1]).toBe("Not included: your notes in your own words, places, names or exact dates.");
  });
  it("says so when an approved note in the person's own words is included", () => {
    const lines = weekLines({ ...week, note: { themes: ["activity"], text: "A quieter week." }, contexts: ["holiday"], phq9: 6, phq9Flagged: false });
    expect(lines).toContain("A note you approved, in your own words: “A quieter week.”");
    expect(lines.find((l) => l.startsWith("What was going on:"))).toBeTruthy();
    expect(lines).toContain("PHQ-9 score: 6");
    expect(lines[lines.length - 1]).toBe("Not included: places, names or exact dates.");
  });
  it("summarises a ledger payload from the exact request, without notes when there were none", () => {
    const s = sentSummary(body([{ ...week, isoWeek: "2026-W39" }, week]), 8607);
    expect(s).toBe("Sent to Gemini in the cloud: 2 weekly summaries (21 Sept to 28 Sept), which length of answer, plus Hearth's instructions for the model. Numbers and labels only: no notes in your own words, places, names or exact dates.");
    expect(sentSummary(body([{ ...week, note: { themes: [], text: "Tired." } }]), 100)).toContain("It includes a note you approved.");
  });
  it("falls back to the size when a payload cannot be read", () => {
    expect(sentSummary("not json", 12)).toBe("12 bytes were sent; open the exact request to see them.");
    expect(sentSummary(null, 0)).toBe("Nothing was sent.");
  });
});
