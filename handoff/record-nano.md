Record Hearth's live demo with the real Gemini Nano and the real cloud Gemini in this computer's Chrome. The recording goes into the jury video; the voice-over is already fixed, so the job is a clean, smooth, honest screen recording. Work on your own; do not ask me questions along the way. Change no app code, prompts, eval sets or scorer, and commit or push nothing.

## What it is
`video/demo/capture.cjs` drives the web app with Playwright and records it through Chrome's screencast:
- Sam's plan, the cards Gemini Nano makes from it, the holiday note;
- Day 109, Why?, the check-in, the recall of what helped, the drafted text, the people;
- the privacy ledger;
- with `CLOUD=1`, the cloud half: allowing the cloud model, what would be shared, Gemini's weekly reflection, a 7-day link for the clinician, and the cloud call in the ledger.

It writes JPEG frames with timestamps to `video/demo/frames_web/` and the marks to `video/demo/frames.json`. Run with `CHROME_PROFILE`, it uses your own Google Chrome profile, where Gemini Nano is already downloaded, and writes `"model": "chrome"`. The Mac then cuts every demo beat from that one recording.

We record on the public site, https://hearth-9de01.web.app: it has Firebase and App Check set up, which the cloud part needs. With `CLEAR=1` the script first deletes Hearth's stored data for that one site in this Chrome profile (only demo data from earlier tests), so the demo starts fresh. Nothing else in the profile is touched.

## Setup
1. `git fetch origin`, then `git switch -c record-nano origin/main` (your local main has diverged; leave it alone).
2. Your stash "capture.cjs: Gemini Nano recording fixes…" holds older changes to the same file. `capture.cjs` has changed a lot since. Run `git stash show -p` on that stash and read it. Apply nothing blindly: only if it contains something the run below turns out to need (a window flag, a wait), copy that one change in by hand, and report the diff.
3. Run `npm install --no-save playwright@1.61.1` at the root (no browser download needed: it drives your installed Chrome). Afterwards, `git checkout package-lock.json` if it changed.
4. Check Gemini Nano in your normal Chrome: open https://hearth-9de01.web.app, open DevTools, run `await LanguageModel.availability()`. It must say "available". Otherwise stop and report.
5. Close every Chrome window, including any in the tray (the profile can only be open once).

## Record
In PowerShell from the repository root:
```
$env:CHROME_PROFILE = "$env:LOCALAPPDATA\Google\Chrome\User Data"
$env:HEARTH_URL = "https://hearth-9de01.web.app"
$env:CLEAR = "1"
$env:CLOUD = "1"
node video/demo/capture.cjs
```
A Chrome window opens at phone size and the demo plays itself (about 3 to 4 minutes, plus model time). While it runs, do not touch the mouse or keyboard, keep that window in front and uncovered, and keep other heavy programs closed: a window in the background records at a lower frame rate.

## Checks after each run (all must pass)
1. **The quote check.** The console prints either "quote check: a suggestion was left out (catch beat is true)" or "quote check: NOTHING left out on this run". The voice-over says "The model invented a sign Sam never mentioned. Hearth checks every quote and drops it." That must have really happened in the recording. If nothing was left out, run again, up to 3 runs in total. Never change code, prompts or Sam's text to force it. Report how many runs it took, or that it never happened.
2. **The cloud.** The console must print "cloud: the weekly reflection was written by Gemini in the cloud" and "cloud: the clinician link was created". If either says NOT, App Check or the network probably refused the automated browser. Run once more. If it fails again, keep the run that is best on the other checks and do the manual cloud recording below.
3. **Real model.** `video/demo/frames.json` says `"model": "chrome"`.
4. **What ran where.** Look at the frames around these marks in frames.json (frame times are in `frames[].t`; open the JPEGs). Confirm, and describe in one line each:
   - `cards`: cards made from Sam's words. Each quote is from Sam's text; nothing that helps ("calling my sister", "a walk in the morning") is filed as a sign.
   - `note` to `holiday_check`: the holiday question with Sam's dates.
   - `recall_ask`: Hearth recognises "avoiding people" as one of Sam's signs.
   - `draft`: a drafted text.
   - `ledger`: the privacy ledger lists those tasks as on this device, none in the cloud, none as a fallback.
   - `cloud_reflection`: a weekly reflection with the "cloud" badge, readable.
   - `share_link`: the link and "Valid for 7 days".
   - `ledger_cloud`: the cloud call with "What was sent" open, showing weekly numbers only (no notes, places or names).

   If any task shows a fallback, an unexpected cloud call or an error, report it with the frame number. Run again only if the cause was outside the app (for example the model still loading).
5. **Smooth.** Run this from the repository root and report the output:
   ```
   node -e "const j=require('./video/demo/frames.json'),f=j.frames,m=Object.fromEntries(j.marks.map(x=>[x.name,x.at]));for(const[n,a,b]of[['why scroll',m.why+2.65,m.why+4.3],['changed scroll',m.changed+2.65,m.changed+4.1],['cards scroll',m.cards_scroll,m.cards_scroll+1.6]]){const r=f.filter(x=>x.t>=a&&x.t<b),d=r.slice(1).map((x,i)=>x.t-r[i].t);console.log(n,'fps',(r.length/(b-a)).toFixed(1),'max gap',Math.max(...d).toFixed(3))}"
   ```
   Every line needs at least 30 fps and a max gap under 0.10 s. If not, close other programs and record again (at most 2 extra runs for this).

## Only if the cloud failed twice: a manual cloud recording
In your normal Chrome on https://hearth-9de01.web.app (where the cloud worked in the earlier live test):
1. Open DevTools, then device mode at 390 × 844.
2. Close DevTools' panels so only the phone view shows.
3. Start the Windows screen recording (Win + Alt + R).
4. In the app: Settings → Allow the cloud model → Weekly reflection → Review what would be shared → Share weekly summaries. Wait for the reflection with the "cloud" badge and hold 3 seconds. Then Settings → Share with your clinician → Create a link, and hold 3 seconds on "Valid for 7 days". Then Privacy → open "What was sent" on the cloud call and hold 3 seconds.
5. Stop the recording. Save it as `cloud.mp4` next to the zip.

## Deliver
1. Zip the folder `video/demo/frames_web` together with `video/demo/frames.json` (and `cloud.mp4` if you made one) into `hearth-nano-capture.zip` in your Downloads folder. Report its size.
2. `git status` must show no changes to tracked files.

## Report back, in this shape
- Number of runs, and for the kept run: the quote-check line, both cloud lines, `"model"`, and the frame count.
- The eight one-line checks from step 4.
- The output of the smoothness check.
- The zip path and size, and whether it contains `cloud.mp4`.
- Whether you used anything from the stash, with the diff.
- Anything that looked wrong on screen, with a frame number.
