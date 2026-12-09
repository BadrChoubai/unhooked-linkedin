(async () => {
  const { api, GROUPS, DEFAULT_ALLOWLIST, todayKey, loadSettings, saveSettings, loadUsage } = globalThis.UL;
  const $ = (id) => document.getElementById(id);

  let settings = await loadSettings();

  async function save(patch) {
    settings = { ...settings, ...patch };
    await saveSettings(settings);
    render();
  }

  // ---------- build checkboxes ----------

  const groupsEl = $("groups");
  for (const group of GROUPS) {
    const section = document.createElement("section");
    section.className = "group";
    const h2 = document.createElement("h2");
    h2.textContent = group.title;
    section.append(h2);

    for (const item of group.items) {
      const label = document.createElement("label");
      label.className = "check";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.id = item.key;
      input.addEventListener("change", () => save({ [item.key]: input.checked }));
      const text = document.createElement("span");
      text.textContent = item.label;
      if (item.hint) {
        const hint = document.createElement("small");
        hint.textContent = item.hint;
        text.append(hint);
      }
      label.append(input, text);
      section.append(label);
    }
    groupsEl.append(section);
  }

  // ---------- other controls ----------

  $("enabled").addEventListener("change", (e) => save({ enabled: e.target.checked }));

  // Reload button, shown when the current tab is LinkedIn (like uBlock Origin's), for changes
  // that only take full effect on a fresh page load.
  const [tab] = await api.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  if (tab?.url?.startsWith("https://www.linkedin.com/")) {
    $("reload").hidden = false;
    $("reload").addEventListener("click", async () => {
      await api.tabs.reload(tab.id);
      window.close();
    });
  }

  $("dailyLimitMinutes").addEventListener("change", (e) => {
    const n = Math.max(0, Math.min(1440, Math.round(Number(e.target.value) || 0)));
    save({ dailyLimitMinutes: n });
  });

  let allowlistTimer;
  $("focusAllowlist").addEventListener("input", (e) => {
    clearTimeout(allowlistTimer);
    allowlistTimer = setTimeout(() => save({ focusAllowlist: e.target.value }), 400);
  });

  $("resetAllowlist").addEventListener("click", () => {
    $("focusAllowlist").value = DEFAULT_ALLOWLIST;
    save({ focusAllowlist: DEFAULT_ALLOWLIST });
  });

  // ---------- render ----------

  function formatMinutes(seconds) {
    const m = Math.floor(seconds / 60);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
  }

  async function renderUsage() {
    const used = (await loadUsage())[todayKey()] || 0;
    const limit = Number(settings.dailyLimitMinutes) || 0;
    $("usage").textContent = limit
      ? `Today: ${formatMinutes(used)} of ${limit} min`
      : `Today: ${formatMinutes(used)} on LinkedIn`;
  }

  function render() {
    $("enabled").checked = settings.enabled;
    document.body.classList.toggle("disabled", !settings.enabled);
    for (const group of GROUPS) for (const item of group.items) $(item.key).checked = !!settings[item.key];
    if (document.activeElement !== $("dailyLimitMinutes")) $("dailyLimitMinutes").value = settings.dailyLimitMinutes;
    if (document.activeElement !== $("focusAllowlist")) $("focusAllowlist").value = settings.focusAllowlist;
    $("allowlist-group").hidden = !settings.focusMode;
    renderUsage();
  }

  render();
})();
