// Shared by the content script and the popup: option list, defaults, helpers.
(() => {
  const GROUPS = [
    {
      title: "Job search focus",
      items: [
        { key: "redirectFeedToJobs", label: "Redirect Home feed to Jobs", default: true },
        { key: "redirectNetworkToInvites", label: "Redirect My Network to Invitations", hint: "Skips \"People you may know\"", default: false },
        { key: "focusMode", label: "Focus mode: only allow job-search pages", hint: "Other pages are blocked. Edit the allowed pages below.", default: false },
        { key: "hidePromotedJobs", label: "Hide promoted job listings", default: false },
      ],
    },
    {
      title: "Feed",
      items: [
        { key: "hideFeed", label: "Hide home feed", default: true },
        { key: "hidePromoted", label: "Hide promoted / sponsored posts", hint: "Also promoted sections, like \"Explore companies\" on Jobs", default: true },
        { key: "hideSuggested", label: "Hide \"Suggested\" posts", default: true },
        { key: "hideShareBox", label: "Hide \"Start a post\" box", default: false },
        { key: "hideSocialCounts", label: "Hide reaction & comment counts", default: false },
      ],
    },
    {
      title: "Sidebars",
      items: [
        { key: "hideRightRail", label: "Hide feed right sidebar", hint: "News, games, follow suggestions", default: true },
        { key: "hideLeftSidebar", label: "Hide feed left sidebar", default: false },
        { key: "hideProfileSidebar", label: "Hide profile sidebar", hint: "\"People also viewed\", \"You might like\"", default: true },
      ],
    },
    {
      title: "Top bar & UI",
      items: [
        { key: "hideNavHome", label: "Hide Home tab", default: false },
        { key: "hideNavNotifications", label: "Hide Notifications tab", default: false },
        { key: "hideNotificationBadges", label: "Hide notification badges & tab-title counts", default: true },
        { key: "hideMessagingOverlay", label: "Hide messaging pop-up dock", default: false },
        { key: "hidePremiumUpsells", label: "Hide Premium upsells", default: true },
      ],
    },
  ];

  const DEFAULT_ALLOWLIST = [
    "/jobs",
    "/search/results/jobs",
    "/search/results/people",
    "/search/results/companies",
    "/messaging",
    "/in/",
    "/company/",
    "/school/",
    "/mynetwork/invitation-manager",
    "/my-items",
    "/me/",
    "/learning",
  ].join("\n");

  // Never blocked, so you can't lock yourself out of login or settings.
  const ALWAYS_ALLOWED = [
    "/login", "/checkpoint", "/uas", "/authwall", "/signup", "/m/logout",
    "/psettings", "/mypreferences", "/help", "/legal",
  ];

  const DEFAULTS = {
    enabled: true,
    dailyLimitMinutes: 0, // 0 = no limit
    focusAllowlist: DEFAULT_ALLOWLIST,
  };
  for (const g of GROUPS) for (const item of g.items) DEFAULTS[item.key] = item.default;

  const BOOLEAN_KEYS = GROUPS.flatMap((g) => g.items.map((i) => i.key));

  function todayKey(d = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function parseAllowlist(text) {
    return String(text || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const api = globalThis.browser ?? globalThis.chrome;

  // Settings live in storage.local: it's faster than storage.sync in Firefox, so a switch in
  // the popup shows on the page right away.
  async function loadSettings() {
    let { settings } = await api.storage.local.get("settings");
    if (!settings) {
      // Versions up to 0.1.5 kept settings in storage.sync: copy them over once.
      try {
        ({ settings } = await api.storage.sync.get("settings"));
      } catch {
        // storage.sync unavailable: start from the defaults
      }
      if (settings) await api.storage.local.set({ settings });
    }
    return { ...DEFAULTS, ...(settings || {}) };
  }

  function saveSettings(settings) {
    return api.storage.local.set({ settings });
  }

  async function loadUsage() {
    const { usage } = await api.storage.local.get("usage");
    return usage || {};
  }

  globalThis.UL = {
    api, GROUPS, DEFAULTS, BOOLEAN_KEYS, ALWAYS_ALLOWED, DEFAULT_ALLOWLIST,
    todayKey, parseAllowlist, loadSettings, saveSettings, loadUsage,
  };
})();
