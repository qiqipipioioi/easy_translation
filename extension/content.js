(() => {
  const site = siteForURL(location.href);
  if (!site || globalThis.qingyiContentStarted) return;
  globalThis.qingyiContentStarted = true;

  const REDDIT_PROSE = [
    'shreddit-post [slot="text-body"]',
    'shreddit-post shreddit-post-text-body',
    'shreddit-comment [slot="comment"]',
    'shreddit-comment [id$="-comment-rtjson-content"]',
    ".thing .entry .usertext-body .md",
  ].map((body) => `${body} :is(p, h2, h3, h4, li:not(:has(p, li)))`);
  const REDDIT_TITLE_TEXT = ":is(a, h1, h2, h3)";
  const REDDIT_TITLE_SLOT = 'shreddit-post > [slot="title"]';
  const CONTENT_LANGUAGE = '[slot="title"], [slot="text-body"], [slot="comment"], [data-testid="twitterArticleRichTextView"]';

  const selectors = {
    x: '[data-testid="tweetText"], [data-testid="twitter-article-title"], [data-testid="twitterArticleRichTextView"] [data-block="true"]',
    reddit: [
      `${REDDIT_TITLE_SLOT} ${REDDIT_TITLE_TEXT}`,
      `${REDDIT_TITLE_SLOT}:not(:has(${REDDIT_TITLE_TEXT}))`,
      `shreddit-post ${REDDIT_TITLE_TEXT}[id^="post-title-"]`,
      '.thing.link a.title',
      ...REDDIT_PROSE,
    ].join(", "),
  };
  const selector = selectors[site.adapter] ?? "h1, h2, h3, h4, p, li:not(:has(p, li))";
  const SOURCE = "data-dieyi-source";
  const OUTPUT = "data-dieyi-translation";
  const IGNORE = `[${OUTPUT}], [contenteditable]:not([contenteditable="false"]), script, style, pre, button`;
  const ignoreSource = site.adapter ? IGNORE
    : `${IGNORE}, nav, aside, footer, form, dialog, [role="navigation"], [role="menu"], [aria-hidden="true"]`;
  const DWELL = 250;
  const PAGE_CACHE_LIMIT = 1024;

  let states = new WeakMap();
  const pageCache = new Map();
  const visible = new Set();
  const added = new Set();
  const removed = new Set();
  let frame = 0;
  let timer = 0;
  let retryAt = 0;
  let dueAt = Infinity;
  let working = false;
  let running = false;
  let config;
  let stored = {};

  const intersections = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting, intersectionRect } of entries) {
      const state = states.get(target);
      if (!state) continue;
      if (isIntersecting && intersectionRect.width > 0 && intersectionRect.height > 0) {
        if (!visible.has(target)) {
          state.since = performance.now();
          state.hidden = false;
          visible.add(target);
        }
      } else {
        visible.delete(target);
        translationReveal.finish(state.output);
      }
    }
    schedule();
  }, { threshold: [0, 0.01] });

  function register(element) {
    if (states.has(element) || element.closest(ignoreSource) || element.parentElement?.closest(selector)) return;
    element.setAttribute(SOURCE, "");
    states.set(element, { dirty: true, source: "", done: false, remaining: "", translated: [] });
    intersections.observe(element);
  }

  function forget(element) {
    const state = states.get(element);
    if (!state) return;
    translationReveal.finish(state.output);
    state.output?.remove();
    element.removeAttribute(SOURCE);
    intersections.unobserve(element);
    visible.delete(element);
    states.delete(element);
  }

  function visit(root, match, callback) {
    if (root.matches(match)) callback(root);
    root.querySelectorAll(match).forEach(callback);
  }

  function collect(records) {
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (!target || target.closest(`[${OUTPUT}]`)) continue;
      const host = target.closest(`[${SOURCE}]`);
      const originalsChanged = record.type !== "childList" ||
        [...record.addedNodes, ...record.removedNodes].some((node) => !node.hasAttribute?.(OUTPUT));
      if (host) {
        const state = states.get(host);
        if (state && originalsChanged) {
          state.dirty = true;
          state.hidden = false;
          state.since = performance.now();
        }
        continue;
      }
      for (const node of record.addedNodes) {
        if (node.nodeType === 1 && !node.hasAttribute(OUTPUT)) added.add(node);
      }
      for (const node of record.removedNodes) {
        if (node.nodeType === 1 && !node.hasAttribute(OUTPUT)) removed.add(node);
      }
    }
    if ((added.size || removed.size) && !frame) frame = requestAnimationFrame(updateCandidates);
    schedule();
  }

  const mutations = new MutationObserver(collect);

  function updateCandidates() {
    frame = 0;
    for (const root of removed) {
      if (!root.isConnected) visit(root, `[${SOURCE}]`, forget);
    }
    for (const root of added) {
      if (!root.isConnected) continue;
      let parent = root.parentElement;
      while (parent && !added.has(parent)) parent = parent.parentElement;
      if (!parent) visit(root, selector, register);
    }
    removed.clear();
    added.clear();
    schedule();
  }

  function original(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        return node.nodeType === 1 && node.matches(`${ignoreSource}, [hidden]`)
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    });
    const parts = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === 3) parts.push(node.data);
      if (node.nodeName === "BR") parts.push("\n");
      if (node.nodeName === "IMG") parts.push(node.alt);
    }
    return parts.join("").replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").trim();
  }

  function needsTranslation(element, text) {
    const words = text.replace(/https?:\/\/\S+|www\.\S+|(?:^|\s)[@#]\S+/gi, "");
    if ((words.match(/\p{L}/gu)?.length ?? 0) < 2) return false;
    if (!/\p{Script=Han}/u.test(words)) return true;
    // An auto-detected language tag cannot disambiguate text made only of Han characters.
    if (/^[\p{Script=Han}\P{L}]+$/u.test(words)) return false;

    const languageNode = element.closest("[lang]");
    const scoped = languageNode === element || languageNode?.matches(CONTENT_LANGUAGE);
    const lang = scoped ? languageNode.lang : "";
    if (/^(?:zh|yue|cmn)(?:-|$)/i.test(lang)) return false;

    // Quoted material need not be in the same language as the text around it.
    const unquoted = words.replace(/“[^”]*”|"[^"]*"|「[^」]*」|『[^』]*』|《[^》]*》/gu, " ");
    const prose = /\p{Script=Han}{2}/u.test(unquoted) ? unquoted : words;
    const han = prose.match(/\p{Script=Han}/gu)?.length ?? 0;
    const kanaOrHangul = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
    const phonetic = prose.match(kanaOrHangul)?.length ?? 0;
    if (phonetic && (phonetic * 4 >= han || /^(?:ja|ko)(?:-|$)/i.test(lang))) return true;

    const otherWords = prose
      .replace(/\p{Script=Han}/gu, " ")
      .replace(kanaOrHangul, " ")
      .match(/\p{L}[\p{L}\p{M}\p{N}]*(?:[._'’-][\p{L}\p{M}\p{N}]+)*/gu) || [];
    const lowercaseWords = otherWords.filter((word) => !/[\p{Lu}\p{N}]/u.test(word)).length;
    if (/^[^\p{L}]*\p{Script=Han}{2}/u.test(prose) && lowercaseWords <= 1) return false;
    return han < Math.max(2, otherWords.length, lowercaseWords * 2);
  }

  function sync(element, state) {
    if (!state.dirty) return;
    state.dirty = false;
    const source = original(element);
    if (state.source === source) return;
    state.source = source;
    translationReveal.finish(state.output);
    state.output?.remove();
    state.output = undefined;
    state.translated = [];
    state.remaining = needsTranslation(element, source) ? source : "";
    state.done = !state.remaining;
  }

  function nextChunk(text) {
    if (text.length <= MAX_CHARS) return text;
    const safeEnd = text.codePointAt(MAX_CHARS - 1) > 0xffff ? MAX_CHARS - 1 : MAX_CHARS;
    const head = text.slice(0, safeEnd);
    const paragraph = head.lastIndexOf("\n");
    if (paragraph > safeEnd / 2) return head.slice(0, paragraph);
    const space = head.lastIndexOf(" ");
    return space > safeEnd / 2 ? head.slice(0, space) : head;
  }

  function remember(source, translation) {
    pageCache.delete(source);
    pageCache.set(source, translation);
    if (pageCache.size > PAGE_CACHE_LIMIT) pageCache.delete(pageCache.keys().next().value);
  }

  function applyChunk(state, chunk, translation) {
    if (translation) state.translated.push(translation);
    state.remaining = state.remaining.slice(chunk.length).trimStart();
    state.done = !state.remaining;
  }

  function restoreCachedChunks(state) {
    while (!state.done) {
      const chunk = nextChunk(state.remaining);
      const key = chunk.trim();
      const cached = pageCache.get(key);
      if (cached === undefined) break;
      remember(key, cached);
      applyChunk(state, chunk, cached);
    }
  }

  function render(element, state, animate = false) {
    if (!state.output) {
      const output = document.createElement("span");
      output.setAttribute(OUTPUT, "");
      output.lang = "zh-Hans";
      output.dir = "ltr";
      const sourceStyle = getComputedStyle(element);
      for (const property of ["fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing"]) {
        output.style[property] = sourceStyle[property];
      }
      state.output = output;
    }
    const output = state.output;
    translationReveal.write(output, state.translated.join("\n"), animate);
    if (output.isConnected) return;
    const parent = element.parentElement;
    // Compact Reddit titles are already inside the wrapper assigned to the title slot.
    const inTitleWrapper = parent?.closest(REDDIT_TITLE_SLOT) && !element.assignedSlot;
    if ((element.hasAttribute("slot") && !inTitleWrapper) ||
        parent?.localName === "slot" || (!site.adapter && element.localName === "li")) {
      element.append(output);
    } else {
      const anchor = element.matches(".thing.link a.title") ? element.closest("p.title") || element : element;
      anchor.after(output);
    }
    state.mountedAt = performance.now();
  }

  function needsOutput(state) {
    return state.translated.length > 0 && !state.output?.isConnected;
  }

  function dueFor(element, state) {
    if (!state || state.hidden || !element.isConnected) return Infinity;
    const dwellEnd = state.since + DWELL;
    if (state.dirty) return dwellEnd;
    if (needsOutput(state)) return Math.max(dwellEnd, (state.mountedAt ?? 0) + DWELL);
    return state.done || working ? Infinity : Math.max(dwellEnd, retryAt);
  }

  function schedule() {
    if (!running || document.hidden) return;
    let due = Infinity;
    for (const element of visible) {
      due = Math.min(due, dueFor(element, states.get(element)));
    }
    if (due === dueAt) return;
    clearTimeout(timer);
    dueAt = due;
    if (due < Infinity) timer = setTimeout(flush, Math.max(0, due - performance.now()));
  }

  async function flush() {
    dueAt = Infinity;
    if (!running || document.hidden) return;
    const now = performance.now();
    for (const element of visible) {
      const state = states.get(element);
      if (dueFor(element, state) > now) continue;
      if (element.checkVisibility && !element.checkVisibility({ visibilityProperty: true })) {
        state.hidden = true;
        continue;
      }
      sync(element, state);
      const previousLength = state.translated.length;
      restoreCachedChunks(state);
      if (state.translated.length !== previousLength || needsOutput(state)) render(element, state);
      if (state.done || working || retryAt > now) continue;
      const source = state.source;
      const chunk = nextChunk(state.remaining);
      const key = chunk.trim();
      const requestConfig = config;
      working = true;
      schedule();
      try {
        const result = await browser.runtime.sendMessage({ type: "translate", source: key });
        if (config !== requestConfig) break;
        if (typeof result?.translation === "string" || result?.translation === null) {
          // The result remains useful if the site has already recycled this post.
          remember(key, result.translation);
        }
        if (!element.isConnected || states.get(element) !== state) break;
        sync(element, state);
        if (state.source !== source) break;
        if (result?.retry > 0) {
          retryAt = performance.now() + result.retry;
          break;
        }
        if (result?.error || !result) {
          retryAt = performance.now() + 5000;
          break;
        }
        applyChunk(state, chunk, result.translation);
        if (result.retry === false) state.done = true;
        if (result.translation) render(element, state, visible.has(element) && !document.hidden);
        if (visible.delete(element)) visible.add(element);
      } catch {
        if (config === requestConfig) retryAt = performance.now() + 5000;
      } finally {
        working = false;
      }
      break;
    }
    schedule();
  }

  function applySettings() {
    const next = readConfig(stored.config);
    const shouldRun = next.enabled && localModel(next.model) && siteIsEnabled(site, stored[site.key]);
    if (config && running === shouldRun && config.enabled === next.enabled &&
        config.model === next.model && config.endpoint === next.endpoint) {
      retryAt = 0;
      schedule();
      return;
    }
    if (config?.model !== next.model || config?.endpoint !== next.endpoint) pageCache.clear();
    config = next;
    if (running) {
      running = false;
      mutations.disconnect();
      intersections.disconnect();
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      translationReveal.finishAll();
      visible.clear();
      added.clear();
      removed.clear();
      states = new WeakMap();
      frame = 0;
      dueAt = Infinity;
      document.querySelectorAll(`[${SOURCE}]`).forEach((element) => element.removeAttribute(SOURCE));
      document.querySelectorAll(`[${OUTPUT}]`).forEach((element) => element.remove());
    }
    if (!shouldRun) return;
    running = true;
    retryAt = 0;
    document.querySelectorAll(selector).forEach(register);
    mutations.observe(document.body, { subtree: true, childList: true, characterData: true });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      translationReveal.finishAll();
    } else {
      const since = performance.now();
      for (const element of visible) states.get(element).since = since;
    }
    clearTimeout(timer);
    dueAt = Infinity;
    schedule();
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || (!changes.config && !changes[site.key])) return;
    if (changes.config) stored.config = changes.config.newValue;
    if (changes[site.key]) stored[site.key] = changes[site.key].newValue;
    if (config) applySettings();
  });
  browser.storage.local.get(["config", site.key]).then((initial) => {
    stored = { ...initial, ...stored };
    applySettings();
  }).catch(() => {});

  browser.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message?.type === "content-ready") reply(true);
  });
})();
