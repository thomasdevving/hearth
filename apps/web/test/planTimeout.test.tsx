import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { db, updateSettings } from "../src/store/db";
import { loadPersona } from "../src/app/runtime";
import { setNavigator } from "../src/app/events";
import { setRouter } from "../src/inference";
import { WebInferenceRouter } from "../src/inference/webRouter";
import { PlanSetup } from "../src/screens/PlanSetup";
import { installHangingLanguageModel, removeFakeLanguageModel } from "./fakeLanguageModel";

beforeEach(async () => {
  await db.delete();
  await db.open();
  setNavigator(() => undefined);
  await loadPersona("default", 1);
  await updateSettings({ cloudConsent: false, onDeviceEnabled: true, online: true });
});
afterEach(() => {
  cleanup();
  removeFakeLanguageModel();
});

describe("plan setup with an on-device model that never answers", () => {
  it("shows the fill-in-by-hand fallback after the time-out instead of waiting for ever", async () => {
    installHangingLanguageModel();
    setRouter(new WebInferenceRouter({ onDeviceTimeoutMs: 50 }));
    render(<PlanSetup params={{ first: "1" }} />);
    const box = await screen.findByPlaceholderText(/For example: I go to bed later/);
    await act(async () => {
      fireEvent.change(box, { target: { value: "I go to bed later and I skip the gym." } });
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Turn into my plan"));
    });
    expect(await screen.findByText(/The on-device model took too long, so fill this in by hand/, undefined, { timeout: 3000 })).toBeTruthy();
    expect((await db.ledger.toArray()).filter((e) => e.outcome === "timeout")).toHaveLength(1);
  });
});
