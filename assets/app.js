(() => {
  "use strict";

  const data = window.PROFILE_DATA;
  if (!data) throw new Error("PROFILE_DATA is missing. Check assets/profile-data.js.");

  const root = document.documentElement;
  const select = (selector) => document.querySelector(selector);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const darkMode = matchMedia("(prefers-color-scheme: dark)");
  const narrowLayout = matchMedia("(max-width: 960px)");
  const styleKeys = { lab: "styleLab", editorial: "styleEditorial", bento: "styleBento" };
  const railIds = new Set(["skills", "links"]);
  const sections = [
    ...data.sections.filter((section) => !railIds.has(section.id)),
    ...data.sections.filter((section) => railIds.has(section.id)),
  ];
  const preferences = {
    lang: { values: ["en", "zh"], fallback: () => data.defaultLanguage },
    style: { values: Object.keys(styleKeys), fallback: () => data.defaultStyle },
    theme: { values: ["light", "dark"], fallback: () => darkMode.matches ? "dark" : "light" },
  };
  const state = { ...readPreferences(), activeSectionId: "", searchIndex: [], activeResultIndex: -1 };
  const searchDialog = select('[data-dialog="search"]');
  const settingsDialog = select('[data-dialog="settings"]');
  const searchInput = select("[data-search-input]");
  const searchResults = select("[data-search-results]");
  const topbar = select(".topbar");
  const workspace = select(".workspace-grid");
  const sidebar = select("[data-sidebar-sections]");
  const progress = select("[data-scroll-progress]");
  const toast = select("[data-toast]");
  const toastRegion = toast.parentElement;
  const appleShortcut = /Mac|iPhone|iPad|iPod/i.test(navigator.userAgentData?.platform || navigator.platform);
  let toastTimer;
  let readFrame = 0;
  let explicitSection = null;
  let visibleResults = [];

  function readStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function readPreferences(useInitialDataset = true) {
    const params = new URLSearchParams(location.search);
    return Object.fromEntries(Object.entries(preferences).map(([key, { values, fallback }]) => [
      key,
      [params.get(key), useInitialDataset && root.dataset[key], readStorage(key)].find((value) =>
        values.includes(value),
      ) ?? fallback(),
    ]));
  }

  function remember(key, value) {
    state[key] = value;
    try {
      localStorage.setItem(key, value);
    } catch {
      // The URL still preserves the preference when storage is blocked.
    }
    const url = new URL(location.href);
    url.searchParams.set(key, value);
    history.replaceState(history.state, "", url);
  }

  function localized(value, lang = state.lang) {
    if (typeof value === "string") return value;
    return value?.[lang] ?? value?.en ?? "";
  }

  function uiText(key, lang = state.lang) {
    return data.ui[lang][key];
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const svgPaths = {
    github: "M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.87c-2.78.61-3.37-1.18-3.37-1.18-.45-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.26-4.56-1.11-4.56-4.95 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03A9.6 9.6 0 0 1 12 6.81c.85 0 1.71.12 2.51.34 1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.85-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85v2.76c0 .27.18.58.69.48A10 10 0 0 0 12 2Z",
    paper: "M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6m-6 4h6",
    spark: "M12 2v4m0 12v4M2 12h4m12 0h4M8 12l4-4 4 4-4 4Z",
    sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z",
    moon: "M20.9 13.35A9 9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35Z",
    copy: "M8 8h12v12H8z M16 8V4H4v12h4",
    check: "m5 12 4 4L19 6",
    external: "M13 4h7v7m0-7-9 9M9 6H5v13h13v-4",
  };

  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const path = document.createElementNS(ns, "path");
    svg.setAttribute("class", "icon-svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("fill", name === "github" ? "currentColor" : "none");
    if (name !== "github") {
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1.75");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
    }
    path.setAttribute("d", svgPaths[name]);
    svg.append(path);
    return svg;
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    toast.hidden = false;
    toast.textContent = message;
    toastTimer = setTimeout(() => {
      toast.hidden = true;
      toast.textContent = "";
    }, 2600);
  }

  function linkNode(link, className, externalIcon = false) {
    const anchor = element("a", className);
    anchor.href = link.href;
    if (/^https?:\/\//i.test(anchor.href) && anchor.origin !== location.origin) {
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
    }
    if (Object.hasOwn(svgPaths, link.icon)) anchor.append(icon(link.icon));
    anchor.append(document.createTextNode(localized(link.label)));
    if (externalIcon && anchor.target === "_blank") anchor.append(icon("external"));
    return anchor;
  }

  function renderProfile() {
    root.lang = state.lang === "zh" ? "zh-CN" : "en";
    document.title = uiText("documentTitle");
    select('meta[name="description"]').content = data.profile.metaDescription;
    for (const [selector, text] of [
      ["[data-profile-name]", data.profile.name],
      ["[data-profile-cn]", data.profile.chineseName],
      ["[data-profile-initials]", data.profile.initials],
      ["[data-kbd-shortcut]", appleShortcut ? "⌘K" : "Ctrl K"],
    ]) {
      document.querySelectorAll(selector).forEach((node) => { node.textContent = text; });
    }
    document.querySelectorAll("[data-ui]").forEach((node) => {
      node.textContent = uiText(node.dataset.ui);
    });
    for (const [dialog, title] of [[searchDialog, "searchTitle"], [settingsDialog, "settingsTitle"]]) {
      const label = state.lang === "zh" ? `关闭${uiText(title)}` : `Close ${uiText(title)}`;
      dialog.querySelector('[value="close"]').setAttribute("aria-label", label);
    }
    for (const [action, key] of [
      ["search", "searchShort"], ["settings", "settingsTitle"],
    ]) {
      select(`.topbar [data-action="${action}"]`).setAttribute("aria-label", uiText(key));
    }
    select("[data-style-switcher]").setAttribute("aria-label", uiText("styleSetting"));
    select(".toc-card").setAttribute("aria-label", uiText("tocTitle"));
    const chinese = state.lang === "zh";
    select('.topbar [data-action="language"]').setAttribute("aria-label", chinese ? "切换为英文" : "Switch to Chinese");
    select('.topbar [data-action="theme"]').setAttribute("aria-label", chinese ? "深色主题" : "Dark theme");
    select("[data-lang-label]").textContent = state.lang === "en" ? "中" : "EN";
    searchInput.placeholder = uiText("searchPlaceholder");
    searchInput.setAttribute("aria-label", uiText("searchShort"));
    searchResults.setAttribute("aria-label", uiText("searchTitle"));

    select("[data-focus-pills]").replaceChildren(...data.focusTopics.map((topic) =>
      element("span", "focus-pill", localized(topic)),
    ));
    select("[data-hero-links]").replaceChildren(...data.heroLinks.map((link) =>
      linkNode(link, link.variant === "primary" ? "primary-link" : "secondary-link"),
    ));
    select("[data-snapshot]").replaceChildren(...data.snapshot.map((item) => {
      const wrapper = element("div");
      wrapper.append(element("dt", "", localized(item.label)), element("dd", "", localized(item.value)));
      return wrapper;
    }));
  }

  function renderLinks(links, className) {
    const list = element("div", className);
    list.append(...links.map((link) => linkNode(link, "", true)));
    return list;
  }

  function renderAuthors(authors) {
    const line = element("p", "paper-authors");
    const names = new Set([data.profile.name, data.profile.chineseName]);
    for (const part of localized(authors).split(/([,，、;；]|\s+and\s+)/i)) {
      const name = part.trim();
      if (names.has(name)) {
        const start = part.indexOf(name);
        line.append(part.slice(0, start), element("strong", "author-self", name), part.slice(start + name.length));
      } else {
        line.append(part);
      }
    }
    return line;
  }

  async function copyBibtex(value) {
    let copied = false;
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
    } catch {
      const previousFocus = document.activeElement;
      const field = element("textarea", "clipboard-proxy");
      field.value = value;
      field.readOnly = true;
      (select("dialog[open]") || document.body).append(field);
      field.select();
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      } finally {
        field.remove();
        previousFocus?.focus({ preventScroll: true });
      }
    }
    showToast(uiText(copied ? "copiedBibtex" : "copyFailed"));
    return copied;
  }

  function bibtexButton(value) {
    const button = element("button", "bibtex-btn");
    button.type = "button";
    const reset = () => {
      button.classList.remove("is-copied");
      button.replaceChildren(icon("copy"), uiText("copyBibtex"));
    };
    let feedbackTimer;
    reset();
    button.addEventListener("click", async () => {
      if (!await copyBibtex(value)) return;
      clearTimeout(feedbackTimer);
      button.classList.add("is-copied");
      button.replaceChildren(icon("check"), uiText("copyBibtex"));
      feedbackTimer = setTimeout(reset, 1800);
    });
    return button;
  }

  function renderItem(item, id) {
    const block = element("div", "timeline-item");
    block.id = id;
    if (item.meta || item.badge) {
      const row = element("div", "item-meta-row");
      if (item.meta) row.append(element("p", "resume-meta", localized(item.meta)));
      if (item.badge) row.append(element("span", "publication-badge", localized(item.badge)));
      block.append(row);
    }
    if (item.title) block.append(element("h3", "", localized(item.title)));
    if (item.authors) block.append(renderAuthors(item.authors));
    if (item.text) block.append(element("p", "", localized(item.text)));
    if (item.tags?.length) {
      const tags = element("ul", "tag-list");
      tags.append(...item.tags.map((tag) => element("li", "", localized(tag))));
      block.append(tags);
    }
    if (item.links?.length || item.bibtex) {
      const actions = renderLinks(item.links || [], "paper-links");
      if (item.bibtex) actions.append(bibtexButton(item.bibtex));
      block.append(actions);
    }
    return block;
  }

  function itemId(section, index) {
    return `${section.id}-item-${index + 1}`;
  }

  function renderSections() {
    const main = select("[data-main-sections]");
    const toc = select("[data-toc-list]");
    main.replaceChildren();
    sidebar.replaceChildren();
    toc.replaceChildren();
    for (const section of sections) {
      const inRail = railIds.has(section.id);
      const article = element("article", "resume-section");
      article.id = section.id;
      if (section.wide) article.classList.add("wide");
      if (inRail) article.classList.add("compact");
      const heading = element("h2", "", localized(section.title));
      heading.id = `${section.id}-title`;
      article.setAttribute("aria-labelledby", heading.id);
      article.append(heading);
      section.items?.forEach((item, index) => article.append(renderItem(item, itemId(section, index))));
      if (section.links?.length) article.append(renderLinks(section.links, "mini-links"));
      (inRail ? sidebar : main).append(article);

      const entry = element("li");
      const anchor = linkNode({ href: `#${section.id}`, label: section.title });
      anchor.dataset.tocSection = section.id;
      entry.append(anchor);
      toc.append(entry);
    }
    setActiveSection(state.activeSectionId || sections[0]?.id);
  }

  function updateRailPlacement() {
    const parent = narrowLayout.matches ? workspace : select(".rail-sticky");
    if (sidebar.parentElement !== parent) parent.append(sidebar);
    queueReadingUpdate();
  }

  function setActiveSection(id) {
    state.activeSectionId = id;
    document.querySelectorAll("[data-toc-section]").forEach((anchor) => {
      const active = anchor.dataset.tocSection === id;
      anchor.classList.toggle("is-active", active);
      if (active) anchor.setAttribute("aria-current", "true");
      else anchor.removeAttribute("aria-current");
      if (active && narrowLayout.matches) {
        const list = anchor.closest(".toc-list");
        const item = anchor.getBoundingClientRect();
        const bounds = list.getBoundingClientRect();
        if (item.left < bounds.left) list.scrollLeft += item.left - bounds.left - 8;
        if (item.right > bounds.right) list.scrollLeft += item.right - bounds.right + 8;
      }
    });
  }

  function updateReadingPosition() {
    readFrame = 0;
    const maxScroll = root.scrollHeight - root.clientHeight;
    progress.style.transform = `scaleX(${maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0})`;
    const threshold = topbar.offsetHeight + 42;
    const explicit = explicitSection && document.getElementById(explicitSection.id);
    if (explicit) {
      const rect = explicit.getBoundingClientRect();
      if (Math.abs(scrollY - explicitSection.y) < 24 && rect.bottom > threshold && rect.top < innerHeight - 24) return;
      explicitSection = null;
    }
    // The sticky rail does not determine the current section while reading the main column.
    const reading = sections.filter((section) => narrowLayout.matches || !railIds.has(section.id));
    let active = reading[0]?.id;
    for (const section of reading) {
      if (document.getElementById(section.id).getBoundingClientRect().top <= threshold) active = section.id;
    }
    if (maxScroll > 0 && scrollY >= maxScroll - 2) active = reading.at(-1)?.id;
    if (active && active !== state.activeSectionId) setActiveSection(active);
  }

  function queueReadingUpdate() {
    if (!readFrame) readFrame = requestAnimationFrame(updateReadingPosition);
  }

  function jumpTo(id, updateHash = true) {
    const target = document.getElementById(id);
    if (!target) return;
    if (updateHash && location.hash !== `#${id}`) history.pushState(null, "", `#${id}`);
    const article = target.closest(".resume-section");
    const heading = target.matches(".resume-section, .timeline-item") && target.querySelector("h2, h3");
    const focusTarget = heading || target;
    focusTarget.tabIndex = -1;
    focusTarget.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start", behavior: "instant" });
    explicitSection = article ? { id: article.id, y: scrollY } : null;
    if (article) setActiveSection(article.id);
    queueReadingUpdate();
  }

  function normalize(text) {
    return text.normalize("NFKD").toLowerCase().replace(/\p{Mark}/gu, "").replace(/[^\p{Letter}\p{Number}]+/gu, " ").trim();
  }

  function bilingual(value) {
    return `${localized(value, "en")} ${localized(value, "zh")}`;
  }

  function itemKeywords(item) {
    return [item.meta, item.badge, item.title, item.authors, item.text, ...(item.tags || []),
      ...(item.links || []).flatMap((link) => [link.label, link.href])].map(bilingual).join(" ");
  }

  function buildSearchIndex() {
    const entries = [];
    const add = (group, label, detail, keywords, run) => entries.push({
      group, title: localized(label), detail, keys: normalize(bilingual(label)), terms: normalize(keywords), run,
    });
    for (const section of sections) {
      const keywords = [section.keywords, ...(section.items || []).map(itemKeywords),
        ...(section.links || []).flatMap((link) => [bilingual(link.label), link.href])].join(" ");
      add("searchGroupSections", section.title, "", keywords, () => jumpTo(section.id));
      if (section.id === "publications" || section.id === "projects") {
        section.items?.forEach((item, index) => {
          if (item.title) add("searchGroupItems", item.title, localized(item.meta), itemKeywords(item), () => jumpTo(itemId(section, index)));
        });
      }
    }
    const command = (label, detail, keywords, run) => add("searchGroupCommands", label, detail, keywords, run);
    const uiLabel = (key) => ({ en: uiText(key, "en"), zh: uiText(key, "zh") });
    for (const [style, key] of Object.entries(styleKeys)) {
      command(uiLabel(key), uiText("styleSetting"), `switch style visual appearance 切换风格 外观 ${style}`, () => setStyle(style));
    }
    command({ en: "Toggle light / dark theme", zh: "切换浅色 / 深色主题" }, uiText("themeSetting"),
      "dark mode light mode theme color 夜间模式 明暗模式", toggleTheme);
    command({ en: "Switch language", zh: "切换中英文" }, uiText("languageSetting"),
      "language toggle English Chinese 中文 英文 双语", toggleLanguage);
    const publication = sections.find((section) => section.id === "publications")?.items?.find((item) => item.bibtex);
    if (publication) {
      const label = (lang) => `${uiText("copyBibtex", lang)} · ${localized(publication.title, lang).split(":")[0]}`;
      command({ en: label("en"), zh: label("zh") }, "", "copy citation bibliographic reference 引用 参考文献", () => copyBibtex(publication.bibtex));
    }
    command({ en: `${uiText("canvasResample", "en")} CVRP`, zh: `${uiText("canvasResample", "zh")} CVRP` },
      uiText("canvasKicker"), "reset canvas routing sandbox shuffle 沙盒 画布 重置", () => routing.resample());
    command(uiLabel("printAction"), uiText("printReady"), "print export pdf resume a4 打印 导出 简历", printResume);
    return entries;
  }

  function searchRank(entry, query) {
    if (!query) return 1;
    const matches = (text) => query.split(" ").every((word) => text.includes(word)) ||
      text.replaceAll(" ", "").includes(query.replaceAll(" ", ""));
    if (entry.keys.startsWith(query)) return 4;
    if (entry.keys.includes(query)) return 3;
    if (matches(entry.keys)) return 2;
    return matches(`${entry.keys} ${entry.terms}`) ? 1 : 0;
  }

  function selectSearchResult(index, scroll = false) {
    const options = searchResults.querySelectorAll(".result-option");
    if (!options.length) {
      state.activeResultIndex = -1;
      searchInput.removeAttribute("aria-activedescendant");
      return;
    }
    state.activeResultIndex = (index + options.length) % options.length;
    options.forEach((option, position) => {
      const active = position === state.activeResultIndex;
      option.classList.toggle("is-active", active);
      option.setAttribute("aria-selected", String(active));
    });
    const active = options[state.activeResultIndex];
    searchInput.setAttribute("aria-activedescendant", active.id);
    if (scroll) active.scrollIntoView({ block: "nearest" });
  }

  function renderSearchResults() {
    const query = normalize(searchInput.value);
    const ranked = state.searchIndex.map((entry) => ({ entry, score: searchRank(entry, query) }));
    visibleResults = [];
    searchResults.replaceChildren();
    let bestIndex = 0;
    let bestScore = 0;
    for (const group of ["searchGroupSections", "searchGroupItems", "searchGroupCommands"]) {
      const matches = ranked.filter(({ entry, score }) => entry.group === group && score > 0)
        .sort((a, b) => b.score - a.score);
      if (!matches.length) continue;
      const wrapper = element("div", "result-group");
      wrapper.setAttribute("role", "group");
      wrapper.setAttribute("aria-label", uiText(group));
      const label = element("p", "result-group-title", uiText(group));
      label.setAttribute("aria-hidden", "true");
      wrapper.append(label);
      for (const { entry, score } of matches) {
        const index = visibleResults.length;
        visibleResults.push(entry);
        if (score > bestScore) {
          bestScore = score;
          bestIndex = index;
        }
        const option = element("div", "result-option");
        option.id = `search-option-${index}`;
        option.dataset.resultIndex = index;
        option.setAttribute("role", "option");
        option.append(element("strong", "", entry.title));
        if (entry.detail) option.append(element("span", "", entry.detail));
        wrapper.append(option);
      }
      searchResults.append(wrapper);
    }
    if (!visibleResults.length) searchResults.append(element("p", "empty-result", uiText("noResults")));
    searchResults.scrollTop = 0;
    selectSearchResult(bestIndex, searchDialog.open && Boolean(query));
  }

  function runResult(index) {
    const result = visibleResults[index];
    if (!result) return;
    searchDialog.close();
    result.run();
  }

  function openDialog(dialog) {
    if (dialog.open) return;
    for (const other of [searchDialog, settingsDialog]) {
      if (other.open) other.close();
    }
    dialog.showModal();
    if (dialog === searchDialog) {
      searchInput.value = "";
      searchInput.setAttribute("aria-expanded", "true");
      renderSearchResults();
      searchInput.focus();
    } else {
      dialog.append(toastRegion);
    }
  }

  function printResume() {
    document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  }

  function applyAppearance() {
    root.dataset.style = state.style;
    root.dataset.theme = state.theme;
    root.dataset.lang = state.lang;
    document.querySelectorAll("[data-set-style]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.setStyle === state.style));
    });
    select("[data-current-style-badge]").textContent = uiText(styleKeys[state.style]);
    select("[data-theme-icon]").replaceChildren(icon(state.theme === "dark" ? "sun" : "moon"));
    select(".topbar [data-action='theme']").setAttribute("aria-pressed", String(state.theme === "dark"));
    select("[data-setting-theme]").textContent = uiText(state.theme === "dark" ? "themeDark" : "themeLight");
    select("[data-setting-language]").textContent = uiText("languageName");
    routing.recolor();
  }

  function setStyle(style, { announce = true } = {}) {
    if (!Object.hasOwn(styleKeys, style) || style === state.style) return;
    remember("style", style);
    applyAppearance();
    queueReadingUpdate();
    if (announce) showToast(`${uiText("styleSwitched")} ${uiText(styleKeys[style])}`);
  }

  function toggleTheme() {
    remember("theme", state.theme === "dark" ? "light" : "dark");
    applyAppearance();
    showToast(`${uiText("themeSwitched")} ${uiText(state.theme === "dark" ? "themeDark" : "themeLight")}`);
  }

  function applyLanguage() {
    renderProfile();
    renderSections();
    applyAppearance();
    routing.updateLabels();
    state.searchIndex = buildSearchIndex();
    renderSearchResults();
    queueReadingUpdate();
  }

  function toggleLanguage() {
    remember("lang", state.lang === "en" ? "zh" : "en");
    applyLanguage();
  }

  function initRouting() {
    const canvas = select("[data-cvrp-canvas]");
    const context = canvas.getContext("2d");
    const toggle = select('[data-canvas-action="toggle"]');
    const resampleButton = select('[data-canvas-action="resample"]');
    const metrics = ["nodes", "routes", "cost"].map((name) => select(`[data-metric-${name}]`));
    const depot = { x: 0.5, y: 0.5 };
    const capacity = 12;
    const initialCount = 18;
    const maxNodes = 42;
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    let nodes = [];
    let routes = [];
    let playing = !motion.matches;
    let inView = false;
    let frame = 0;
    let width = 0;
    let height = 0;
    let clock = 0;
    let previousTime = null;
    let added = null;
    let palette;

    function updateLabels() {
      toggle.setAttribute("aria-pressed", String(playing));
      select("[data-canvas-toggle-label]").textContent = uiText(playing ? "canvasPause" : "canvasPlay");
      canvas.setAttribute("aria-label", state.lang === "zh" ? "在车辆路径画布中添加节点" : "Add a node to the vehicle routing canvas");
      canvas.setAttribute("aria-description", state.lang === "zh" ? "按回车或空格添加随机节点" : "Press Enter or Space to add a random node");
    }

    if (!context) {
      toggle.disabled = true;
      resampleButton.disabled = true;
      return { recolor() {}, resample() {}, updateLabels };
    }

    function sweepGroups() {
      const ordered = nodes.map((node) => ({ node, angle: Math.atan2(node.y - depot.y, node.x - depot.x) }))
        .sort((a, b) => a.angle - b.angle);
      let largestGap = -1;
      let start = 0;
      ordered.forEach(({ angle }, index) => {
        const next = (index + 1) % ordered.length;
        const gap = ordered[next].angle - angle + (next === 0 ? 2 * Math.PI : 0);
        if (gap > largestGap) {
          largestGap = gap;
          start = next;
        }
      });
      const groups = [[]];
      let load = 0;
      for (let offset = 0; offset < ordered.length; offset += 1) {
        const { node } = ordered[(start + offset) % ordered.length];
        if (load + node.demand > capacity) {
          groups.push([]);
          load = 0;
        }
        groups.at(-1).push(node);
        load += node.demand;
      }
      return groups;
    }

    function optimizeTour(group) {
      const remaining = [...group];
      const tour = [depot];
      while (remaining.length) {
        const current = tour.at(-1);
        let nearest = 0;
        for (let i = 1; i < remaining.length; i += 1) {
          if (distance(current, remaining[i]) < distance(current, remaining[nearest])) nearest = i;
        }
        tour.push(remaining.splice(nearest, 1)[0]);
      }
      tour.push(depot);
      // Keep the depot fixed while 2-opt reverses segments that shorten the closed tour.
      let improved;
      do {
        improved = false;
        for (let i = 1; i < tour.length - 2; i += 1) {
          for (let j = i + 1; j < tour.length - 1; j += 1) {
            const [a, b, c, d] = [tour[i - 1], tour[i], tour[j], tour[j + 1]];
            if (distance(a, c) + distance(b, d) + 1e-9 < distance(a, b) + distance(c, d)) {
              tour.splice(i, j - i + 1, ...tour.slice(i, j + 1).reverse());
              improved = true;
            }
          }
        }
      } while (improved);
      return tour;
    }

    function convexHull(points) {
      const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
      const half = (list) => {
        const chain = [];
        for (const point of list) {
          while (chain.length >= 2) {
            const [a, b] = chain.slice(-2);
            const turn = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
            if (turn > 0) break;
            chain.pop();
          }
          chain.push(point);
        }
        return chain.slice(0, -1);
      };
      return [...half(sorted), ...half(sorted.reverse())];
    }

    function solve() {
      routes = sweepGroups().map((group) => {
        const tour = optimizeTour(group);
        let cost = 0;
        const legs = tour.slice(1).map((end, index) => {
          const start = tour[index];
          const length = distance(start, end);
          const leg = { start, end, length, offset: cost };
          cost += length;
          return leg;
        });
        return { group, tour, legs, cost, hull: convexHull([depot, ...group]) };
      });
      const cost = routes.reduce((total, route) => total + route.cost, 0);
      [nodes.length, routes.length, cost.toFixed(2)].forEach((value, index) => {
        metrics[index].textContent = value;
      });
      paint();
    }

    function randomPoint() {
      return { x: 0.04 + Math.random() * 0.92, y: 0.04 + Math.random() * 0.92 };
    }

    function resample() {
      // Evenly distributed demands yield 36 units and three or four capacity-12 routes.
      nodes = Array.from({ length: initialCount }, (_, index) => ({
        ...randomPoint(), demand: 1 + index % 3,
      }));
      clock = 0;
      added = null;
      solve();
    }

    function drawingArea() {
      const inset = Math.min(width * 0.08, 28);
      return { x: inset, y: 16, w: width - 2 * inset, h: Math.max(1, height - 54) };
    }

    function project(point, bounds) {
      return { x: bounds.x + point.x * bounds.w, y: bounds.y + point.y * bounds.h };
    }

    function path(points, bounds, closed = false) {
      context.beginPath();
      points.forEach((point, index) => {
        const { x, y } = project(point, bounds);
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      if (closed) context.closePath();
    }

    function dot(point, radius, bounds, fill, stroke = "") {
      const { x, y } = project(point, bounds);
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      if (fill) {
        context.fillStyle = fill;
        context.fill();
      }
      if (stroke) {
        context.strokeStyle = stroke;
        context.stroke();
      }
    }

    function paint() {
      if (!width || !height || !palette) return;
      const bounds = drawingArea();
      context.fillStyle = palette.background;
      context.fillRect(0, 0, width, height);
      context.fillStyle = palette.grid;
      for (let x = 13; x < width; x += 17) {
        for (let y = 12; y < height; y += 17) context.fillRect(x, y, 1.25, 1.25);
      }
      context.lineJoin = "round";
      context.lineCap = "round";
      routes.forEach((route, index) => {
        if (route.hull.length < 3) return;
        const color = palette.routes[index % palette.routes.length];
        path(route.hull, bounds, true);
        context.fillStyle = color;
        context.globalAlpha = 0.1;
        context.fill();
        context.strokeStyle = color;
        context.lineWidth = 1;
        context.globalAlpha = 0.27;
        context.setLineDash([3, 4]);
        context.stroke();
        context.setLineDash([]);
        context.globalAlpha = 1;
      });
      routes.forEach((route, index) => {
        const color = palette.routes[index % palette.routes.length];
        path(route.tour, bounds);
        context.strokeStyle = color;
        context.lineWidth = 1.7;
        context.stroke();
        context.lineWidth = 1.35;
        route.group.forEach((node) => dot(node, 2.6 + node.demand * 0.45, bounds, palette.background, color));
        if (playing && route.cost > 0) {
          const position = (clock * 0.00015 + index * 0.39) % route.cost;
          const leg = route.legs.find(({ offset, length }) => position < offset + length);
          if (leg) {
            const fraction = (position - leg.offset) / leg.length;
            const pulse = {
              x: leg.start.x + fraction * (leg.end.x - leg.start.x),
              y: leg.start.y + fraction * (leg.end.y - leg.start.y),
            };
            context.globalAlpha = 0.25;
            dot(pulse, 7, bounds, color);
            context.globalAlpha = 1;
            dot(pulse, 3.5, bounds, color, palette.background);
          }
        }
      });
      context.lineWidth = 1.5;
      dot(depot, 7.5, bounds, palette.background, palette.depot);
      dot(depot, 3.5, bounds, palette.depot);
      if (playing && added && clock - added.time < 850) {
        const elapsed = (clock - added.time) / 850;
        context.globalAlpha = 1 - elapsed;
        dot(added.node, 5 + 18 * elapsed, bounds, "", palette.depot);
        context.globalAlpha = 1;
      }
    }

    function recolor() {
      const tokens = getComputedStyle(root);
      const token = (name) => tokens.getPropertyValue(name).trim();
      palette = {
        background: token("--canvas-bg"), grid: token("--canvas-grid"), depot: token("--accent-strong"),
        routes: [1, 2, 3, 4].map((index) => token(`--route-${index}`)),
      };
      paint();
    }

    function resizeCanvas() {
      const size = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = size.width;
      height = size.height;
      if (!width || !height) return;
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
      paint();
    }

    function advance(time) {
      clock += previousTime === null ? 0 : Math.min(time - previousTime, 48);
      previousTime = time;
      paint();
      frame = requestAnimationFrame(advance);
    }

    function syncAnimation() {
      if (playing && inView && !document.hidden) {
        if (!frame) frame = requestAnimationFrame(advance);
      } else {
        cancelAnimationFrame(frame);
        frame = 0;
        previousTime = null;
      }
    }

    function setPlaying(value) {
      playing = value;
      updateLabels();
      paint();
      syncAnimation();
    }

    function addNode(point) {
      if (nodes.length >= maxNodes) nodes.splice(initialCount, 1);
      const node = { ...point, demand: 1 + Math.floor(Math.random() * 3) };
      nodes.push(node);
      added = { node, time: clock };
      solve();
      showToast(uiText("nodeAdded"));
    }

    canvas.tabIndex = 0;
    canvas.setAttribute("role", "button");
    canvas.addEventListener("click", (event) => {
      if (event.detail === 0) {
        addNode(randomPoint());
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const bounds = drawingArea();
      const clamp = (value) => Math.min(1, Math.max(0, value));
      addNode({
        x: clamp((event.clientX - rect.left - bounds.x) / bounds.w),
        y: clamp((event.clientY - rect.top - bounds.y) / bounds.h),
      });
    });
    canvas.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      if (!event.repeat) addNode(randomPoint());
    });
    toggle.addEventListener("click", () => setPlaying(!playing));
    resampleButton.addEventListener("click", resample);
    motion.addEventListener("change", (event) => setPlaying(!event.matches));
    document.addEventListener("visibilitychange", syncAnimation);
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncAnimation();
    }).observe(canvas);
    new ResizeObserver(resizeCanvas).observe(canvas);
    window.addEventListener("resize", resizeCanvas);
    resample();
    return { recolor, resample, updateLabels };
  }

  const routing = initRouting();
  const actions = {
    search: () => openDialog(searchDialog), settings: () => openDialog(settingsDialog),
    language: toggleLanguage, theme: toggleTheme, print: printResume,
  };

  searchResults.id = "command-results";
  searchInput.setAttribute("role", "combobox");
  searchInput.setAttribute("aria-controls", searchResults.id);
  searchInput.setAttribute("aria-autocomplete", "list");
  searchInput.setAttribute("aria-expanded", "false");
  searchInput.addEventListener("input", renderSearchResults);
  searchDialog.addEventListener("close", () => searchInput.setAttribute("aria-expanded", String(searchDialog.open)));
  settingsDialog.addEventListener("close", () => {
    if (!settingsDialog.open) document.body.append(toastRegion);
  });
  searchInput.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      runResult(state.activeResultIndex);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      selectSearchResult(state.activeResultIndex + (event.key === "ArrowDown" ? 1 : -1), true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      searchDialog.close();
    }
  });
  searchResults.addEventListener("pointerover", (event) => {
    const option = event.target.closest("[data-result-index]");
    if (option && event.pointerType !== "touch") selectSearchResult(Number(option.dataset.resultIndex));
  });
  searchResults.addEventListener("click", (event) => {
    const option = event.target.closest("[data-result-index]");
    if (option) runResult(Number(option.dataset.resultIndex));
  });
  document.addEventListener("keydown", (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k" || event.altKey || event.isComposing) return;
    event.preventDefault();
    if (event.repeat) return;
    if (searchDialog.open) searchDialog.close();
    else openDialog(searchDialog);
  });

  for (const dialog of [settingsDialog, searchDialog]) {
    let pressedBackdrop = false;
    dialog.addEventListener("pointerdown", (event) => { pressedBackdrop = event.target === dialog; });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog && pressedBackdrop) dialog.close();
      pressedBackdrop = false;
    });
  }
  document.addEventListener("click", (event) => {
    const action = event.target.closest("[data-action]");
    const styleButton = event.target.closest("[data-set-style]");
    const anchor = event.target.closest('a[href^="#"]');
    if (action && Object.hasOwn(actions, action.dataset.action)) actions[action.dataset.action]();
    if (styleButton) setStyle(styleButton.dataset.setStyle);
    if (anchor && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      const id = anchor.hash.slice(1);
      if (document.getElementById(id)) {
        event.preventDefault();
        jumpTo(id);
      }
    }
  });
  window.addEventListener("scroll", queueReadingUpdate, { passive: true });
  window.addEventListener("resize", queueReadingUpdate, { passive: true });
  window.addEventListener("hashchange", () => jumpTo(location.hash.slice(1), false));
  window.addEventListener("popstate", () => {
    const next = readPreferences(false);
    const languageChanged = next.lang !== state.lang;
    const appearanceChanged = next.style !== state.style || next.theme !== state.theme;
    Object.assign(state, next);
    if (languageChanged) applyLanguage();
    else if (appearanceChanged) applyAppearance();
    queueReadingUpdate();
  });
  darkMode.addEventListener("change", () => {
    state.theme = readPreferences(false).theme;
    applyAppearance();
  });
  narrowLayout.addEventListener("change", updateRailPlacement);
  new ResizeObserver(() => {
    root.style.setProperty("--header-height", `${topbar.offsetHeight}px`);
    queueReadingUpdate();
  }).observe(topbar);

  applyLanguage();
  updateRailPlacement();
  if (location.hash) jumpTo(location.hash.slice(1), false);
})();
