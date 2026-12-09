const { invoke } = window.__TAURI__.core;

export async function createMoneyVariable() {
  await invoke("initialize_money_variable");
}
