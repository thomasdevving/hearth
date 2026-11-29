import { useEffect, useRef, useState, type MouseEvent } from "react";
import { SiteNav, SiteFooter } from "../ui/SiteLayout";
import { PhoneFrame, Workflow, type WorkflowStep } from "./Workflow";
import flowerWebp from "../assets/hero-flower.webp";
import flowerPng from "../assets/hero-flower.png";
import flowerPlan from "../assets/flower-plan-long.webp";
import flowerPrivacy from "../assets/flower-privacy.png";
import flowerGarden from "../assets/flower-garden.webp";
import shotGp from "../assets/shots/gp.webp";
// Real screens of the native iPhone app, from the iOS Simulator with its demo data.
import iosSetup from "../assets/shots/ios-setup.webp";
import iosToday from "../assets/shots/ios-today.webp";
import iosCheckin from "../assets/shots/ios-checkin.webp";
import iosWhy from "../assets/shots/ios-why.webp";
import iosHoliday from "../assets/shots/ios-holiday.webp";
import iosPlan from "../assets/shots/ios-plan.webp";
import iosHelped from "../assets/shots/ios-helped.webp";
import iosPeople from "../assets/shots/ios-people.webp";
import iosSettings from "../assets/shots/ios-settings.webp";
import iosSafety from "../assets/shots/ios-safety.webp";

/** In-page links scroll instead of changing the hash, which is the app's router. */
const scrollTo = (id: string) => (e: MouseEvent) => {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
};

/** Adds `in` to every `.reveal` element when it scrolls into view (once). */
function useReveal(root: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const items = [...el.querySelectorAll<HTMLElement>(".reveal")];
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || typeof IntersectionObserver === "undefined") {
      items.forEach((i) => i.classList.add("in"));
      return;
    }
    el.classList.add("js-reveal");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.12 },
    );
    items.forEach((i) => io.observe(i));
    return () => io.disconnect();
  }, [root]);
}

/** Counts up to `to` once visible. */
function CountUp({ to, suffix = "" }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || to === 0) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || typeof IntersectionObserver === "undefined") return setN(to);
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / 1100);
        setN(Math.round(to * (1 - Math.pow(1 - k, 3))));
        if (k < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [to]);
  return (
    <span ref={ref}>
      {n}
      {suffix}
    </span>
  );
}

const howSteps: WorkflowStep[] = [
  {
    n: "01",
    title: "Turn the signs you know into your own plan",
    shot: iosSetup,
    alt: "Plan setup on iPhone: the signs the user notices, written in their own words, and signs many people notice early",
    label: "Plan setup, in your own words",
    body: (
      <>
        <p>Write what you, or people close to you, notice first: “I go to bed later, I skip the gym, calling my sister helps.” The model on your device turns it into cards. You can also tick research-based signs, or skip this step.</p>
        <p className="feature-note">Every card shows where it came from. Anything you didn't write is removed in code.</p>
      </>
    ),
  },
  {
    n: "02",
    title: "Hearth learns what your usual days look like",
    shot: iosToday,
    alt: "Today on iPhone: Changed, a person to call, and the user's own signal",
    label: "Today",
    body: (
      <>
        <p>Steps, sleep, daily rhythm, walking pace, heart rate and the places you go are compared only with your own usual days, never with anyone else. The signs you named weigh more.</p>
        <p className="feature-note">The first two weeks it simply learns: “Learning your pattern”.</p>
      </>
    ),
  },
  {
    n: "03",
    title: "When your days change, Hearth checks in gently",
    shot: iosCheckin,
    alt: "Check-in on iPhone: a short opening line and three 1 to 7 scales",
    label: "A check-in takes about 20 seconds",
    body: (
      <>
        <p>When your days stay outside your usual range for a few days, Hearth opens your plan and asks how you are: three taps and your own questions. The opening line says what changed.</p>
        <p className="feature-note">Some check-ins are random on purpose. “Not today” is always there.</p>
      </>
    ),
  },
  {
    n: "04",
    title: "“Why?” shows you exactly what changed",
    shot: iosWhy,
    alt: "Why? on iPhone: the middle of the night drawn against the shaded band of the user's usual range, with the day Hearth noticed",
    label: "Your signal against your usual range",
    body: (
      <>
        <p>Each change comes with its reason. Your signal is drawn against the band of your own usual days, next to the words you wrote. One day that stands out does not count; Hearth asks only when the trend crosses the line.</p>
        <p className="feature-note">Your plan also shows which signs moved first in a hard stretch, worked out by code, not a model.</p>
      </>
    ),
  },
  {
    n: "05",
    title: "A holiday doesn't count as a change",
    shot: iosHoliday,
    alt: "Today on iPhone: Steady, with the note that the user is on holiday and the affected signals are set aside",
    label: "A confirmed holiday is set aside",
    body: (
      <>
        <p>Write “I'm in Spain this week, back on Sunday” and Hearth asks once: on holiday until Sunday? Say yes, and your location signals for those days are set aside, so a different city doesn't count as a change.</p>
        <p className="feature-note">Stressful weeks are noted but never set aside: that is exactly when your signals matter.</p>
      </>
    ),
  },
];

