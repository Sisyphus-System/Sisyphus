import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createUpdateManifest } from "../scripts/generate-updater-manifest.mjs";

const signatures = {
  "Sisyphus_0.4.0_amd64.AppImage.sig": "appimage-amd64-signature\n",
  "Sisyphus_0.4.0_arm64.AppImage.sig": "appimage-arm64-signature\n",
  "Sisyphus_0.4.0_amd64-setup.exe.sig": "exe-amd64-signature\n",
  "Sisyphus_0.4.0_arm64-setup.exe.sig": "exe-arm64-signature\n",
};

function manifest(files) {
  return createUpdateManifest({
    files,
    readSignature: (file) => signatures[file],
    version: "0.4.0",
    repository: "TenoxleGOAT/Sisyphus",
    tag: "v0.4.0",
    pubDate: "2026-12-18T00:00:00.000Z",
  });
}

describe("updater manifest", () => {
  it("maps the signed installers to their updater platforms", () => {
    const result = manifest([
      "Sisyphus_0.4.0_amd64.AppImage",
      "Sisyphus_0.4.0_amd64.AppImage.sig",
      "Sisyphus_0.4.0_arm64.AppImage",
      "Sisyphus_0.4.0_arm64.AppImage.sig",
      "Sisyphus_0.4.0_amd64-setup.exe",
      "Sisyphus_0.4.0_amd64-setup.exe.sig",
      "Sisyphus_0.4.0_arm64-setup.exe",
      "Sisyphus_0.4.0_arm64-setup.exe.sig",
    ]);

    assert.deepEqual(result, {
      version: "0.4.0",
      notes: "Sisyphus v0.4.0",
      pub_date: "2026-12-18T00:00:00.000Z",
      platforms: {
        "linux-x86_64": {
          signature: "appimage-amd64-signature",
          url: "https://github.com/TenoxleGOAT/Sisyphus/releases/download/v0.4.0/Sisyphus_0.4.0_amd64.AppImage",
        },
        "linux-aarch64": {
          signature: "appimage-arm64-signature",
          url: "https://github.com/TenoxleGOAT/Sisyphus/releases/download/v0.4.0/Sisyphus_0.4.0_arm64.AppImage",
        },
        "windows-x86_64": {
          signature: "exe-amd64-signature",
          url: "https://github.com/TenoxleGOAT/Sisyphus/releases/download/v0.4.0/Sisyphus_0.4.0_amd64-setup.exe",
        },
        "windows-aarch64": {
          signature: "exe-arm64-signature",
          url: "https://github.com/TenoxleGOAT/Sisyphus/releases/download/v0.4.0/Sisyphus_0.4.0_arm64-setup.exe",
        },
      },
    });
  });

  it("ignores artifacts that have no signature", () => {
    const { platforms } = manifest([
      "Sisyphus_0.4.0_amd64-setup.exe",
      "Sisyphus_0.4.0_amd64-setup.exe.sig",
    ]);

    assert.deepEqual(Object.keys(platforms), ["windows-x86_64"]);
  });

  it("fails loudly instead of publishing an update nobody can install", () => {
    assert.throws(
      () => manifest(["Sisyphus_0.4.0_amd64-setup.exe", "latest.json"]),
      /No signed updater artifact found/,
    );
  });
});
