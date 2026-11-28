// The InferenceRouter for web (docs/02 §5) on the Firebase JS SDK's hybrid inference.
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type AI } from "firebase/ai";
import { defaultConfig, expandRuleSignals, mayReachCloud, numberCheck, parseJsonLoose, ruleSignals, Q_CLASSIFY_CLASS, route, schemas, TASKS, verifyTask, type LedgerEntry, type RouteDecision, type TaskId } from "@hearth/engine";
import { cloudConfigured, deviceApp, firebaseApp, GEMINI_MODEL } from "../firebase";
import { db, getSettings, newId } from "../store/db";
import { nowStamp } from "../app/clock";
import { emitChange } from "../app/events";
import { promptFor } from "./prompts";
import { CREATE_OPTIONS, checkOnDevice, lastOnDeviceState } from "./availability";
import { withCapture } from "./netlog";
import { setModelStatus } from "./status";
import type { InferenceRouter, RunOptions, TaskResult } from "./types";

type AnyTask = TaskId | "Q_classify" | "Q_phrase";

const MODE = {
  ONLY_ON_DEVICE: InferenceMode.ONLY_ON_DEVICE,
  PREFER_ON_DEVICE: InferenceMode.PREFER_ON_DEVICE,
  PREFER_IN_CLOUD: InferenceMode.PREFER_IN_CLOUD,
  ONLY_IN_CLOUD: InferenceMode.ONLY_IN_CLOUD,
} as const;

/** Tasks whose input is the user's own text: it goes between delimiters, never as instructions. */
const TEXT_TASKS = new Set<AnyTask>(["G", "G2", "H", "I", "B", "P", "Q_classify", "R", "T"]);

const STRUCTURAL = new Set(["type", "properties", "required", "enum", "items", "additionalProperties"]);
/** On-device constraint: only the structural keywords; the engine still validates everything (R8). */
export function onDeviceSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(onDeviceSchema);
  if (!s || typeof s !== "object") return s;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) {
    if (!STRUCTURAL.has(k)) continue;
    out[k] = k === "properties" ? Object.fromEntries(Object.entries(v as object).map(([pk, pv]) => [pk, onDeviceSchema(pv)])) : onDeviceSchema(v);
  }
  return out;
}
/**
 * Task G on the device: one combined choice per rule ("steps, lower") instead of a feature and
 * a direction picked apart, so a small model cannot pick an impossible pair. The answer is
 * turned back into feature and direction before the guardrails (`expandRuleSignals`).
 * The model writes fields in schema order, so `quote` comes first: it finds the person's words
 * before it picks a signal, instead of picking a signal and then looking for words to fit it.
 * `signal` comes last: with a field still required after it, Nano wanted to close the rule
 * and wrote whitespace without end (seen 2026-11-28), so the call never returned.
 */
export function signalSchema(s: object): object {
  const g = structuredClone(s) as { properties: { rules: { items: { properties: Record<string, unknown>; required: string[] } } } };
  const items = g.properties.rules.items;
  const { feature: _f, direction: _d, quote, place_label, ...rest } = items.properties;
  items.properties = { quote, place_label, ...rest, signal: { type: "string", enum: ruleSignals(defaultConfig) } };
  const others = items.required.filter((k) => !["feature", "direction", "quote", "place_label"].includes(k));
  items.required = ["quote", "place_label", ...others, "signal"];
  // Questions before rules: the model writes top-level fields in order too. With rules first it gave
  // every warning sign a rule and the ones no sensor can see a catch-all signal (5.5 of 22
  // questions); with questions first it wrote 22.5 of 22 (eval/results/task_g_nano.md).
  const top = g as unknown as { properties: Record<string, unknown>; required: string[] };
  const { personal_checkin_items, ...restTop } = top.properties;
  top.properties = { personal_checkin_items, ...restTop };
  top.required = ["personal_checkin_items", ...top.required.filter((k) => k !== "personal_checkin_items")];
  return g;
}
function cloudSchema(s: object): object {
  const { $id: _id, ...rest } = s as Record<string, unknown>;
  return rest;
}

