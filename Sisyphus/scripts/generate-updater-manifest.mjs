import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// The updater only knows about `latest.json`, which the Tauri bundler does not
// produce for a hand-rolled release job. This script rebuilds it from the signed
// artifacts uploaded by the build matrix.
const PLATFORMS = [
  [/(?:^|[_-])amd64-setup\.exe$/i, "windows-x86_64"],
  [/(?:^|[_-])arm64-setup\.exe$/i, "windows-aarch64"],
  [/(?:^|[_-])amd64\.appimage$/i, "linux-x86_64"],
  [/(?:^|[_-])arm64\.appimage$/i, "linux-aarch64"],
];

function platformFor(artifact) {
  return PLATFORMS.find(([pattern]) => pattern.test(artifact))?.[1] ?? null;
}

export function createUpdateManifest({
  files,
  readSignature,
  version,
  repository,
  tag,
  notes = `Sisyphus v${version}`,
  pubDate = new Date().toISOString(),
}) {
  const platforms = {};

  for (const file of files) {
    if (!file.endsWith(".sig")) continue;

    const artifact = file.slice(0, -".sig".length);
    const platform = platformFor(artifact);
    if (!platform) continue;

    platforms[platform] = {
      signature: readSignature(file).trim(),
      url: `https://github.com/${repository}/releases/download/${tag}/${encodeURIComponent(artifact)}`,
    };
  }

  if (Object.keys(platforms).length === 0) {
    throw new Error("No signed updater artifact found: did the build sign its bundles?");
  }

  return { version, notes, pub_date: pubDate, platforms };
}

function main() {
  const [directory = "release", explicitTag] = process.argv.slice(2);
  const repository = process.env.GITHUB_REPOSITORY;
  if (!repository) {
    throw new Error("GITHUB_REPOSITORY is required to build the update manifest URLs.");
  }

  const { version } = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  const manifest = createUpdateManifest({
    files: readdirSync(directory),
    readSignature: (file) => readFileSync(join(directory, file), "utf8"),
    version,
    repository,
    tag: explicitTag ?? `v${version}`,
  });

  writeFileSync(join(directory, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.info(`Wrote ${join(directory, "latest.json")} for v${version}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
