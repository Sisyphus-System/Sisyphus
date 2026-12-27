import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { after, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

// Runs the installer script against a throwaway registry key, never against the
// real user PATH.
const script = fileURLToPath(
  new URL("../src-tauri/installer/update-path.ps1", import.meta.url),
);
const subKey = `Software\\SisyphusPathTest-${process.pid}`;
const key = `HKCU\\${subKey}`;
const directory = "C:\\Users\\O'Brien\\AppData\\Local\\Sisyphus";

function reg(...args) {
  return spawnSync("reg", args, { encoding: "utf8" });
}

function setPath(value) {
  const result = reg("add", key, "/v", "Path", "/t", "REG_EXPAND_SZ", "/d", value, "/f");
  assert.equal(result.status, 0, result.stderr);
}

function readPath() {
  const match = /^\s+Path\s+(REG_\w+)\s+(.*?)\r?$/m.exec(reg("query", key, "/v", "Path").stdout);
  return match ? { type: match[1], value: match[2] } : null;
}

function run(action) {
  const result = spawnSync(
    "powershell.exe",
    [
      ...["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass"],
      ...["-File", script, "-Action", action, "-SubKey", subKey],
    ],
    { encoding: "utf8", env: { ...process.env, SISYPHUS_INSTALL_DIR: directory } },
  );
  assert.equal(result.status, 0, result.stderr);
}

describe("update-path.ps1", { skip: process.platform !== "win32" }, () => {
  beforeEach(() => {
    reg("delete", key, "/f");
    assert.equal(reg("add", key, "/f").status, 0);
  });
  after(() => reg("delete", key, "/f"));

  it("keeps a PATH longer than the NSIS string limit, unexpanded", () => {
    const entries = Array.from({ length: 80 }, (_, i) => `C:\\Tools\\some-long-folder-name-${i}`);
    const long = ["%USERPROFILE%\\bin", ...entries].join(";");
    assert.ok(long.length > 2048);
    setPath(long);

    run("add");
    assert.deepEqual(readPath(), { type: "REG_EXPAND_SZ", value: `${long};${directory}` });

    run("remove");
    assert.deepEqual(readPath(), { type: "REG_EXPAND_SZ", value: long });
  });

  it("adds the folder only once", () => {
    setPath("C:\\Tools");
    run("add");
    run("add");
    assert.equal(readPath().value, `C:\\Tools;${directory}`);
  });

  it("does not touch folders that merely start with the same name", () => {
    const similar = `${directory}-beta;${directory}\\tools`;
    setPath(similar);
    run("remove");
    assert.equal(readPath().value, similar);
  });

  it("handles a missing PATH", () => {
    run("add");
    assert.equal(readPath().value, directory);
    run("remove");
    assert.equal(readPath(), null);
  });
});