export function buildUserMessage(task: AnyTask, input: Record<string, unknown>): string {
  if (TEXT_TASKS.has(task) && typeof input.text === "string") {
    const { text, ...rest } = input;
    const ctx = Object.keys(rest).length ? `Input:\n${JSON.stringify(rest)}\n\n` : "";
    return `${ctx}<user_text>\n${(text as string).replace(/<\/?user_text>/gi, "")}\n</user_text>\n\nReturn only JSON that matches the schema.`;
  }
  return `Input:\n${JSON.stringify(input)}\n\nReturn only JSON that matches the schema.`;
}

/**
 * Thinking counts against `maxOutputTokens`. With the model's default thinking, a 1024-token
 * limit left 80 characters of JSON (finish reason MAX_TOKENS, PLATFORM_NOTES). These tasks are
 * short structured answers: little thinking is needed. Gemini 2.5 takes a budget, Gemini 3 a level.
 */
export function thinkingFor(model: string): { thinkingBudget: number } | { thinkingLevel: "LOW" } {
  return /gemini-2\.5/.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: "LOW" };
}

let queue: Promise<unknown> = Promise.resolve();

const TIMED_OUT = Symbol("timed out");
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), ms);
  });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}
/** The SDK keeps the on-device session to itself; destroy it so the model stops working on it. */
function destroyOnDeviceSession(model: unknown): void {
  try {
    (model as { chromeAdapter?: { oldSession?: { destroy?: () => void } } }).chromeAdapter?.oldSession?.destroy?.();
  } catch {
    // already gone
  }
}

export class WebInferenceRouter implements InferenceRouter {
  private ai: AI | null = null;
  private deviceAi: AI | null = null;
  /** `onDeviceTimeoutMs` defaults to the config value; tests pass a short one. */
  constructor(private readonly limits: { onDeviceTimeoutMs?: number } = {}) {}
  /**
   * The AI service reads App Check once, when it is created (@firebase/ai `getImmediate`).
   * Calls that may reach the cloud therefore use the main app, created only after App Check
   * has started (after consent, R4). On-device-only calls use a separate app instance, so they
   * never leave behind a main-app AI service without App Check.
   */
  private aiInstance(cloud: boolean): AI {
    if (cloud) {
      if (!this.ai) this.ai = getAI(firebaseApp(), { backend: new GoogleAIBackend() });
      return this.ai;
    }
    if (!this.deviceAi) this.deviceAi = getAI(deviceApp(), { backend: new GoogleAIBackend() });
    return this.deviceAi;
  }

  run<T>(task: AnyTask, input: object, opts: RunOptions = {}): Promise<TaskResult<T>> {
    // One call at a time, so every request body is attributed to the right ledger entry.
    const next = queue.then(() => this.runOne<T>(task, input, opts));
    queue = next.catch(() => undefined);
    return next;
  }

