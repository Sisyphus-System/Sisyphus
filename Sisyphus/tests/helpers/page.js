// Minimal stand-in for a webview page: enough DOM, storage and clock to run the
// real page scripts under node:test without any dependency.

export function element(props = {}) {
  const listeners = [];
  return {
    dataset: {},
    textContent: "",
    innerText: "",
    value: "",
    hidden: false,
    disabled: false,
    ...props,
    addEventListener(type, listener) {
      listeners.push([type, listener]);
    },
    async fire(type, event = {}) {
      for (const [registered, listener] of listeners) {
        if (registered === type) await listener({ type, preventDefault() {}, ...event });
      }
    },
    click() {
      return this.fire("click");
    },
  };
}

function storage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function setGlobal(name, value) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

export function installPage({ elements = {}, selectors = {}, local, session, now = 0, tauri } = {}) {
  const page = {
    elements,
    now,
    reloads: 0,
    intervals: new Map(),
    local: storage(local),
    session: storage(session),
    // Runs every active interval once.
    async tick() {
      for (const callback of [...page.intervals.values()]) await callback();
    },
  };

  page.document = Object.assign(element(), {
    title: "Sisyphus",
    body: { dataset: {} },
    documentElement: { dataset: {} },
    getElementById: (id) => elements[id] ?? null,
    querySelector: (selector) => selectors[selector] ?? null,
  });
  page.window = Object.assign(element(), {
    __TAURI__: tauri,
    location: { href: "", reload: () => page.reloads++ },
  });

  let nextId = 1;
  setGlobal("window", page.window);
  setGlobal("document", page.document);
  setGlobal("localStorage", page.local);
  setGlobal("sessionStorage", page.session);
  setGlobal("setInterval", (callback) => {
    page.intervals.set(nextId, callback);
    return nextId++;
  });
  setGlobal("clearInterval", (id) => page.intervals.delete(id));
  Date.now = () => page.now;

  return page;
}

// A new query string makes Node evaluate the script again, like a page load.
let loads = 0;
export async function loadScript(name) {
  await import(new URL(`../../src/Script/${name}?load=${++loads}`, import.meta.url).href);
  await settle();
}

export async function settle() {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
}
