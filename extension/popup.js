const form = document.querySelector("#config");
const enabled = document.querySelector("#enabled");
const endpoint = document.querySelector("#endpoint");
const model = document.querySelector("#model");
const discover = document.querySelector("#discover");
const save = form.querySelector(".save");
const status = document.querySelector("#status");
const siteEnabled = document.querySelector("#site-enabled");
const siteDomain = document.querySelector("#site-domain");
let stored;
let modelsEndpoint;
let site;
let siteTab;
let siteAccessGranted = false;

function show(message, error = false) {
  status.textContent = message;
  status.toggleAttribute("data-error", error);
}

function populate(models, selected, placeholder = "请选择本地模型") {
  model.replaceChildren(new Option(placeholder, ""));
  for (const id of models) model.add(new Option(id, id));
  model.value = models.includes(selected) ? selected : "";
}

async function openSettings() {
  const { config } = await browser.storage.local.get("config");
  stored = readConfig(config);
  enabled.checked = stored.enabled;
  endpoint.value = stored.endpoint;
  modelsEndpoint = stored.endpoint;
  populate(stored.model ? [stored.model] : [], stored.model, "请先读取模型");
  const result = await browser.runtime.sendMessage({ type: "status" });
  if (result?.error) show(result.error, true);
  else if (!stored.model) show("启动本地模型服务后，读取并选择模型。");
  return stored;
}

const loaded = openSettings().catch(() => show("无法读取扩展设置。请重新打开弹窗。", true));

async function openSite() {
  [siteTab] = await browser.tabs.query({ active: true, currentWindow: true });
  site = siteForURL(siteTab?.url);
  if (!site || !Number.isInteger(siteTab?.id)) {
    siteDomain.textContent = "请在网页标签页中打开轻译";
    return;
  }
  const values = await browser.storage.local.get(site.key);
  const enabledHere = siteIsEnabled(site, values[site.key]);
  siteAccessGranted = Boolean(site.adapter) || await browser.permissions.contains({ origins: [site.pattern] });
  siteDomain.textContent = site.hostname;
  siteEnabled.checked = enabledHere && siteAccessGranted;
  siteEnabled.disabled = false;
}

openSite().catch(() => { siteDomain.textContent = "无法读取当前网站，请重新打开弹窗"; });

siteEnabled.addEventListener("change", async () => {
  const allow = siteEnabled.checked;
  siteEnabled.disabled = true;
  try {
    // Invoke the permission prompt during the switch's user gesture.
    if (allow && !siteAccessGranted) {
      siteAccessGranted = await browser.permissions.request({ origins: [site.pattern] });
      if (!siteAccessGranted) throw new Error("Safari 未授予当前网站访问权限。");
    }
    const result = await browser.runtime.sendMessage({
      type: "set-site-enabled", origin: site.origin, tabId: siteTab.id, enabled: allow,
    });
    if (!result || result.error) throw new Error(result?.error || "无法保存网站设置。");
    if (!allow) show("已关闭当前网站翻译。");
    else if (result.reload) show("已开启当前网站翻译，刷新网页后生效。");
    else if (stored && !stored.enabled) show("已允许当前网站。打开自动翻译总开关后生效。");
    else if (stored && !stored.model) show("已允许当前网站。选择本地模型后生效。");
    else show("已开启当前网站翻译。");
  } catch (error) {
    siteEnabled.checked = !allow;
    show(error.message, true);
  } finally {
    siteEnabled.disabled = false;
  }
});

endpoint.addEventListener("input", () => {
  if (endpoint.value.trim().replace(/\/$/, "") !== modelsEndpoint) {
    populate([], "", "请读取这个接口的模型");
  }
});

discover.addEventListener("click", async () => {
  await loaded;
  discover.disabled = true;
  save.disabled = true;
  show("正在读取本地模型…");
  try {
    const url = localEndpoint(endpoint.value.trim());
    const response = await browser.runtime.sendMessage({ type: "models", endpoint: url });
    if (response?.error) throw new Error(response.error);
    if (!response?.models) throw new Error("扩展后台暂时不可用。");
    if (localEndpoint(endpoint.value.trim()) !== url) {
      show("地址已更改，请重新读取模型。");
      return;
    }
    const ids = response.models;
    const selected = model.value || (ids.length === 1 ? ids[0] : "");
    modelsEndpoint = url;
    populate(ids, selected, ids.length ? "请选择本地模型" : "未找到模型");
    show(ids.length ? "选择已下载的文本模型，然后保存。" : "请先在本地服务中加载文本模型。");
  } catch (error) {
    show(error.message, true);
  } finally {
    discover.disabled = false;
    save.disabled = false;
  }
});

enabled.addEventListener("change", async () => {
  await loaded;
  if (!stored) return;
  try {
    stored = { ...stored, enabled: enabled.checked };
    await browser.storage.local.set({ config: stored });
    show(stored.enabled ? (stored.model ? "已开启自动翻译。" : "选择模型后即可自动翻译。") : "已暂停自动翻译。");
  } catch {
    show("无法保存开关状态。", true);
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await loaded;
  try {
    const url = localEndpoint(endpoint.value.trim());
    if (modelsEndpoint !== url || !localModel(model.value)) throw new Error("请先读取并选择本地文本模型。");
    const config = { enabled: enabled.checked, endpoint: url, model: model.value };
    await browser.storage.local.set({ config });
    stored = config;
    show(config.enabled ? "已保存。在已开启翻译的网站上生效。" : "已保存。自动翻译已暂停。");
  } catch (error) {
    show(error.message, true);
  }
});