const supportSteps: WorkflowStep[] = [
  {
    n: "06",
    title: "Your plan opens first, then a short questionnaire",
    shot: iosPlan,
    alt: "Your plan on iPhone: what changed, and what helps in the user's own words, with a smaller step chosen for today",
    label: "Your plan",
    body: (
      <>
        <p>As soon as a change starts, your plan opens, with what fits today on top. Too much today? Write your own smaller step once, and Hearth offers it on a hard day. If the change continues, a short validated questionnaire follows, worded exactly as published.</p>
      </>
    ),
  },
  {
    n: "07",
    title: "Hearth reminds you what helped last time",
    shot: iosHelped,
    alt: "Your plan on iPhone: the user's saved note about what helped last time, with Draft that text",
    label: "What helped you last time",
    body: (
      <>
        <p>After a hard stretch, save a sentence or a voice note about what helped. When the same sign shows up in a check-in, the model on your device recognises it by meaning, brings your note back and can draft the text for you.</p>
        <p className="feature-note">Hearth never sends anything. You choose if and when.</p>
      </>
    ),
  },
  {
    n: "08",
    title: "Add the people you would want to call",
    shot: iosPeople,
    alt: "Call a friend on iPhone: a trusted person with Call and Message, and the user's own message",
    label: "My people",
    body: (
      <>
        <p>Add one to three people you could call or message, each with a message of your own. They appear on Today when your days change, on your plan and on the support screen.</p>
        <p className="feature-note">They stay on this device. Hearth never contacts anyone.</p>
      </>
    ),
  },
  {
    n: "09",
    title: "Take your plan to your GP",
    shot: shotGp,
    alt: "A one-page relapse prevention plan for the GP: current status and the plan by phase",
    label: "Your plan on one page for your GP",
    body: (
      <>
        <p>Your plan on one printable page, by phase: stable, early signs, crisis. Or as a FHIR file their system can read. Both are made on this device, and you decide whether to hand them over.</p>
      </>
    ),
  },
];

const privacySteps: WorkflowStep[] = [
  {
    n: "10",
    title: "You decide where the models run",
    shot: iosSettings,
    alt: "Settings on iPhone: the cloud model off by default, and Apple's on-device model available and on",
    label: "Where models run",
    body: (
      <>
        <p>Apple's on-device model is on; the cloud model stays off until you turn it on. The privacy ledger records every model call: the task, where it ran and, for the cloud, exactly what was sent.</p>
        <p className="feature-note">In the browser version, “Test it” tries to reach another website and you watch it fail: the page can only reach the listed Firebase services.</p>
      </>
    ),
  },
  {
    n: "11",
    title: "Help is always one tap away, even offline",
    shot: iosSafety,
    alt: "Support screen on iPhone: Call 988 for the Suicide and Crisis Lifeline, 911 for immediate danger, the user's people and safety plan",
    label: "Support screen",
    body: (
      <>
        <p>Hearth is a companion for noticing, not a doctor or a crisis line. The support screen works offline and is always one tap away.</p>
        <div className="land-help">
          <p>
            <strong>Need help right now?</strong> In the US, call or text <a href="tel:988">988</a> (Suicide &amp; Crisis Lifeline). If you are in immediate danger, call <a href="tel:911">911</a>.
          </p>
        </div>
      </>
    ),
  },
];

