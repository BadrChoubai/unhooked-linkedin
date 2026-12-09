// Runs on every linkedin.com page at document_start.
//
// How hiding works: this script writes the enabled options as tokens on
// <html data-ul="on hideFeed ...">, plus the current page type as
// <html data-ul-page="feed|jobs|profile|...">. content.css hides elements
// based on those attributes, so most hiding is plain CSS and doesn't flicker.
// Posts and job cards that can only be recognised by their text ("Promoted",
// "Suggested") get marked with data-ul-* attributes by scanLabels().
(() => {
  const { api, DEFAULTS, BOOLEAN_KEYS, ALWAYS_ALLOWED, todayKey, parseAllowlist, loadSettings, loadUsage } = globalThis.UL;
  const root = document.documentElement;

  let settings = { ...DEFAULTS }; // hide-by-default until real settings load
  let usedSeconds = 0;
  let lastHref = "";

  // ---------- page classification ----------

  function pageType(path) {
    if (/^\/feed\/?$/.test(path)) return "feed";
    if (path.startsWith("/jobs") || path.startsWith("/search/results/jobs")) return "jobs";
    if (path.startsWith("/in/")) return "profile";
    if (path.startsWith("/mynetwork")) return "network";
    if (path.startsWith("/company/")) return "company";
    if (path.startsWith("/messaging")) return "messaging";
    return "other";
  }

  // "/jobs" allows "/jobs", "/jobs/" and "/jobs/view/123", but not "/jobsfoo".
  function isAllowed(path, list) {
    return list.some((prefix) => {
      const p = prefix.replace(/\/+$/, "");
      return path === p || path.startsWith(p + "/");
    });
  }

  // ---------- applying settings to the page ----------

  function tokens() {
    if (!settings.enabled) return "";
    return ["on", ...BOOLEAN_KEYS.filter((k) => settings[k])].join(" ");
  }

  function applyAttributes() {
    const t = tokens();
    // LinkedIn may rewrite <html> attributes, so this is re-asserted on every tick.
    if (root.getAttribute("data-ul") !== t) root.setAttribute("data-ul", t);
    const page = pageType(location.pathname);
    if (root.getAttribute("data-ul-page") !== page) root.setAttribute("data-ul-page", page);
  }

  function maybeRedirect() {
    if (!settings.enabled) return false;
    const path = location.pathname;
    if (settings.redirectFeedToJobs && /^\/feed\/?$/.test(path)) {
      location.replace("/jobs/");
      return true;
    }
    if (settings.redirectNetworkToInvites && /^\/mynetwork\/?(grow\/?)?$/.test(path)) {
      location.replace("/mynetwork/invitation-manager/");
      return true;
    }
    return false;
  }

  function limitReached() {
    const limit = Number(settings.dailyLimitMinutes) || 0;
    return limit > 0 && usedSeconds >= limit * 60;
  }

  function focusBlocked() {
    if (!settings.focusMode) return false;
    const path = location.pathname;
    if (isAllowed(path, ALWAYS_ALLOWED)) return false;
    return !isAllowed(path, parseAllowlist(settings.focusAllowlist));
  }

  function updateBlocker() {
    if (!settings.enabled || isAllowed(location.pathname, ALWAYS_ALLOWED)) return showBlocker(null);
    if (limitReached()) return showBlocker("limit");
    if (focusBlocked()) return showBlocker("focus");
    showBlocker(null);
  }

  // ---------- blocking overlay ----------

  let blocker = null;
  let blockerReason = null;

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    Object.assign(node, props);
    for (const c of children) node.append(c);
    return node;
  }

  function showBlocker(reason) {
    if (reason === blockerReason && (!reason || blocker?.isConnected)) return;
    blockerReason = reason;
    blocker?.remove();
    blocker = null;
    root.toggleAttribute("data-ul-blocked", !!reason);
    if (!reason) return;

    const limit = Number(settings.dailyLimitMinutes) || 0;
    const title = reason === "limit" ? "Time's up for today" : "Not on your job-search list";
    const text = reason === "limit"
      ? `You've used your ${limit} minute${limit === 1 ? "" : "s"} of LinkedIn today. You can change the limit in the Unhooked popup.`
      : "Focus mode only allows job-search pages. You can edit the allowed pages in the Unhooked popup.";

    const actions = reason === "focus"
      ? [el("a", { href: "/jobs/", textContent: "Go to Jobs" }), el("a", { href: "/messaging/", textContent: "Messaging" })]
      : [];

    blocker = el("div", { id: "ul-blocker" }, [
      el("div", { className: "ul-card" }, [
        el("h1", { textContent: title }),
        el("p", { textContent: text }),
        el("div", { className: "ul-actions" }, actions),
      ]),
    ]);
    root.append(blocker);
    // Stop any video or audio playing behind the overlay.
    document.querySelectorAll("video, audio").forEach((m) => m.pause?.());
  }

  // ---------- text-based detection (promoted / suggested) ----------

  const POST_SEL = [
    ".feed-shared-update-v2",
    "[data-finite-scroll-hotkey-item]",
    '[data-id^="urn:li:activity"]',
    '[data-urn^="urn:li:activity"]',
    '[data-id^="urn:li:aggregate"]',
    '[data-urn^="urn:li:aggregate"]',
    '[data-view-name="feed-full-update"]',
  ].join(",");

  const JOB_SEL = [
    "li[data-occludable-job-id]",
    ".jobs-search-results__list-item",
    ".scaffold-layout__list-item",
    ".job-card-container",
    "[data-job-id]",
    // 2026 redesign: job cards are links to the search results with the job selected.
    'a[href*="currentJobId="]',
    // ...and on a job's page, the list beside it holds link-less cards with this key.
    '[componentkey^="job-card-component-ref"]',
  ].join(",");

  const PROMOTED_RE = /^(promoted|sponsored)(\s+by\s.+)?$/i;
  const SUGGESTED_RE = /^suggested$/i;

  // The outermost ancestor matching `selector`, so the whole card is hidden.
  function outermost(node, selector) {
    let found = null;
    let cur = node.parentElement?.closest(selector);
    while (cur) {
      found = cur;
      cur = cur.parentElement?.closest(selector);
    }
    return found;
  }

  function scanLabels() {
    if (!settings.enabled) return;
    const wantPosts = settings.hidePromoted || settings.hideSuggested;
    const wantJobs = settings.hidePromotedJobs;
    if (!wantPosts && !wantJobs) return;
    const scope = document.querySelector("main") || document.body;
    if (!scope) return;

    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.nodeValue.trim();
      if (text.length < 8 || text.length > 120) continue; // cheap filter
      const promoted = PROMOTED_RE.test(text);
      const suggested = !promoted && SUGGESTED_RE.test(text);
      if (!promoted && !suggested) continue;

      const post = wantPosts ? outermost(n, POST_SEL) : null;
      if (post) {
        post.setAttribute(promoted ? "data-ul-promoted" : "data-ul-suggested", "");
        continue;
      }
      if (!promoted) continue;

      const job = outermost(n, JOB_SEL);
      if (job) {
        // In the redesign each card sits alone in a display:contents wrapper: hide that instead.
        const wrap = job.parentElement;
        const target = wrap?.matches('[data-display-contents="true"]') && wrap.childElementCount === 1 ? wrap : job;
        if (wantJobs) target.setAttribute("data-ul-promoted-job", "");
        continue; // a promoted job card never hides the section it's listed in
      }
      if (settings.hidePromoted) {
        const section = promotedSection(n);
        if (section) section.setAttribute("data-ul-promoted-section", "");
      }
    }
  }

  // A promoted module that isn't a post or a job card, like "Explore companies that hire for
  // your skills" on the Jobs home page. Finds the nearest ancestor of the label with a heading,
  // then widens to the largest ancestor that still has only that one heading, since the label
  // often sits in a small header next to the heading, apart from the module's content.
  // Gives up rather than risk hiding too much: when the label is in a list item (likely a card
  // in a list), or the area has several headings, links to job postings, a search field or a
  // page title. Widens at most four levels.
  function promotedSection(textNode) {
    const label = textNode.parentElement;
    if (!label || label.closest("li, article, [data-ul-promoted-section]")) return null;

    const fits = (el) =>
      el && el !== document.body && el.tagName !== "MAIN" &&
      el.querySelectorAll("h2").length === 1 &&
      !el.querySelector('a[href*="/jobs/view/"], a[href*="currentJobId="], input, textarea, form, h1');

    let el = label.parentElement;
    while (el && el !== document.body && el.tagName !== "MAIN" && !el.querySelector("h2")) el = el.parentElement;
    if (!fits(el)) return null;
    for (let i = 0; i < 4 && fits(el.parentElement); i++) el = el.parentElement;
    return el;
  }

  let scanQueued = false;
  function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    setTimeout(() => {
      scanQueued = false;
      scanLabels();
    }, 250);
  }

  // ---------- tab title counts ----------

  function cleanTitle() {
    if (!settings.enabled || !settings.hideNotificationBadges) return;
    const cleaned = document.title.replace(/^\(\d+\+?\)\s*/, "");
    if (cleaned !== document.title) document.title = cleaned;
  }

  // ---------- time tracking ----------

  let lastTick = Date.now();

  async function trackTime() {
    const now = Date.now();
    const delta = Math.min((now - lastTick) / 1000, 10); // cap gaps from sleep/throttling
    lastTick = now;
    // Only the visible, focused tab counts, so several open tabs aren't double-counted.
    if (document.visibilityState !== "visible" || !document.hasFocus()) return;

    const key = todayKey();
    const usage = await loadUsage();
    usage[key] = (usage[key] || 0) + delta;
    // Keep two weeks of history.
    const keys = Object.keys(usage).sort();
    for (const old of keys.slice(0, Math.max(0, keys.length - 14))) delete usage[old];
    usedSeconds = usage[key];
    await api.storage.local.set({ usage });
  }

  // ---------- main loop ----------

  function tick() {
    applyAttributes();
    if (location.href !== lastHref) {
      lastHref = location.href;
      if (maybeRedirect()) return;
      queueScan();
    }
    updateBlocker();
    cleanTitle();
  }

  async function init() {
    applyAttributes(); // defaults, before storage answers

    try {
      settings = await loadSettings();
      usedSeconds = (await loadUsage())[todayKey()] || 0;
    } catch (err) {
      // Keep going with the defaults, so the page is still cleaned up and the popup still works
      console.error("Unhooked: couldn't load settings", err);
    }
    tick();

    api.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.settings) {
        settings = { ...DEFAULTS, ...(changes.settings.newValue || {}) };
        lastHref = ""; // re-run redirects and scans with the new settings
        tick();
      }
      if (changes.usage) {
        usedSeconds = (changes.usage.newValue || {})[todayKey()] || 0;
        updateBlocker();
      }
    });

    new MutationObserver(queueScan).observe(document.documentElement, { childList: true, subtree: true });
    // LinkedIn is a single-page app: poll for URL changes instead of relying on page loads.
    setInterval(tick, 400);
    setInterval(trackTime, 5000);
  }

  init();
})();
