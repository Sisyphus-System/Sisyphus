const { getCurrentWindow } = window.__TAURI__.window;

async function applyWindowConfig() {
  const d = document.body.dataset;
  const win = getCurrentWindow();

  // "false" désactive, tout le reste (ou absent) = activé
  const flag = (v) => v !== "false";

  await win.setTitle(d.title || "Mon app");
  await win.setMinimizable(flag(d.minimizable));
  await win.setMaximizable(flag(d.maximizable));
  await win.setClosable(flag(d.closable));
}

document.addEventListener("DOMContentLoaded", applyWindowConfig);
import "@fontsource-variable/inter";