/** What the native app adds; facts as in apps/ios and its README. */
const IOS_FACTS = [
  { title: "Your Apple Health data", body: "Sleep, steps, walking pace and heart rate from your iPhone and Apple Watch, read on the phone." },
  { title: "Apple's on-device model", body: "Apple Intelligence reads your plan, notes and check-ins. Your own words never leave your iPhone." },
  { title: "Gemini only if you allow it", body: "Through Firebase AI Logic, Gemini sees weekly numbers, and only after you turn the cloud on." },
  { title: "One tested engine", body: "The same engine as the browser demo, with tests that check every score matches to the bit." },
];

/** Short answers to the doubts people bring to a mental-health app; facts as in the README and docs. */
const FAQ = [
  { q: "Is my data sent anywhere?", a: "Your own words, notes and places are read only by the model on your device. Only weekly numbers can go to the cloud, and only if you turn that on. The privacy ledger lists every model call." },
  { q: "Is Hearth a medical device?", a: "No. It is a wellbeing and self-insight tool. It shows a change from your usual pattern and the plan you wrote, and never gives a diagnosis or treatment advice." },
  { q: "What if I'm in crisis?", a: "Hearth is not a crisis service. “I need help now” is always one tap away and works offline. In the US, call or text 988. If you are in immediate danger, call 911." },
  { q: "Do I need an Apple Watch?", a: "No. Steps and daily rhythm from your iPhone are enough to start. A watch adds sleep and heart rate, and with your permission, location adds the places you go." },
  { q: "How long before it notices anything?", a: "It first learns your usual days, which takes about two weeks. After that it compares each day with your own usual range." },
  { q: "Is it in the App Store?", a: "Not yet. You can build the iPhone app from the source in Xcode. Without an iPhone, try the same app in your browser: the demo follows Sam, a made-up person, through 150 days in a few minutes." },
];

/** Tells CSS how tall the plan intro is, so the first walkthrough can continue its flower exactly. */
function usePlanIntroHeight(root: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = root.current;
    const intro = el?.querySelector<HTMLElement>(".plan-intro");
    if (!el || !intro || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => el.style.setProperty("--plan-intro-h", `${intro.offsetHeight}px`));
    ro.observe(intro);
    return () => ro.disconnect();
  }, [root]);
}

