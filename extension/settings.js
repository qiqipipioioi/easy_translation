const DEFAULT_CONFIG = {
  enabled: true,
  endpoint: "http://127.0.0.1:1234/v1",
  model: "",
};

const MAX_CHARS = 1000;

function localEndpoint(value) {
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?\/v1\/?$/i.test(value)) {
    throw new Error("请填写本机地址，例如 http://127.0.0.1:1234/v1。");
  }
  return new URL(value).href.replace(/\/$/, "");
}

function localModel(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 250 &&
    !/(?:[:/-]cloud)(?:$|[:/-])/i.test(value);
}

function readConfig(value) {
  return { ...DEFAULT_CONFIG, ...value };
}
