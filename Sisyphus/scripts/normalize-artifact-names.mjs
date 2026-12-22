import { readdirSync, renameSync } from "node:fs";
import { join } from "node:path";

// Tauri names the Windows NSIS installer with `x64`, while Linux AppImages
// already use `amd64`. Normalize everything to `amd64` / `arm64` so release
// assets follow the same naming scheme on every platform.
const ARCH_RENAMES = [
  [/(^|[_-])x64(?=[._-]|$)/gi, "$1amd64"],
  [/(^|[_-])x86_64(?=[._-]|$)/gi, "$1amd64"],
  [/(^|[_-])aarch64(?=[._-]|$)/gi, "$1arm64"],
];

const directory = process.argv[2];
if (!directory) {
  throw new Error("Usage: node normalize-artifact-names.mjs <bundle-directory>");
}

for (const file of readdirSync(directory)) {
  let normalized = file;
  for (const [pattern, replacement] of ARCH_RENAMES) {
    normalized = normalized.replace(pattern, replacement);
  }
  if (normalized !== file) {
    renameSync(join(directory, file), join(directory, normalized));
    console.info(`${file} -> ${normalized}`);
  }
}
