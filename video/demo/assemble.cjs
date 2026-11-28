// Builds everything jury.html needs from the voice-over clips and the screen recordings:
//   video/demo/vo.wav          the voice-over on the final timeline (pauses and false starts cut)
//   video/demo/timeline.json   when each section and demo beat starts, and which frames it shows
//   video/demo/frames/<dir>/   JPEG frames at 30 fps (webcam and iOS Simulator recordings)
// Inputs (not in git): video/demo/clips/c0..c3.mov (Photo Booth) and video/demo/clips/ios/*.mp4.
//   node video/demo/assemble.cjs
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const DIR = __dirname;
const FPS = 30;
const vo = JSON.parse(fs.readFileSync(path.join(DIR, "vo.json"), "utf8"));
const screens = JSON.parse(fs.readFileSync(path.join(DIR, "screens.json"), "utf8"));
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
    for (const b of s.beats) {
      const len = b.out - b.in + b.pad;
      pieces.push([b.clip, b.in, b.out, t]);
      const beat = { ...b, start: t - sec.start, len };
      if (b.screen.startsWith("ios:")) {
        const sc = screens[b.screen.slice(4)];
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
    sec.count = frames(sec.dir, clip(s.clip), s.in, s.out, s.webcam === "full" ? "scale=1620:1080" : "scale=540:360");
  }
  timeline.sections.push(sec);
  t += len;
}
timeline.total = Math.round(t * 100) / 100;
fs.writeFileSync(path.join(DIR, "timeline.json"), JSON.stringify(timeline, null, 1));

// The voice-over: each line cut from its clip with short fades, placed at its start, then
// cleaned up a little (high-pass, gentle compression) and brought to -16 LUFS.
const inputs = [];
const parts = [];
pieces.forEach(([c, a, b, at], i) => {
  inputs.push("-ss", String(a), "-to", String(b), "-i", clip(c));
  const d = b - a;
  parts.push(`[${i}:a]aresample=48000,aformat=channel_layouts=mono,afade=t=in:d=0.04,afade=t=out:st=${(d - 0.06).toFixed(3)}:d=0.06,adelay=${Math.round(at * 1000)}[a${i}]`);
});
const mix = `${pieces.map((_, i) => `[a${i}]`).join("")}amix=inputs=${pieces.length}:normalize=0,highpass=f=80,acompressor=threshold=-20dB:ratio=3:attack=10:release=200,loudnorm=I=-16:TP=-1.5:LRA=11,apad=whole_dur=${timeline.total}[out]`;
ff([...inputs, "-filter_complex", [...parts, mix].join(";"), "-map", "[out]", "-ar", "48000", "-ac", "2", path.join(DIR, "vo.wav")]);
console.log("timeline", timeline.total.toFixed(1), "s,", pieces.length, "lines");
for (const s of timeline.sections) console.log(s.id.padEnd(9), s.start.toFixed(1).padStart(6), (s.len ?? 0).toFixed(1).padStart(5));
