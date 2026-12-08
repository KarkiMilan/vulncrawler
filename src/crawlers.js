import { XMLParser } from "fast-xml-parser";

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
});

const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const text = (v) => (v == null ? "" : typeof v === "object" ? String(v["#text"] ?? "") : String(v)).trim();
const clean = (s) => s.replace(/\s+/g, " ").trim();

async function fetchText(ctx, url) {
  const res = await ctx.request.get(url, {
    timeout: 30_000,
    headers: { accept: "application/rss+xml,application/atom+xml,application/xml,application/json,*/*" },
  });
  if (!res.ok()) throw new Error(`HTTP ${res.status()} for ${url}`);
  return res.text();
}

async function withPage(ctx, fn) {
  const page = await ctx.newPage();
  // skip heavy assets, we only need the DOM
  await page.route("**/*", (route) => {
    const t = route.request().resourceType();
    return ["image", "media", "font"].includes(t) ? route.abort() : route.continue();
  });
  try {
    return await fn(page);
  } finally {
    await page.close();
  }
}

/* ---------------------------------------------------------------- feeds */
async function crawlFeed(ctx, src) {
  const doc = xml.parse(await fetchText(ctx, src.url));
  const rssItems = arr(doc?.rss?.channel?.item);
  const atomItems = arr(doc?.feed?.entry);
  const rdfItems = arr(doc?.["rdf:RDF"]?.item);

  return [...rssItems, ...rdfItems, ...atomItems].map((it) => {
    const link = Array.isArray(it.link)
      ? it.link.find((l) => l?.["@_rel"] === "alternate")?.["@_href"] ?? it.link[0]?.["@_href"] ?? text(it.link[0])
      : it.link?.["@_href"] ?? text(it.link);
    return {
      id: text(it.guid) || text(it.id) || link,
      title: clean(text(it.title)),
      url: link,
      date: text(it.pubDate) || text(it.published) || text(it.updated) || text(it["dc:date"]) || null,
    };
  });
}

/* --------------------------------------------------------------- github */
async function crawlGithub(ctx, src) {
  return withPage(ctx, async (page) => {
    await page.goto(src.url, { waitUntil: "domcontentloaded", timeout: 45_000 });
    try {
      await page.waitForSelector('a[href*="/security/advisories/GHSA-"]', { timeout: 8_000 });
    } catch {
      return []; // repo simply has no published advisories (or none visible)
    }
    const items = await page.evaluate(() => {
      const map = new Map();
      for (const a of document.querySelectorAll('a[href*="/security/advisories/GHSA-"]')) {
        const url = a.href.split("#")[0];
        const title = (a.textContent || "").replace(/\s+/g, " ").trim();
        if (!title) continue;
        const row = a.closest("li") || a.closest('[class*="Box-row"]') || a.parentElement?.parentElement;
        const t = row?.querySelector("relative-time, time");
        const prev = map.get(url);
        if (!prev || title.length > prev.title.length) {
          map.set(url, { url, title, date: t?.getAttribute("datetime") || prev?.date || null });
        }
      }
      return [...map.values()];
    });
    return items.slice(0, 30).map((i) => ({ ...i, id: i.url, title: `${i.title} (${src.repo})` }));
  });
}

/* ---------------------------------------------------------------- links */
async function crawlLinks(ctx, src) {
  return withPage(ctx, async (page) => {
    await page.goto(src.url, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
    const items = await page.evaluate(
      ({ source, flags }) => {
        const re = new RegExp(source, flags);
        const map = new Map();
        for (const a of document.querySelectorAll("a[href]")) {
          const url = a.href.split("#")[0];
          const title = (a.textContent || "").replace(/\s+/g, " ").trim();
          if (!re.test(url) || title.length < 6) continue;
          const row = a.closest("li, tr, article") || a.parentElement;
          const t = row?.querySelector("time, relative-time");
          const prev = map.get(url);
          if (!prev || title.length > prev.title.length) {
            map.set(url, { url, title, date: t?.getAttribute("datetime") || null });
          }
        }
        return [...map.values()];
      },
      { source: src.linkPattern.source, flags: src.linkPattern.flags.replace("g", "") },
    );
    return items.slice(0, 60).map((i) => ({ ...i, id: i.url }));
  });
}

/* ----------------------------------------------------------------- CISA */
async function crawlCisa(ctx, src) {
  const json = JSON.parse(await fetchText(ctx, src.url));
  return (json.vulnerabilities || []).map((v) => ({
    id: v.cveID,
    title: `${v.cveID} — ${v.vendorProject} ${v.product}: ${v.vulnerabilityName} (actively exploited)`,
    url: `https://nvd.nist.gov/vuln/detail/${v.cveID}`,
    date: v.dateAdded ? `${v.dateAdded}T00:00:00Z` : null,
  }));
}

const handlers = { feed: crawlFeed, github: crawlGithub, links: crawlLinks, cisa: crawlCisa };

export async function crawlSource(ctx, src) {
  const handler = handlers[src.type];
  if (!handler) throw new Error(`Unknown source type: ${src.type}`);
  let items = await handler(ctx, src);
  if (src.filter) items = items.filter((i) => src.filter.test(i.title));
  return items.filter((i) => i.title && (i.url || i.id));
}
