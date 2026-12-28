import type ZenUml from "@/core";
import { waitUntil } from "../shared/timing";
import { extractCodeFromURL, processURLCodeParameter } from "./urlParams";

const host = window as Window & { zenUml?: ZenUml };
const sample = `title ZenUML Web Renderer
A.method() {
  B.process()
  return result
}`;

const statusColor = {
  success: "#10b981",
  error: "#dc2626",
  info: "#3b82f6",
  warning: "#f59e0b",
};

function status(tone: keyof typeof statusColor, message: string) {
  const badge = document.createElement("div");
  badge.id = "status-indicator";
  Object.assign(badge.style, {
    position: "fixed",
    top: "10px",
    right: "10px",
    padding: "8px 12px",
    borderRadius: "4px",
    fontSize: "12px",
    fontWeight: "500",
    zIndex: "1000",
    background: statusColor[tone],
    color: "white",
  });
  badge.textContent = message;
  document.body.append(badge);
  if (tone === "success" || tone === "info")
    setTimeout(() => badge.remove(), 3000);
}

function ready() {
  return new Promise<ZenUml>((resolve, reject) =>
    waitUntil(
      () => host.zenUml !== undefined,
      () =>
        host.zenUml
          ? resolve(host.zenUml)
          : reject(new Error("ZenUML instance not found")),
      {
        at: Date.now() + 10_000,
        expire: () => reject(new Error("ZenUML loading timeout")),
      },
    ),
  );
}

function codeFromUrl() {
  const param = extractCodeFromURL();
  if (!param) {
    status("info", "Using default diagram");
    return sample;
  }
  try {
    const code = processURLCodeParameter(param);
    if (code) {
      status("success", "Code decoded and ready to render");
      return code;
    }
    status("warning", "Empty code parameter, using default");
  } catch {
    status("error", "Failed to decode code parameter");
  }
  return sample;
}

async function render() {
  try {
    const app = await ready();
    await app.render(codeFromUrl(), undefined);
    status("success", "ZenUML Web Renderer Ready");
  } catch (error) {
    const message = (error as Error).message;
    status("error", `Initialization failed: ${message}`);
    const node = document.getElementById("zenuml-diagram");
    if (node)
      node.innerHTML = `
      <div style="padding: 20px; color: #dc2626; text-align: center;">
        <h3>ZenUML Renderer Error</h3>
        <p>Failed to initialize: ${message}</p>
        <button onclick="location.reload()" style="margin-top: 10px; padding: 8px 16px; background: #dc2626; color: white; border: none; border-radius: 4px; cursor: pointer;">
          Retry
        </button>
      </div>
    `;
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", render);
} else {
  void render();
}
