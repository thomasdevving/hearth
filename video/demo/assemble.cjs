// Builds everything jury.html needs from the voice-over clips and the screen recordings:
//   video/demo/vo.wav          the soundtrack: voice-over (pauses and false starts cut) over quiet music
//   video/demo/timeline.json   when each section and demo beat starts, and which frames it shows
//   video/demo/frames/<dir>/   JPEG frames at 30 fps (webcam, web app and iOS Simulator recordings)
// Inputs (not in git): video/demo/clips/c0..c3.mov (Photo Booth), the web recording from capture.cjs
// (frames_web/, frames.json) and, for any ios: beat, video/demo/clips/ios/*.mp4.
//   node video/demo/assemble.cjs
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const DIR = __dirname;
const FPS = 30;
const vo = JSON.parse(fs.readFileSync(path.join(DIR, "vo.json"), "utf8"));
const screens = JSON.parse(fs.readFileSync(path.join(DIR, "screens.json"), "utf8"));
const web = fs.existsSync(path.join(DIR, "frames.json")) ? JSON.parse(fs.readFileSync(path.join(DIR, "frames.json"), "utf8")) : { frames: [], marks: [] };
const clip = (id) => path.join(DIR, "clips", `${id}.mov`);
const ff = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);

function frames(dir, src, from, to, vf) {
  const out = path.join(DIR, "frames", dir);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  ff(["-ss", String(from), "-to", String(to), "-i", src, "-vf", `fps=${FPS},${vf}`, "-q:v", "3", "-start_number", "0", path.join(out, "f%05d.jpg")]);
  return fs.readdirSync(out).filter((f) => f.endsWith(".jpg")).length;
}

const timeline = { fps: FPS, sections: [], total: 0 };
const pieces = []; // [clip, in, out, at]
let t = 0;
for (const s of vo.sections) {
  if (s.beats) {
    const sec = { id: s.id, start: t, beats: [] };
    for (let b of s.beats) {
      // A beat with no clip yet (a line still to record) is a silent placeholder of `len` s.
      // `skip: [a, b]` cuts a phrase out of the middle of a line (both ends in a pause).
      const cut = b.skip ? b.skip[1] - b.skip[0] : 0;
      const len = b.clip ? b.out - b.in - cut + b.pad : b.len;
      if (b.clip && b.skip) pieces.push([b.clip, b.in, b.skip[0], t], [b.clip, b.skip[1], b.out, t + b.skip[0] - b.in]);
      else if (b.clip) pieces.push([b.clip, b.in, b.out, t]);
      const beat = { ...b, start: t - sec.start, len };
      // A Gemini Nano beat plays from the web recording only when that recording was made in
      // Chrome with the real model (frames.json "model": "chrome"); otherwise it stays a placeholder.
      const nanoLive = (b.screen === "nano" || b.screen === "cloud") && web.model === "chrome" && screens.web[b.id] && web.marks.some((m) => m.name === (screens.web[b.id].ranges?.[0][0] ?? screens.web[b.id].mark));
      if (nanoLive) b = { ...b, screen: `web:${b.id}` };
      if (b.screen.startsWith("web:")) {
        // The web app, recorded by capture.cjs: the screencast's frames, resampled to a steady
        // 30 fps from the beat's mark (screens.json). A still screen holds its last frame.
        const sc = screens.web[b.screen.slice(4)];
        if (!sc) throw new Error(`no screen ${b.screen} in screens.json`);
        const markAt = (name) => { const m = web.marks.find((x) => x.name === name); if (!m) throw new Error(`no mark ${name} in frames.json`); return m.at; };
        // One run from a mark, or several [mark, offset, seconds] ranges cut together.
        const parts = sc.ranges ? sc.ranges.map(([m, off, dur]) => ({ from: markAt(m) + off, dur })) : [{ from: markAt(sc.mark) + (sc.offset ?? 0), dur: Infinity }];
        beat.dir = `web_${b.id}`;
        const out = path.join(DIR, "frames", beat.dir);
        fs.rmSync(out, { recursive: true, force: true });
        fs.mkdirSync(out, { recursive: true });
        const n = Math.ceil(len * FPS);
        const at = (ft) => { let j = 0; while (j + 1 < web.frames.length && web.frames[j + 1].t <= ft) j++; return path.join(DIR, "frames_web", web.frames[j].file); };
        // `pan`: a scroll that jumped is replaced by a smooth one, built from the frames before and
        // after it (stacked, then a moving crop); the rest of the recording shifts by the extra time.
        const pan = sc.pan && { a: markAt(sc.mark) + sc.pan.from, b: markAt(sc.mark) + sc.pan.to, ...sc.pan };
        for (let k = 0; k < n; k++) {
          let lt = k / FPS, p = 0;
          while (p < parts.length - 1 && lt >= parts[p].dur) { lt -= parts[p].dur; p++; }
          let ft = parts[p].from + Math.min(lt, parts[p].dur - 0.001); // the last range holds its end
          const dst = path.join(out, `f${String(k).padStart(5, "0")}.jpg`);
          if (pan && ft >= pan.a && ft < pan.a + pan.dur) {
            const u = (ft - pan.a) / pan.dur, e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
            const y = Math.round(pan.dy * e);
            ff(["-i", at(pan.a), "-i", at(pan.b), "-filter_complex", `[0]crop=iw:${pan.dy}:0:0[top];[top][1]vstack,crop=iw:ih-${pan.dy}:0:${y}`, "-frames:v", "1", "-q:v", "2", dst]);
            continue;
          }
          if (pan && ft >= pan.a + pan.dur) ft -= pan.dur - (pan.b - pan.a);
          fs.copyFileSync(at(ft), dst);
        }
        beat.count = n;
      } else if (b.screen.startsWith("ios:")) {
        const sc = screens.ios[b.screen.slice(4)];
        if (!sc) throw new Error(`no screen ${b.screen} in screens.json`);
        // The recording plays at 1×; if the line is longer, the last frame holds (jury.html).
        const src = path.join(DIR, "clips", "ios", sc.file);
        const lead = sc.lead ? `tpad=start_duration=${sc.lead}:start_mode=clone,` : "";
        beat.dir = `ios_${b.id}`;
        if (sc.ranges) {
          const sel = sc.ranges.map(([a, z]) => `between(t,${a},${z})`).join("+");
          beat.count = frames(beat.dir, src, 0, sc.ranges[sc.ranges.length - 1][1], `select='${sel}',setpts=N/${FPS}/TB,${lead}scale=780:-2`);
        } else {
          beat.count = frames(beat.dir, src, sc.from, sc.to ?? sc.from + len, `${lead}scale=780:-2`);
        }
      }
      sec.beats.push(beat);
      t += len;
    }
    sec.len = t - sec.start;
    timeline.sections.push(sec);
    continue;
  }
  const len = s.out - s.in + s.pad;
  const sec = { id: s.id, start: t, len, text: s.text };
  pieces.push([s.clip, s.in, s.out, t]);
  if (s.webcam) {
    sec.webcam = s.webcam;
    sec.dir = `webcam_${s.id}`;
    // The small webcam at the close runs on a little past the last word, so it can fade out
    // while you are still on camera rather than freezing.
    const camOut = s.webcam === "pip" ? s.out + Math.min(s.pad, 1.6) : s.out;
    sec.count = frames(sec.dir, clip(s.clip), s.in, camOut, s.webcam === "full" ? "scale=1620:1080" : "scale=540:360");
  }
  timeline.sections.push(sec);
  t += len;
}
timeline.total = Math.round(t * 100) / 100;
fs.writeFileSync(path.join(DIR, "timeline.json"), JSON.stringify(timeline, null, 1));

