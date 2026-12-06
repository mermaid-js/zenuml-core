import { initZenUml as init } from "./demo-init";
import { getStoredTheme } from "./config";

const workbench = document.body.hasAttribute("data-workbench");
const fromStoredTheme = (element: HTMLElement) =>
  init(element, { theme: getStoredTheme() || "theme-default" });

export const initZenUml = workbench ? init : fromStoredTheme;

const element = document.querySelector<HTMLElement>("pre.zenuml");
if (element) {
  const app = initZenUml(element);
  if (workbench) void app.render("", {});
}
Object.assign(window, { initZenUml });
