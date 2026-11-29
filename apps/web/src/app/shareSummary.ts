// What is shared with the cloud, in plain words. Built in code from the exact same data that is
// sent (never by a model), so the readable view stays honest; the exact JSON stays one tap away.
import type { WeekAggregate } from "@hearth/engine";
import { CONTEXT_LABEL, DOMAIN_NAME, featureLabel, weekLabel } from "./labels";

const num = (x: number | null | undefined, digits = 2) => (x === null || x === undefined ? "–" : String(Math.round(x * 10 ** digits) / 10 ** digits));

/** One line per kind of thing in the weekly summary, and a last line on what is not in it. */
export function weekLines(w: WeekAggregate): string[] {
  const lines: string[] = [];
  const week = weekLabel(w.isoWeek);
  lines.push(`${week[0].toUpperCase()}${week.slice(1)}: ${w.daysWithData} ${w.daysWithData === 1 ? "day" : "days"} with data`);
  lines.push(`Change from your usual pattern: ${num(w.indexMean)}, with ${w.daysElevated} ${w.daysElevated === 1 ? "day" : "days"} that looked different`);
  const areas = Object.entries(w.domainMeans)
    .filter(([, v]) => v !== undefined)
    .sort((a, b) => (b[1] as number) - (a[1] as number))
    .map(([k, v]) => `${DOMAIN_NAME[k as keyof typeof DOMAIN_NAME] ?? k} ${num(v as number)}`);
  if (areas.length) lines.push(`Change by area: ${areas.join(", ")}`);
  const signals = [...new Set(w.topContributors.map((f) => featureLabel(f)))];
  if (signals.length) lines.push(`Signals that moved most: ${signals.join(", ")}`);
  if (w.ema.n > 0) lines.push(`Check-ins: ${w.ema.n} answered · feeling down ${num(w.ema.mood_low, 1)} of 7 · enjoyment ${num(w.ema.enjoyment, 1)} of 7 · energy ${num(w.ema.energy, 1)} of 7`);
  else lines.push("Check-ins: none answered");
  if (w.phq2 !== null) lines.push(`PHQ-2 score: ${w.phq2}`);
  if (w.phq9 !== null) lines.push(`PHQ-9 score: ${w.phq9}${w.phq9Flagged ? " (item 9 above 0)" : ""}`);
  if (w.contexts.length) lines.push(`What was going on: ${w.contexts.map((c) => CONTEXT_LABEL[c] ?? c).join(", ")}`);
  if (w.markerMeans) lines.push("Language markers from your notes: four numbers from 0 to 3 (not the words)");
  if (w.note) lines.push(`A note you approved, in your own words: “${w.note.text}”`);
  lines.push(w.note ? "Not included: places, names or exact dates." : "Not included: your notes in your own words, places, names or exact dates.");
  return lines;
}

/** The parts of a model input, by key, in plain words. */
const INPUT_PART: Record<string, string> = {
  weeks: "weekly summaries",
  "number of weeks": "how many weeks",
  "signs the person watches for": "the signs you chose to watch for",
  variant: "which length of answer",
};

/**
 * A ledger payload (the exact request bodies sent to the cloud, one per attempt) in one or two
 * plain sentences. Falls back to its size when the body cannot be read.
 */
export function sentSummary(payload: string | null, bytes: number): string {
  if (!payload) return "Nothing was sent.";
  for (const body of payload.split("\n")) {
    try {
      const req = JSON.parse(body) as { contents?: { parts?: { text?: string }[] }[] };
      const text = (req.contents ?? []).flatMap((c) => c.parts ?? []).map((p) => p.text ?? "").join("\n");
      const m = text.match(/Input:\n([\s\S]*?)\n\nReturn only JSON/);
      if (!m) continue;
      const input = JSON.parse(m[1]) as Record<string, unknown>;
      const parts: string[] = [];
      const weeks = Array.isArray(input.weeks) ? (input.weeks as Record<string, unknown>[]) : [];
      if (weeks.length) {
        const labels = weeks.map((w) => String(w.week ?? "")).filter(Boolean);
        const range = labels.length > 1 ? `${labels[0].replace(/^the week of /, "")} to ${labels[labels.length - 1].replace(/^the week of /, "")}` : (labels[0] ?? "").replace(/^the /, "");
        parts.push(`${weeks.length} weekly ${weeks.length === 1 ? "summary" : "summaries"} (${range})`);
      }
      for (const k of Object.keys(input)) if (k !== "weeks" && k !== "number of weeks") parts.push(INPUT_PART[k] ?? k);
      const ownWords = weeks.some((w) => w["note in the person's own words"]);
      return `Sent to Gemini in the cloud: ${parts.join(", ")}, plus Hearth's instructions for the model. ${ownWords ? "It includes a note you approved." : "Numbers and labels only: no notes in your own words, places, names or exact dates."}`;
    } catch {
      // not this body; try the next attempt's
    }
  }
  return `${bytes} bytes were sent; open the exact request to see them.`;
}