  private async runOne<T>(task: AnyTask, input: object, opts: RunOptions): Promise<TaskResult<T>> {
    const def = TASKS[(task === "Q_classify" || task === "Q_phrase" ? "Q" : task) as TaskId];
    const promptId = task === "Q" ? "Q_classify" : task;
    const builtIn = promptFor(promptId);
    const prompt = opts.promptText?.trim() ? { ...builtIn, text: opts.promptText.trim(), version: "custom" } : builtIn;
    const schemaId = (task === "Q" ? "Q_classify" : task) as keyof typeof schemas;
    // The question in "ask your data" is raw free text: on-device only (R3).
    const dataClass = task === "Q_classify" || task === "Q" ? Q_CLASSIFY_CLASS : def.dataClass;
    const settings = await getSettings();
    const state = settings.onDeviceEnabled ? await checkOnDevice() : "unavailable";
    const onDeviceAvailable = settings.onDeviceEnabled && state === "available";
    const online = settings.online && (typeof navigator === "undefined" || navigator.onLine !== false) && cloudConfigured;
    const decision: RouteDecision = route({ dataClass, cloudConsent: settings.cloudConsent, onDeviceAvailable, online, prefersCloud: def.prefersCloud, hasLiteVariant: def.hasLiteVariant });
    const ledgerTask = (task === "Q_classify" || task === "Q_phrase" ? "Q" : task) as TaskId;
    const base = { task: ledgerTask, promptVersion: `${promptId}@${prompt.version}`, dataClass, decision };

    if (decision.run === "fallback") {
      const id = await this.ledger({ ...base, ranOn: "none", outcome: "fallback", attempts: 0, latencyMs: null, bytesSent: 0, payloadSent: null });
      setModelStatus({ last: { task: String(task), ranOn: "none" } });
      return { ok: false, reason: decision.reason, fallbackUsed: true, ledgerId: id };
    }
    // Belt and braces: an on-device mode is only used when the model is really there.
    if ((decision.mode === "ONLY_ON_DEVICE" || decision.mode === "PREFER_ON_DEVICE") && !onDeviceAvailable) {
      const id = await this.ledger({ ...base, ranOn: "none", outcome: "fallback", attempts: 0, latencyMs: null, bytesSent: 0, payloadSent: null });
      return { ok: false, reason: "no_model", fallbackUsed: true, ledgerId: id };
    }

    const variant = decision.variant;
    const finalInput = (opts.variantInput ? opts.variantInput(variant) : input) as Record<string, unknown>;
    const schema = schemas[schemaId] as object;
    const liteNote = def.hasLiteVariant ? "\n\nIf this runs on the device, always write the lite variant (at most 60 words), whatever the input says." : "";
    // App Check (and the anonymous user) must be running before a request that may go to the
    // cloud, also after a reload with consent already given. Only reached with consent (R4):
    // routing never returns a cloud mode without it.
    const mayCloud = cloudConfigured && settings.cloudConsent && mayReachCloud(decision);
    if (mayCloud) {
      try {
        const { startCloud } = await import("../cloud/client");
        await startCloud();
      } catch (e) {
        console.warn("cloud start", e);
      }
    }
    // One model per attempt, so an on-device call can be aborted on its own (signal in both the
    // session's create options and the prompt options of Chrome's Prompt API).
    const makeModel = (signal?: AbortSignal) =>
      getGenerativeModel(this.aiInstance(mayCloud), {
        mode: MODE[decision.mode],
        onDeviceParams: {
          createOptions: { ...CREATE_OPTIONS, ...(opts.image ? { expectedInputs: [...CREATE_OPTIONS.expectedInputs, { type: "image" as const }] } : {}), initialPrompts: [{ role: "system", content: [{ type: "text", value: prompt.text + liteNote }] }], ...(signal ? { signal } : {}) },
          promptOptions: { responseConstraint: onDeviceSchema(task === "G" ? signalSchema(schema) : schema) as object, ...(signal ? { signal } : {}) },
        },
        inCloudParams: {
          model: GEMINI_MODEL,
          systemInstruction: prompt.text,
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: cloudSchema(schema) as { [k: string]: unknown }, temperature: 0.2, maxOutputTokens: 4096, thinkingConfig: thinkingFor(GEMINI_MODEL) },
        },
      });
    const message = buildUserMessage(task, finalInput);
    const blockAi = decision.mode === "ONLY_ON_DEVICE";
    // A small on-device model can get stuck (endless whitespace inside the JSON) and the Prompt API
    // has no limit of its own; without this, plan setup would wait for ever.
    const onDevice = decision.mode === "ONLY_ON_DEVICE" || decision.mode === "PREFER_ON_DEVICE";
    const timeoutMs = this.limits.onDeviceTimeoutMs ?? defaultConfig.onDeviceTimeoutMs;

