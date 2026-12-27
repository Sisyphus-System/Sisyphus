# Contributing to Sisyphus

Thanks for helping improve Sisyphus. Bug fixes, improvements, and new examples are always welcome. New features must go through an idea first: open a feature request issue and wait for maintainer approval before writing code, so we can agree on the approach.

## Prerequisites

- Node.js 22 or later
- Git
- Tauri dependecies (RUST/C++ Compiler) All data available at : https://v2.tauri.app/start/prerequisites/

## Set up your environment

```bash
git clone https://github.com/Sisyphus-System/Sisyphus.git
cd Sisyphus/Sisyphus
npm install
npm run tauri dev
```

## Branches and commits

- Branch from main using type/short-description, for example fix/retry-timeout.
- Write commit messages in Conventional Commits format (feat:, fix:, docs:, chore:).
- Keep each commit focused on one change.

## Pull requests

- Target `main` from a `type/short-description` branch, for example `fix/retry-timeout`.
- **New features must start as an idea**: open a feature request issue first and wait for a maintainer to approve it before opening the PR. PRs for unapproved features may be closed without review.
- Link the issue your PR closes and describe what changed, why, and how you tested it. Use the pull request template.
- Use **Conventional Commits** for both the PR title and every commit (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`, `test:`, etc.), for example `feat(timer): add pause history`.
- Add or update tests for any behavior change. Run `npm test` before pushing.
- Include screenshots or a short recording for UI changes.
- Call out breaking changes explicitly.
- Do not bump the version manually in `package.json`, `Cargo.toml`, or their lock files. The version-bump workflow handles this on `main` and keeps Cargo versions in sync.
- One approving review from a maintainer is required to merge.
- Maintainers aim to respond within seven working days.
- PRs that are out of scope, lack the requested information, or fail checks may be closed after a request for changes.

## Code style

- You need to have prettier installed to keep the code organised

## Issues: bugs and feature requests

### Before opening an issue

- Search existing issues and make sure you are not duplicating one.
- Test on the **latest build of the channel you use**:
  - Stable: the latest `v*` release
  - Beta: the latest `beta-*` release
  - Nightly: the latest `nightly-*` release
- If you are not on the latest build, it is normal that the bug is already fixed or behaves differently. Maintainers may ask you to update and retry, or close the report as outdated.
- Use the issue templates. Reports missing required information may be closed.
- Report security vulnerabilities privately through the Security tab, never in a public issue.

### Information required for an accepted bug report

- The Sisyphus version (`vX.Y.Z`, `beta-*`, or `nightly-*`) and the build channel used.
- Operating system and installation method (official release or built from source).
- A clear description of the problem and the expected behavior.
- Minimal, reliable steps to reproduce it.
- The full error output or relevant logs, plus screenshots or recordings when useful.
- A note if the bug does **not** happen on the latest stable release but does happen on beta/nightly.

### Information required for an accepted feature request

- The problem or use case the request addresses.
- The proposed behavior or solution.
- Alternatives or workarounds already considered.
- The area of Sisyphus concerned (timer, UI, companion, updater, tooling, etc.).
- Screenshots, mockups, or related issues when useful.

### What may be closed or rejected

- Reports on an older build that were not retested on the latest build of the same channel. A bug present in an old build but already fixed in the latest one is not actionable, and closing it as outdated is normal.
- Duplicates, already-fixed issues, or reports without enough information to reproduce the problem.
- Feature requests with no clear use case or that fall outside the scope of the project.
- Security issues reported publicly; they must go through the Security tab instead.
- Requests that ignore the code of conduct or the templates.

## Code of conduct and license

This project follows the Contributor Covenant code of conduct.
By contributing, you agree your contributions are licensed under the GPL 3.0 License.
