import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const checkOnly = process.argv.includes("--check");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

const manifestPath = join(root, "src-tauri", "Cargo.toml");
const manifest = readFileSync(manifestPath, "utf8");
const manifestPattern = /(\[package\][\s\S]*?^version\s*=\s*")([^"]*)(")/m;
const manifestMatch = manifest.match(manifestPattern);

if (!manifestMatch) {
  console.error("Could not find the [package] version in Cargo.toml");
  process.exit(1);
}

const lockPath = join(root, "src-tauri", "Cargo.lock");
const lockPattern =
  /(\[\[package\]\]\r?\nname = "(?:[Ss]isyphus)"\r?\nversion = ")([^"]*)(")/;
let lock = null;
let lockMatch = null;

if (existsSync(lockPath)) {
  lock = readFileSync(lockPath, "utf8");
  lockMatch = lockPattern.exec(lock);
}

if (checkOnly) {
  const mismatches = [];

  if (manifestMatch[2] !== version) {
    mismatches.push(`Cargo.toml has ${manifestMatch[2]}`);
  }

  if (lock) {
    if (!lockMatch) {
      mismatches.push("Cargo.lock has no Sisyphus package entry");
    } else if (lockMatch[2] !== version) {
      mismatches.push(`Cargo.lock has ${lockMatch[2]}`);
    }
  }

  if (mismatches.length > 0) {
    console.error(`Version mismatch: package.json is ${version}`);
    for (const mismatch of mismatches) {
      console.error(`- ${mismatch}`);
    }
    process.exit(1);
  }

  console.log(`Versions are in sync at v${version}`);
  process.exit(0);
}

if (manifestMatch[2] !== version) {
  writeFileSync(
    manifestPath,
    manifest.replace(
      manifestPattern,
      (_, before, _current, after) => before + version + after,
    ),
  );
}

if (lock) {
  if (!lockMatch) {
    console.error("Could not find the Sisyphus package in Cargo.lock");
    process.exit(1);
  }

  if (lockMatch[2] !== version) {
    writeFileSync(
      lockPath,
      lock.replace(lockPattern, (_, before, _current, after) => before + version + after),
    );
  }
}

console.log(`Synced Cargo.toml and Cargo.lock to v${version}`);
