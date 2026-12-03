const form = document.querySelector("#config");
const enabled = document.querySelector("#enabled");
const endpoint = document.querySelector("#endpoint");
const model = document.querySelector("#model");
const discover = document.querySelector("#discover");
const save = form.querySelector(".save");
const status = document.querySelector("#status");
let stored;
let modelsEndpoint;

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
    show(config.enabled ? "已保存。在 X 或 Reddit 中授权访问后开始翻译。" : "已保存。自动翻译已暂停。");
  } catch (error) {
    show(error.message, true);
  }
});
