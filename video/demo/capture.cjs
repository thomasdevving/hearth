// Records the live-demo part of the jury video from the real web app (docs: video/demo/README.md).
//   node video/demo/capture.cjs                 → stand-in model (eval/fake-language-model.js)
//   CHROME_PROFILE=<dir> node video/demo/capture.cjs   → your own Chrome with Gemini Nano
//   add CLOUD=1 for the cloud part (consent, weekly reflection, clinician link); needs Firebase
// Needs the app on HEARTH_URL (default http://localhost:4173, `npm run build -w apps/web && npx vite preview`).
// Writes JPEG frames with timestamps to video/demo/frames_web/ and frames.json; assemble.cjs cuts the
// demo beats out of them by mark (screens.json), at 30 fps.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.HEARTH_URL || "http://localhost:4173";
const OUT = path.join(__dirname, "frames_web");
const SAM = "When things go wrong I keep going to bed later, I skip the gym, I stay inside more and I eat badly. I also stop replying to messages. Calling my sister helps, and so does a walk in the morning.";

const TOUCH = `
(() => {
  if (window.__touch) return; window.__touch = true;
  const add = () => {
    const dot = document.createElement('div');
    dot.style.cssText = 'position:fixed;z-index:99999;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:rgba(202,2,106,.18);border:2px solid rgba(202,2,106,.55);pointer-events:none;left:-100px;top:-100px;transition:transform .15s';
    document.body.appendChild(dot);
    addEventListener('mousemove', e => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => { dot.style.transform = 'scale(.7)'; dot.style.background = 'rgba(202,2,106,.35)'; }, true);
    addEventListener('mouseup', () => { dot.style.transform = 'scale(1)'; dot.style.background = 'rgba(202,2,106,.18)'; }, true);
  };
  if (document.body) add(); else addEventListener('DOMContentLoaded', add);
})();`;