    let lastId = "";
    for (let attempt = 1; attempt <= 2; attempt++) {
      const t0 = performance.now();
      const request = opts.image ? [message, { type: "inlineData" as const, inlineData: { mimeType: opts.image.mimeType, data: opts.image.data } }] : message;
      const abort = onDevice ? new AbortController() : null;
      const model = makeModel(abort?.signal);
      const call = withCapture(String(task), blockAi, () => model.generateContent(request));
      const settled = abort ? await withTimeout(call, timeoutMs) : await call;
      if (settled === TIMED_OUT) {
        abort?.abort();
        destroyOnDeviceSession(model);
        // Let the aborted call finish before the next queued call starts.
        await withTimeout(call, 2000);
        const id = await this.ledger({ ...base, ranOn: "on_device", outcome: "timeout", attempts: attempt, latencyMs: Math.round(performance.now() - t0), bytesSent: 0, payloadSent: null });
        console.warn(`task ${task}: the on-device model did not answer within ${timeoutMs} ms`);
        setModelStatus({ last: { task: String(task), ranOn: "none" } });
        return { ok: false, reason: "timeout", fallbackUsed: true, ledgerId: id };
      }
      const res = settled;
      const latencyMs = Math.round(performance.now() - t0);
      const sent = res.bodies.map((b) => b.body).join("\n");
      const ranOn: "on_device" | "cloud" = res.result?.response.inferenceSource === "on_device" ? "on_device" : res.bodies.length > 0 || res.result?.response.inferenceSource === "in_cloud" ? "cloud" : "on_device";
      const cloudFields = ranOn === "cloud" || res.bodies.length > 0 ? { bytesSent: new Blob([sent]).size, payloadSent: sent || null } : { bytesSent: 0, payloadSent: null };
      if (res.error || !res.result) {
        lastId = await this.ledger({ ...base, ranOn: res.bodies.length ? "cloud" : "on_device", outcome: "error", attempts: attempt, latencyMs, ...cloudFields });
        console.warn(`task ${task} failed`, res.error);
        if (attempt === 2) return { ok: false, reason: "error", fallbackUsed: true, ledgerId: lastId };
        continue;
      }
      let text = "";
      try {
        text = res.result.response.text();
      } catch {
        text = "";
      }
      const raw = task === "G" ? expandRuleSignals(parseJsonLoose(text)) : parseJsonLoose(text);
      opts.onRaw?.(raw, text, attempt);
      const usedVariant = ranOn === "on_device" && def.hasLiteVariant ? "lite" : variant;
      const v = verifyTask(task, raw, { ...opts.verify, sourceText: opts.sourceText ?? opts.verify?.sourceText, facts: opts.verify?.facts ?? finalInput, variant: usedVariant });
      if (!v.ok) {
        // The reason only, never the content (the text may be the user's own words).
        const finish = res.result.response.candidates?.[0]?.finishReason ?? "?";
        const extra = v.reason === "unknown_number" ? `; numbers not in the input: ${numberCheck(text, opts.verify?.facts ?? finalInput).unknown.join(", ")}` : "";
        console.warn(`task ${task}: output rejected (${v.reason}; finish ${finish}; ${text.length} chars${extra})`);
        lastId = await this.ledger({ ...base, ranOn, outcome: "invalid_output", attempts: attempt, latencyMs, ...cloudFields });
        if (attempt === 2) return { ok: false, reason: "invalid_output", fallbackUsed: true, ledgerId: lastId };
        continue;
      }
      lastId = await this.ledger({ ...base, ranOn, outcome: "ok", attempts: attempt, latencyMs, ...cloudFields });
      setModelStatus({ last: { task: String(task), ranOn } });
      return { ok: true, value: v.value as T, ranOn, ledgerId: lastId };
    }
    return { ok: false, reason: "error", fallbackUsed: true, ledgerId: lastId };
  }

  private async ledger(e: Omit<LedgerEntry, "id" | "at">): Promise<string> {
    const entry: LedgerEntry = { id: newId("ledger"), at: nowStamp(), ...e };
    await db.ledger.put(entry);
    emitChange();
    return entry.id;
  }
}

export { mayReachCloud, lastOnDeviceState };
