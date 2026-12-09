// Runs the content script and stylesheet against saved pages in jsdom and checks what gets hidden.
//
//   npm test                  checks the trimmed pages in test/pages/
//   npm test -- fixtures/x.html  also reports what's hidden on a real snapshot (no checks)
//
// Real snapshots contain personal data, so keep them in fixtures/, which git ignores.
// jsdom doesn't render, so "hidden" means: matched by a display:none rule in content.css,
// or inside such an element.
import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

const ALL_ON = {
  enabled: true, hidePromoted: true, hidePromotedJobs: true, hideSuggested: true,
  hideNavHome: true, hideNavNotifications: true, hideNotificationBadges: true, hidePremiumUpsells: true,
};

async function load(html, url, settings) {
  const dom = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.chrome = {
    storage: {
      local: { get: async (k) => (k === "settings" ? { settings } : {}), set: async () => {} },
      sync: { get: async () => ({}) },
      onChanged: { addListener() {} },
    },
  };
  w.eval(read("src/settings.js"));
  w.eval(read("src/content.js"));
  await new Promise((r) => setTimeout(r, 600)); // let the first label scan run

  const hidden = new Set();
  for (const m of read("src/content.css").matchAll(/([^{}]+)\{\s*display:\s*none !important;\s*\}/g)) {
    const sel = m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim();
    try {
      w.document.querySelectorAll(sel).forEach((e) => hidden.add(e));
    } catch (err) {
      console.warn(`  selector jsdom can't parse, skipped: ${sel.slice(0, 60)}…`);
    }
  }
  const isHidden = (e) => {
    for (let x = e; x; x = x.parentElement) if (hidden.has(x)) return true;
    return false;
  };
  return { w, d: w.document, hidden, isHidden, close: () => w.close() };
}

const CASES = [
  {
    page: "test/pages/jobs-home.html",
    url: "https://www.linkedin.com/jobs/",
    settings: ALL_ON,
    expect: {
      hidden: ["#j1", "#j3", "#explore h2", "#upsell p", "button[aria-label^=Home]", 'a[href*="notifications"]', "span[data-color-scheme]"],
      visible: ["#j2", "#prefs h2", "#match h2", "#recent h2", "a[aria-label=Jobs]"],
    },
  },
];

let failed = 0;
for (const c of CASES) {
  console.log(c.page);
  const p = await load(read(c.page), c.url, c.settings);
  for (const [want, sels] of Object.entries(c.expect)) {
    for (const sel of sels) {
      const el = p.d.querySelector(sel);
      const ok = el && p.isHidden(el) === (want === "hidden");
      if (!ok) failed++;
      console.log(`  ${ok ? "ok  " : "FAIL"} ${sel} ${want}${el ? "" : " (not found)"}`);
    }
  }
  p.close();
}

// Real snapshots: report hidden headings and job cards so changes are easy to eyeball.
for (const file of process.argv.slice(2)) {
  const html = fs.readFileSync(file, "utf8");
  const url = (html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/) || [])[1] || "https://www.linkedin.com/jobs/";
  console.log(`\n${file} (as ${url})`);
  const p = await load(html, url, ALL_ON);
  for (const h of p.d.querySelectorAll("h1, h2, h3")) {
    console.log(`  ${p.isHidden(h) ? "hidden " : "visible"} ${h.textContent.trim().slice(0, 70)}`);
  }
  const cards = [...p.d.querySelectorAll('a[href*="currentJobId="]')];
  console.log(`  job cards: ${cards.filter(p.isHidden).length} hidden of ${cards.length}`);
  p.close();
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");
