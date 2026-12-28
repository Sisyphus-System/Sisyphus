import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { element, installPage, loadScript, settle } from "./helpers/page.js";

console.error = () => {}; // the failure cases log their error on purpose

async function open(script, invoke) {
  const calls = [];
  const page = installPage({
    local: { alarmSound: "previous" },
    elements: {
      "change-username-input": element(),
      "change-username-button": element(),
      "change-username-error": element({ hidden: true }),
      buttonSelectSound: element(),
      "select-sound-error": element({ hidden: true }),
    },
    tauri: {
      core: {
        convertFileSrc: (path) => `asset://localhost/${path}`,
        invoke: async (...args) => {
          calls.push(args);
          return invoke();
        },
      },
    },
  });
  await loadScript(script);
  return { page, calls };
}

const fail = () => {
  throw new Error("refused");
};

describe("username setting", () => {
  it("saves the trimmed name with Enter", async () => {
    const { page, calls } = await open("update-username.js", () => null);
    const input = page.elements["change-username-input"];
    input.value = "  Camille ";

    await input.fire("keydown", { key: "a" });
    await input.fire("keydown", { key: "Enter", isComposing: true });
    assert.equal(calls.length, 0);

    await input.fire("keydown", { key: "Enter", isComposing: false });
    await settle();
    assert.deepEqual(calls, [["save_username", { username: "Camille" }]]);
    assert.equal(page.reloads, 1);
  });

  it("keeps the page and shows the error when saving fails", async () => {
    const { page } = await open("update-username.js", fail);
    page.elements["change-username-input"].value = "Camille";
    await page.elements["change-username-button"].click();

    assert.equal(page.elements["change-username-error"].hidden, false);
    assert.equal(page.reloads, 0);
  });
});

describe("alarm sound setting", () => {
  it("stores the imported sound", async () => {
    const { page } = await open("change-sound.js", () => "alarm-1.wav");
    await page.elements.buttonSelectSound.click();
    assert.equal(page.local.getItem("alarmSound"), "asset://localhost/alarm-1.wav");
  });

  it("keeps the previous sound when the dialog is cancelled", async () => {
    const { page } = await open("change-sound.js", () => null);
    await page.elements.buttonSelectSound.click();
    assert.equal(page.local.getItem("alarmSound"), "previous");
    assert.equal(page.elements["select-sound-error"].hidden, true);
  });

  it("shows an error when the import fails", async () => {
    const { page } = await open("change-sound.js", fail);
    await page.elements.buttonSelectSound.click();
    assert.equal(page.local.getItem("alarmSound"), "previous");
    assert.equal(page.elements["select-sound-error"].hidden, false);
  });
});
