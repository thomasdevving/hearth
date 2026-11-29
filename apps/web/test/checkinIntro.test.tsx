import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { CheckinRecord } from "@hearth/engine";
import { db } from "../src/store/db";
import { loadPersona } from "../src/app/runtime";
import { setNavigator } from "../src/app/events";
import { setRouter } from "../src/inference";
import type { InferenceRouter, TaskResult } from "../src/inference/types";
import { INTRO_TRIGGERED } from "../src/app/templates";
import { Checkin } from "../src/screens/Checkin";

const triggered: CheckinRecord = {
  id: "checkin_intro_test",
  scheduledAt: "2026-10-04T18:00:00+01:00",
  answeredAt: null,
  kind: "triggered",
  reasons: [{ feature: "rest_midpoint", r: 2.1, phrase: "later sleep time" }],
  answers: {},
  personalAnswers: {},
  hasFreeText: false,
};

beforeEach(async () => {
  await db.delete();
  await db.open();
  setNavigator(() => undefined);
  await loadPersona("default", 1);
  await db.checkins.put(triggered);
});
afterEach(() => cleanup());

describe("check-in intro", () => {
  it("shows the fixed sentence while the model is still writing, never an empty ellipsis", async () => {
    let answer: (r: TaskResult<unknown>) => void = () => undefined;
    const slow: InferenceRouter = { run: () => new Promise((resolve) => (answer = resolve as typeof answer)) };
    setRouter(slow);
    render(<Checkin params={{ id: triggered.id }} />);
    expect(await screen.findByText(INTRO_TRIGGERED)).toBeTruthy();
    expect(screen.queryByText("…")).toBeNull();
    // The model's own line replaces it once it arrives.
    await act(async () => answer({ ok: true, value: { intro: "Your evenings have been later lately. How are you today?" }, ranOn: "on_device", ledgerId: "x" }));
    expect(await screen.findByText("Your evenings have been later lately. How are you today?")).toBeTruthy();
  });
});
