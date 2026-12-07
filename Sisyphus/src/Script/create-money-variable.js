import { load } from "@tauri-apps/plugin-store";

export async function createMoneyVariable() {
  const store = await load("store.json", { autoSave: false });

  if (!(await store.has("money"))) {
    await store.set("money", 0);
    await store.save();
  }
}