// The soundtrack: each line cut from its clip, denoised (FFT noise reduction that tracks the
// room's hiss), short fades, placed at its start, then high-pass, gentle compression and
// -16 LUFS. Under it, the quiet music bed from music.cjs, ducked while the voice speaks.
execFileSync("node", [path.join(DIR, "music.cjs"), String(timeline.total)], { stdio: "inherit" });
const inputs = [];
const parts = [];
pieces.forEach(([c, a, b, at], i) => {
  inputs.push("-ss", String(a), "-to", String(b), "-i", clip(c));
  const d = b - a;
  parts.push(`[${i}:a]aresample=48000,aformat=channel_layouts=mono,afftdn=nr=14:nf=-56:tn=1,afade=t=in:d=0.04,afade=t=out:st=${(d - 0.06).toFixed(3)}:d=0.06,adelay=${Math.round(at * 1000)}[a${i}]`);
});
const m = pieces.length;
inputs.push("-i", path.join(DIR, "music.wav"));
const voice = `${pieces.map((_, i) => `[a${i}]`).join("")}amix=inputs=${m}:normalize=0,highpass=f=80,acompressor=threshold=-20dB:ratio=3:attack=10:release=200,loudnorm=I=-16:TP=-1.5:LRA=11,apad=whole_dur=${timeline.total},aformat=channel_layouts=stereo,asplit[v1][v2]`;
const music = `[${m}:a]aresample=48000,volume=-14dB[mu];[mu][v2]sidechaincompress=threshold=0.03:ratio=5:attack=120:release=1200:makeup=1[duck]`;
const mix = `[v1][duck]amix=inputs=2:normalize=0,alimiter=limit=0.89[out]`;
ff([...inputs, "-filter_complex", [...parts, voice, music, mix].join(";"), "-map", "[out]", "-ar", "48000", "-ac", "2", "-t", String(timeline.total), path.join(DIR, "vo.wav")]);
console.log("timeline", timeline.total.toFixed(1), "s,", pieces.length, "lines");
for (const s of timeline.sections) console.log(s.id.padEnd(9), s.start.toFixed(1).padStart(6), (s.len ?? 0).toFixed(1).padStart(5));
