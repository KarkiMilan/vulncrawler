import fs from "node:fs";
import path from "node:path";

const DIR = process.env.STATE_DIR || ".state";
const FILE = path.join(DIR, "seen.json");
const KEEP_DAYS = 120;

export function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return { sources: s.sources || {} };
  } catch {
    return { sources: {} };
  }
}

export function saveState(state) {
  const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
  for (const seen of Object.values(state.sources)) {
    for (const [id, ts] of Object.entries(seen)) {
      if (new Date(ts).getTime() < cutoff) delete seen[id];
    }
  }
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(state, null, 1));
}
