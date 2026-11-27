import { mkdir, readdir, realpath, stat, writeFile } from "node:fs/promises";
import {
  resolve,
  relative,
  extname,
  basename,
  join,
  isAbsolute,
} from "node:path";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
const input = process.argv[2];
if (!input) {
  console.error("יש לספק נתיב לתיקיית חומרי הקורס.");
  process.exit(1);
}
const root = await realpath(input);
if (!(await stat(root)).isDirectory()) throw Error("יש לספק תיקייה");
const out = resolve("course-content-local");
const outRel = relative(root, out);
if (!outRel || (!outRel.startsWith("..") && !isAbsolute(outRel)))
  throw Error("יש לבחור תיקיית חומרי קורס ייעודית מחוץ לתיקיית המיפוי");
const videoTypes = new Set([".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi"]);
const resourceTypes = new Set([
  ".pdf",
  ".zip",
  ".doc",
  ".docx",
  ".xlsx",
  ".pptx",
  ".txt",
  ".rvt",
  ".rfa",
  ".rte",
]);
const probe = spawnSync("ffprobe", ["-version"]).status === 0;
const ffmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const scanId = randomUUID();
await mkdir(out, { recursive: true });
if (ffmpeg) await mkdir(join(out, scanId), { recursive: true });
const videos = [],
  resources = [];
function lessonNumber(path) {
  const match = basename(path).match(/^(?:שיעור\s+)?0?([1-8])(?:[ ._\-]|$)/);
  return match ? Number(match[1]) : null;
}
async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(absolute);
      continue;
    }
    if (!entry.isFile()) continue;
    const ext = extname(entry.name).toLowerCase();
    if (!videoTypes.has(ext) && !resourceTypes.has(ext)) continue;
    const path = relative(root, absolute),
      size = (await stat(absolute)).size;
    const item = { path, size, type: ext.slice(1), lesson: lessonNumber(path) };
    if (resourceTypes.has(ext)) {
      resources.push(item);
      continue;
    }
    const result = probe
      ? spawnSync(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            absolute,
          ],
          { encoding: "utf8" },
        )
      : null;
    const seconds = result?.status === 0 ? Number(result.stdout.trim()) : 0;
    const thumbnail = join(scanId, String(videos.length + 1) + ".jpg");
    const capture = ffmpeg
      ? spawnSync("ffmpeg", [
          "-v",
          "error",
          "-ss",
          String(seconds > 4 ? 2 : 0),
          "-i",
          absolute,
          "-frames:v",
          "1",
          "-vf",
          "scale=640:-2",
          "-n",
          join(out, thumbnail),
        ])
      : null;
    videos.push({
      ...item,
      durationSeconds: seconds > 0 ? Math.round(seconds) : null,
      thumbnail: capture?.status === 0 ? thumbnail : null,
    });
  }
}
await walk(root);
videos.sort(
  (a, b) =>
    (a.lesson ?? 99) - (b.lesson ?? 99) || a.path.localeCompare(b.path, "he"),
);
const orderConfirmed =
  videos.length === 8 &&
  new Set(videos.map((v) => v.lesson)).size === 8 &&
  videos.every((v) => v.lesson);
const bytes = videos.reduce((sum, v) => sum + v.size, 0);
const mb = (value) =>
  new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 }).format(
    value / 1e6,
  ) + " MB";
await writeFile(
  join(out, "manifest.json"),
  JSON.stringify(
    { root, orderConfirmed: Boolean(orderConfirmed), videos, resources },
    null,
    2,
  ),
);
console.table(
  [...videos, ...resources].map((f) => ({
    path: f.path,
    type: f.type,
    size: mb(f.size),
    lesson: f.lesson ?? "נדרש שיוך",
  })),
);
console.log("נפח סרטונים כולל", mb(bytes));
console.table(
  [10, 50, 100, 500].map((students) => ({
    students,
    oneCompleteView: mb(students * bytes),
  })),
);
if (!orderConfirmed)
  console.log("יש לאשר את שיוך הסרטונים לפני השימוש בנגן המקומי.");
for (const file of videos.filter((v) => v.type !== "mp4"))
  console.log("נדרש עותק MP4 תואם דפדפן עבור", file.path);