/** The front door (#/). No data, no model calls, no network. */
export function Landing({ section }: { section?: string }) {
  const root = useRef<HTMLDivElement>(null);
  useReveal(root);
  usePlanIntroHeight(root);
  useEffect(() => {
    if (section !== "how" && section !== "privacy" && section !== "iphone") return;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) document.getElementById(section)?.scrollIntoView({ block: "start" });
    });
    return () => { cancelled = true; };
  }, [section]);
  return (
    <div className="landing" ref={root}>

      <div className="hero-wrap" style={{ ["--flower" as string]: `image-set(url(${flowerWebp}) type("image/webp"), url(${flowerPng}) type("image/png"))` }}>
      <SiteNav />
      <header className="hero">
        <div>
          <p className="eyebrow">An iPhone app for depression relapse prevention</p>
          <h1>
            When your days drift, <em>Hearth notices</em>.
          </h1>
          <p className="lead">
            Hearth learns your usual days from Apple Health, using signals research links to depression. When they change, it checks in and opens the plan you wrote, in your own words. What you write stays on your iPhone.
          </p>
          <div className="ctas">
            <a className="land-cta" href="#/" onClick={scrollTo("iphone")}>
              Get it for iPhone
            </a>
            <a className="land-cta ghost" href="#/home">
              Try it in your browser
            </a>
          </div>
        </div>
        <figure className="hero-phone">
          <PhoneFrame>
            <img src={iosToday} alt="Hearth on iPhone, Today: Changed, a person to call, and the user's own signal" decoding="async" width={600} height={1298} />
          </PhoneFrame>
        </figure>
      </header>
      </div>

      <section className="land-ios" id="iphone" aria-labelledby="ios-title">
        <div className="land-ios-head reveal">
          <p className="eyebrow">Native on iPhone</p>
          <h2 id="ios-title">Built for iPhone, private by design.</h2>
          <p className="intro">A SwiftUI app that runs on your own Apple Health data. It notices the same research-based signals, and keeps your words on the phone.</p>
        </div>
        <ul className="ios-facts">
          {IOS_FACTS.map((f, i) => (
            <li className="ios-fact reveal" key={f.title} style={{ ["--d" as string]: `${i * 90}ms` }}>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
            </li>
          ))}
        </ul>
        <div className="ios-get reveal">
          <p>Not in the App Store yet.</p>
          <a className="flow-link" href="https://github.com/thomasdevving/hearth/tree/main/apps/ios" target="_blank" rel="noopener noreferrer">
            Build it in Xcode from GitHub<span aria-hidden="true">→</span>
          </a>
          <a className="flow-link" href="#/home">
            Or try it in your browser<span aria-hidden="true">→</span>
          </a>
        </div>
      </section>

      <section id="how" aria-labelledby="how-title">
        <div className="flow-head flow-text-right plan-intro" style={{ ["--bg" as string]: `url(${flowerPlan})` }}>
          <div className="flow-head-inner reveal">
            <p className="eyebrow">How it works</p>
            <h2 id="how-title">Research-based signals, sharpened by the signs you know.</h2>
            <p className="intro">Signals research links to harder periods: sleep, activity, daily rhythm, heart rate and the places you go. The signs you know from experience make it sharper.</p>
            <div className="flow-actions">
              <a className="flow-link" href="#/science">
                See the research behind each signal<span aria-hidden="true">→</span>
              </a>
            </div>
          </div>
        </div>

        <Workflow eyebrow="Step by step" title="From the signs you know to a check-in at the right moment" steps={howSteps} art={flowerPlan} />
        <Workflow eyebrow="When your days change" title="What Hearth does when a harder stretch starts" steps={supportSteps} side="left" />
      </section>

      <section id="privacy" aria-labelledby="privacy-title">
        <div className="flow-head flow-text-left privacy-intro" style={{ ["--bg" as string]: `url(${flowerPrivacy})` }}>
          <div className="flow-head-inner">
            <div className="privacy-copy">
              <div className="reveal">
                <p className="eyebrow">Hybrid by design</p>
                <h2 id="privacy-title">The model that reads your words lives on your device.</h2>
                <p className="intro">Personal words stay here. You choose what reaches the cloud.</p>
              </div>
              <ul className="routes">
                <li className="route reveal" style={{ ["--d" as string]: "0ms" }}>
                  <h3>Your words stay on this device</h3>
                  <p>Apple's on-device model reads your plan, notes and check-ins on iPhone; in the browser, Gemini Nano does. Without a model, simple rules take over. Never the cloud.</p>
                </li>
                <li className="route reveal" style={{ ["--d" as string]: "120ms" }}>
                  <h3>Everything else: device first</h3>
                  <p>Check-in lines and explanations run on your device too. The cloud only with your consent.</p>
                </li>
                <li className="route reveal" style={{ ["--d" as string]: "240ms" }}>
                  <h3>Weekly numbers, if you choose</h3>
                  <p>You see them first. Gemini writes a longer reflection; offline, your device writes a short one.</p>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <Workflow eyebrow="Privacy you can check" title="See what left your device, and get help even without internet" steps={privacySteps} />
        <div className="land-section facts-section">
          <div className="facts">
            <div className="fact reveal">
              <div className="n">
                <CountUp to={0} />
              </div>
              <p>requests left the browser with the cloud off, in a full 150-day demo run.</p>
            </div>
            <div className="fact reveal" style={{ ["--d" as string]: "120ms" }}>
              <div className="n">
                <CountUp to={7} suffix=" days" />
              </div>
              <p>median time to notice the demo person's gradual change, on 50 simulated people.</p>
            </div>
            <div className="fact reveal" style={{ ["--d" as string]: "240ms" }}>
              <div className="n">
                0<span className="vs"> vs </span>
                <CountUp to={92} />
              </div>
              <p>holiday alarm days with the holiday confirmed, and without, across 20 simulated people.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="land-faq" id="faq" aria-labelledby="faq-title">
        <p className="eyebrow">Questions</p>
        <h2 id="faq-title">Before you start</h2>
        <div className="faq-list">
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="land-final" aria-labelledby="final-title" style={{ ["--bg" as string]: `url(${flowerGarden})` }}>
        <div className="land-final-inner reveal">
          <h2 id="final-title">No iPhone at hand? Try it in your browser.</h2>
          <p className="intro">The browser demo runs the same engine on a made-up person, Sam, through 150 days in a few minutes. The sensor data is simulated; the models, check-ins, questionnaires and the privacy ledger are live.</p>
          <div className="ctas">
            <a className="land-cta" href="#/home">
              Start the demo
            </a>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
