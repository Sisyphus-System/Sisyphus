// Runs as a classic script in <head>, before first paint, so the window title
// never flashes the source language while lang.json is still being fetched.
(() => {
  const key = document.documentElement.dataset.titleKey;
  if (!key) return;

  let cached;
  try {
    cached = JSON.parse(localStorage.getItem("sisyphus-titles") ?? "{}")[key];
  } catch {
    return;
  }

  const language = localStorage.getItem("sisyphus-language");
  if (!cached || (language && cached.language !== language)) return;

  document.title = cached.title;
})();
