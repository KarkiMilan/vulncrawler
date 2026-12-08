import "dotenv/config";
import fs from "node:fs";
import { chromium } from "playwright";
import { sources } from "./sources.js";
import { crawlSource } from "./crawlers.js";
import { loadState, saveState } from "./state.js";
import { sendEmail, escapeHtml } from "./email.js";

const argv = new Set(process.argv.slice(2));
const DRY = argv.has("--dry-run");
const LOOKBACK_MS = Number(process.env.LOOKBACK_HOURS || 48) * 3_600_000;
const CONCURRENCY = Math.max(1, Number(process.env.CONCURRENCY || 3));
const NOTIFY_ERRORS = (process.env.NOTIFY_ERRORS ?? "true") !== "false";
const ONLY = process.env.ONLY_SOURCES?.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 vuln-watch/1.0";

async function withRetry(fn, tries = 3) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      err = e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw err;
}

/**
 * An item is "new" when we haven't seen its id before AND
 *  - its publish date is within LOOKBACK_HOURS, or
 *  - it has no date and the source was already baselined on a previous run.
 * Everything else is silently recorded (so first runs never spam you).
 */
function detectNew(src, items, state, now) {
  const known = state.sources[src.name];
  const firstRun = !known;
  const seen = known ?? {};
  const fresh = [];

  for (const it of items) {
    const id = it.id || it.url || it.title;
    if (seen[id]) continue;
    const d = it.date ? new Date(it.date) : null;
    const hasDate = d && !Number.isNaN(d.getTime());
    const isNew = hasDate ? now - d.getTime() <= LOOKBACK_MS : !firstRun;
    if (isNew) fresh.push({ ...it, source: src.name, emoji: src.emoji || "🔴", ts: hasDate ? d.getTime() : now });
    seen[id] = new Date(now).toISOString();
  }
  state.sources[src.name] = seen;
  return fresh;
}

function buildMessage(findings) {
  const today = new Date().toISOString().slice(0, 10);
  const lines = [`🛡️ <b>${findings.length} new vulnerability alert${findings.length > 1 ? "s" : ""}</b> — ${today}`, ""];
  const bySource = new Map();
  for (const f of findings) {
    if (!bySource.has(f.source)) bySource.set(f.source, []);
    bySource.get(f.source).push(f);
  }
  for (const [name, list] of bySource) {
    lines.push(`${list[0].emoji} <b>${escapeHtml(name)}</b>`);
    for (const f of list.sort((a, b) => b.ts - a.ts)) {
      const title = escapeHtml(f.title.slice(0, 220));
      const link = f.url ? `<a href="${escapeHtml(f.url)}">${title}</a>` : title;
      lines.push(`• ${link}`);
    }
    lines.push("");
  }
  return lines.join("<br>\n");
}

async function main() {
  if (argv.has("--test-email")) {
    await sendEmail("vuln-watch email test", "<p>✅ vuln-watch: Gmail connection works.</p>");
    console.log("Test message sent.");
    return;
  }

  const list = ONLY ? sources.filter((s) => ONLY.includes(s.name.toLowerCase())) : sources;
  console.log(`Scanning ${list.length} sources${DRY ? " (dry run)" : ""}…`);

  const state = loadState();
  const now = Date.now();
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ userAgent: UA, locale: "en-US" });

  const findings = [];
  const errors = [];
  let okCount = 0;
  const queue = [...list];

  const worker = async () => {
    while (queue.length) {
      const src = queue.shift();
      try {
        const items = await withRetry(() => crawlSource(ctx, src));
        const fresh = detectNew(src, items, state, now);
        findings.push(...fresh);
        okCount++;
        console.log(`✔ ${src.name}: ${items.length} items, ${fresh.length} new`);
      } catch (e) {
        errors.push({ source: src.name, error: String(e.message || e).slice(0, 160) });
        console.warn(`✘ ${src.name}: ${e.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await browser.close();

  fs.writeFileSync("report.json", JSON.stringify({ at: new Date(now).toISOString(), findings, errors }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const md = [`## Vulnerability scan`, `Sources OK: ${okCount}/${list.length} · New: ${findings.length}`, ""];
    findings.forEach((f) => md.push(`- **${f.source}** — [${f.title}](${f.url})`));
    errors.forEach((e) => md.push(`- ⚠️ ${e.source}: ${e.error}`));
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.join("\n") + "\n");
  }

  if (DRY) {
    console.log("\n--- DRY RUN (nothing sent, state not saved) ---");
    findings.forEach((f) => console.log(`[${f.source}] ${f.title}\n   ${f.url}`));
    return;
  }

  if (findings.length) {
    await sendEmail(`${findings.length} new vulnerability alert${findings.length > 1 ? "s" : ""}`, buildMessage(findings));
  }

  if (errors.length && NOTIFY_ERRORS) {
    const lines = [`⚠️ <b>${errors.length} source(s) failed</b>`];
    errors.forEach((e) => lines.push(`• ${escapeHtml(e.source)}: ${escapeHtml(e.error)}`));
    await sendEmail("vuln-watch source errors", lines.join("<br>\n")).catch((e) =>
      console.warn("Could not send error report:", e.message),
    );
  }

  // Only persist state after alerts were delivered, so an email failure retries next run.
  saveState(state);
  console.log(`Done. ${findings.length} new, ${errors.length} failed.`);
  if (okCount === 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