const HIDE_BAR = `
(() => {
  const add = () => { const st = document.createElement('style'); st.textContent = '.timemachine{display:none!important} :root{--tm-height:0px!important} .demo-line{display:none!important}'; document.head.appendChild(st); };
  if (document.head) add(); else addEventListener('DOMContentLoaded', add);
})();`;

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const real = !!process.env.CHROME_PROFILE;
  const opts = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 };
  // Google Chrome's window must match the phone viewport, or the screencast captures the
  // window (default about 500×757) and the app does not fill the phone in the video.
  const WINDOW = "--window-size=390,844";
  // PW_CHANNEL=chrome uses the installed Google Chrome (a fresh, empty profile) instead of Playwright's Chromium.
  const browser = real ? null : await chromium.launch({ args: ["--force-device-scale-factor=2", WINDOW], ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}) });
  // Real mode: your own Google Chrome profile, where Gemini Nano is already downloaded (check
  // chrome://on-device-internals first). Close Chrome before running: a profile can be open once.
  // Chrome 136+ refuses automation on its default data folder, so CHROME_PROFILE must be a copy:
  // a new folder holding only `OptGuideOnDeviceModel` and `Local State` from your Chrome data folder.
  // Playwright's own --disable-features list turns off OptimizationHints, which makes Gemini Nano
  // "unavailable"; it is dropped here (the string of Playwright 1.61.1).
  const PW_DISABLED_FEATURES = "--disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,BoundaryEventDispatchTracksNodeRemoval,DestroyProfileOnBrowserClose,DialMediaRouteProvider,GlobalMediaControls,HttpsUpgrades,LensOverlay,MediaRouter,PaintHolding,ThirdPartyStoragePartitioning,Translate,AutoDeElevate,RenderDocument,OptimizationHints,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion";
  const ctx = real
    ? await chromium.launchPersistentContext(process.env.CHROME_PROFILE, {
        ...opts,
        channel: "chrome",
        headless: false,
        args: [WINDOW, "--enable-features=OptimizationGuideOnDeviceModel,PromptAPIForGeminiNano,PromptAPIForGeminiNanoMultimodalInput"],
        ignoreDefaultArgs: ["--disable-component-update", "--disable-background-networking", PW_DISABLED_FEATURES],
      })
    : await browser.newContext(opts);
  if (!real) await ctx.addInitScript(fs.readFileSync(path.join(__dirname, "../../eval/fake-language-model.js"), "utf8"));
  await ctx.addInitScript(TOUCH);
  // The demo's time-machine bar is a control for the demo, not part of the app: hidden on camera.
  // The titles in the video carry the day; the sensor data being simulated is said there too.
  await ctx.addInitScript(HIDE_BAR);
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  page.on("dialog", (d) => d.accept());
  const pause = (ms) => page.waitForTimeout(ms);
  // The hidden bar's "Jump to" menu, set the way a person's choice would set it.
  const jump = (value) => page.evaluate((v) => {
    const sel = document.querySelector('select[aria-label="Jump to"]');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(sel, v);
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
  const marks = [];
  let t0 = null;
  const mark = (name) => { marks.push({ name, abs: Date.now() / 1000 }); console.log("mark", name, ((Date.now() - t0) / 1000).toFixed(1)); };

  const tap = async (locator, { hold = 450 } = {}) => {
    const el = typeof locator === "string" ? page.locator(locator).first() : locator;
    await el.waitFor({ state: "visible", timeout: 60000 });
    const inView = await el.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight - 190; });
    if (!inView) { await el.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "smooth" })); await pause(650); }
    await pause(200);
    // Aim at the first line box: a link that wraps over two lines has empty space at its centre.
    const b = await el.evaluate((e) => { const r = e.getClientRects()[0] ?? e.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 14 });
    await pause(120);
    await page.mouse.down(); await pause(90); await page.mouse.up();
    await pause(hold);
  };
  const scrollBy = async (dy, ms = 900) => {
    await page.evaluate(([dy, ms]) => new Promise((res) => {
      const y0 = scrollY, t = performance.now();
      const step = (n) => { const k = Math.min(1, (n - t) / ms); scrollTo(0, y0 + dy * (1 - Math.pow(1 - k, 3))); k < 1 ? requestAnimationFrame(step) : res(); };
      requestAnimationFrame(step);
    }), [dy, ms]);
    await pause(200);
  };

  // Setup, not recorded. CLEAR=1 first deletes Hearth's stored data for this one site in this
  // browser profile (IndexedDB, local storage), so the demo starts fresh; nothing else is touched.
  if (process.env.CLEAR) {
    const c = await ctx.newCDPSession(page);
    await c.send("Storage.clearDataForOrigin", { origin: new URL(BASE).origin, storageTypes: "indexeddb,local_storage,cache_storage,service_workers" });
    await c.detach();
  }
  await page.goto(BASE + "/#/onboarding");
  await page.click("text=Start with Hearth"); await page.click("text=Set up my plan");
  await page.waitForSelector("textarea");
  await page.mouse.move(195, 700);

  // Record from here.
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  let n = 0;
  cdp.on("Page.screencastFrame", async (f) => {
    const file = `f${String(n++).padStart(5, "0")}.jpg`;
    fs.writeFileSync(path.join(OUT, file), Buffer.from(f.data, "base64"));
    frames.push({ file, t: f.metadata.timestamp });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, everyNthFrame: 1, maxWidth: 780, maxHeight: 1688 });
  t0 = Date.now();
  await pause(600);

  // 1. The plan, in Sam's own words.
  mark("plan");
  await tap(page.locator("textarea").first(), { hold: 200 });
  await page.keyboard.type(SAM, { delay: 30 }); // ~30 characters a second: a quick typist, no fast-forward
  await pause(500);
  await tap("button:has-text('Turn into my plan')", { hold: 300 });
  await page.waitForSelector("text=Save these cards", { timeout: 60000 });
  await page.evaluate(() => scrollTo(0, 0));
  mark("cards");
  // Did the quote check leave anything out? The "catch" line of the voice-over says it did.
  const leftOut = await page.locator("text=/Hearth left out \\d+ suggestion/").count();
  console.log(leftOut ? "quote check: a suggestion was left out (catch beat is true)" : "quote check: NOTHING left out on this run (catch beat would be false)");
  marks.push({ name: "left_out", abs: Date.now() / 1000, value: leftOut > 0 });
  await pause(9500); // cards, then the "left out" line (VO: Nano makes the plan; the quote check)
  mark("cards_scroll");
  await scrollBy(520, 1600);
  await pause(1200);
  await tap("button:has-text('Save these cards')", { hold: 600 });

  // Starting point questionnaire (verbatim PHQ-9): scripted answer.
  await page.waitForSelector("text=Your starting point");
  mark("phq");
  await pause(1200);
  await tap("text=Sam's answers", { hold: 300 });
  await tap("button:has-text('Start')", { hold: 600 });

  // 2. Holiday: a note, one question, the user decides.
  mark("jump_holiday");
  await jump("holiday");
  await page.waitForSelector("text=Send Sam's note", { timeout: 120000 });
  mark("note");
  await page.evaluate(() => scrollTo(0, 0));
  await tap("text=Send Sam's note", { hold: 900 });
  await tap('button[aria-label="Confirm what is going on"]', { hold: 300 });
  await page.waitForSelector("text=One quick check");
  mark("holiday_check");
  await pause(1800);
  await tap("button:has-text('Yes')", { hold: 2600 });

  // 3. Day 109: Hearth notices.
  mark("jump_change");
  await jump("first_change");
  await page.waitForFunction(() => document.querySelector(".tm-msg")?.textContent?.includes("First change"), null, { timeout: 180000 });
  await tap("nav.tabs a:has-text('Today')", { hold: 300 });
  await page.evaluate(() => scrollTo(0, 0));
  mark("changed");
  await pause(2600);
  await scrollBy(260, 1400);
  await pause(1800);
  await page.evaluate(() => scrollTo(0, 0));
  await tap("button:has-text('Why?')", { hold: 1600 });
  // The interactive Why?: one signal against Sam's own usual range, and why the trend counted.
  await tap(page.locator("button.why-link").first(), { hold: 300 });
  await page.evaluate(() => scrollTo(0, 0));
  mark("why");
  await pause(2600);
  await scrollBy(420, 1600);
  await pause(3000);
  await tap("nav.tabs a:has-text('Today')", { hold: 300 });
  await page.evaluate(() => scrollTo(0, 0));

  // 4. The check-in, in Sam's own words.
  await tap('button[aria-label="Open check-in"]', { hold: 300 });
  mark("checkin");
  await pause(700);
  const scale = (label, v) => page.locator(`[role=radiogroup][aria-label="${label}"] button:has-text("${v}")`);
  const groups = await page.locator(".scale[role=radiogroup]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  for (const [i, v] of [[0, 5], [1, 3], [2, 3]]) if (groups[i]) await tap(scale(groups[i], v), { hold: 60 });
  await tap(page.locator(".chips[role=radiogroup]").first().locator("button", { hasText: "Alone" }), { hold: 60 });
  const personal = page.locator(".chips[role=radiogroup]");
  const count = await personal.count();
  for (let i = 1; i < Math.min(count, 3); i++) await tap(personal.nth(i).locator("button").nth(2), { hold: 60 });
  mark("checkin_text");
  await tap(page.locator("textarea").first(), { hold: 200 });
  await page.keyboard.type("Yeah, I've started avoiding people again.", { delay: 40 });
  await pause(500);
  await tap("button:has-text('Save')", { hold: 300 });

  // 5. What helped last time: recalled by meaning on the device, then a draft text.
  await page.waitForSelector("text=That sounds like one of your signs", { timeout: 60000 });
  await page.evaluate(() => scrollTo(0, 0));
  mark("recall_ask");
  await pause(6000);
  // The saved note of what helped belongs to "stop replying to messages". When Nano proposes
  // another of Sam's signs, Sam answers "Not quite" and picks that sign himself: the app's own
  // correction path, so the recording stays honest about what the model chose.
  const proposed = (await page.locator(".recall-ask strong").last().textContent().catch(() => "")) ?? "";
  if (/replying|messages/i.test(proposed)) {
    console.log(`recall: Nano proposed ${proposed.trim()} (Sam confirms)`);
    await tap("text=Yes, that's it", { hold: 300 });
  } else {
    console.log(`recall: Nano proposed ${proposed.trim() || "?"}; Sam answers Not quite and picks stop replying to messages`);
    await tap("button:has-text('Not quite')", { hold: 600 });
    mark("recall_pick");
    await pause(1500);
    await tap(page.locator(".recall-ask .chips button", { hasText: /replying|messages/i }), { hold: 300 });
  }
  mark("recall_card");
  await pause(4800);
  await tap("text=Draft that text", { hold: 300 });
  await page.waitForSelector("text=Open in Messages");
  mark("draft");
  await pause(5200);

  // 6. Call a friend: Sam's people on Today while the days look different.
  await tap("nav.tabs a:has-text('Today')", { hold: 300 });
  await page.evaluate(() => document.querySelector(".call-friend")?.scrollIntoView({ block: "center", behavior: "smooth" }));
  await pause(700);
  mark("friend");
  await pause(7500);

  // 7. The privacy ledger.
  await tap("nav.tabs a:has-text('Privacy')", { hold: 300 });
  await page.evaluate(() => scrollTo(0, 0));
  mark("ledger");
  await pause(3600);

  // 8. The cloud half, only with consent (CLOUD=1, a build with Firebase configured):
  //    allow the cloud model, check what would be shared, Gemini's weekly reflection, a 7-day
  //    link for the clinician, and the one cloud call in the ledger with what was sent.
  if (process.env.CLOUD) {
    await tap("nav.tabs a:has-text('Settings')", { hold: 300 });
    await page.evaluate(() => scrollTo(0, 0));
    mark("cloud_consent");
    await pause(700);
    await tap('input[aria-label="Allow the cloud model"]', { hold: 900 });
    await tap("button:has-text('Weekly reflection')", { hold: 300 });
    await tap("a:has-text('Review what would be shared')", { hold: 200 });
    await page.waitForSelector("h1:has-text('What would be shared'), button:has-text('Share weekly summaries')");
    await page.evaluate(() => scrollTo(0, 0));
    mark("cloud_preview");
    await pause(2200);
    await tap("button:has-text('Share weekly summaries')", { hold: 300 });
    await page.waitForFunction(() => document.querySelector(".item-text") && !document.body.innerText.includes("Writing the reflection"), null, { timeout: 90000 });
    await page.evaluate(() => scrollTo(0, 0));
    const badge = await page.locator(".badge").first().textContent().catch(() => "");
    console.log(badge?.trim() === "cloud" ? "cloud: the weekly reflection was written by Gemini in the cloud" : `cloud: the reflection is NOT from the cloud (badge: ${badge?.trim() || "none"})`);
    mark("cloud_reflection");
    await pause(3200);
    await tap("nav.tabs a:has-text('Settings')", { hold: 300 });
    await tap("button:has-text('Share with your clinician')", { hold: 300 });
    await page.evaluate(() => scrollTo(0, 0));
    mark("share");
    await tap("button:has-text('Create a link')", { hold: 300 });
    const made = await page.waitForSelector("text=Valid for 7 days", { timeout: 90000 }).then(() => true).catch(() => false);
    console.log(made ? "cloud: the clinician link was created" : "cloud: the clinician link was NOT created");
    mark("share_link");
    await pause(2600);
    await tap("nav.tabs a:has-text('Privacy')", { hold: 300 });
    await page.evaluate(() => scrollTo(0, 0));
    mark("ledger_cloud");
    await tap(page.locator("button", { hasText: "What was sent" }).first(), { hold: 300 });
    await pause(3200);
  }
  mark("end");

  await cdp.send("Page.stopScreencast");
  await pause(300);
  const tStart = frames[0].t;
  fs.writeFileSync(path.join(__dirname, "frames.json"), JSON.stringify({ model: real ? "chrome" : "stand-in", recordedAt: new Date().toISOString(), frames: frames.map((f) => ({ file: f.file, t: f.t - tStart })), marks: marks.map((m) => ({ name: m.name, at: m.abs - tStart })) }, null, 1));
  console.log("frames", frames.length);
  await ctx.close();
  if (browser) await browser.close();
})();
