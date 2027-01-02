# Sisyphus

<p align="center">
  <img src="Sisyphus/src/logo.png" alt="Sisyphus logo" width="200">
</p>

<p align="center">
  A work companion app with a cute companion.<br>
  Free and open source, for Windows and Linux.
</p>

<p align="center">
  <a href="https://github.com/Sisyphus-System/Sisyphus/releases"><strong>Download</strong></a> ·
  <a href="https://www.sisyphusapp.us.ci/en/">Website (English)</a> ·
  <a href="https://www.sisyphusapp.us.ci">Site web (Français)</a>
</p>

## Table of Contents

- [Features](#features)
- [Installation](#installation)
- [Build from source](#build-from-source)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Contributing](#contributing)
- [License](#license)

## Features

- **Pomodoro timer:** 25-minute focus sessions, 5-minute breaks, and a long break after every 4 sessions. A boulder shows your progress.
- **Stopwatch:** time a task with no limit and record laps.
- **Light and dark themes**, with an orange accent.
- **French and English** interface.
- **Custom alarm sound:** use your own.
- **Private by design:** no account needed, works offline, and your sessions and preferences stay on your computer.

## Installation

Download Sisyphus from the [Releases page](https://github.com/Sisyphus-System/Sisyphus/releases).

| Platform        | File               | How to run it                    |
| --------------- | ------------------ | -------------------------------- |
| Windows (amd64) | Installer (`.exe`) | Run the installer                |
| Linux (amd64)   | AppImage           | Make it executable, then open it |

On Linux:

```bash
chmod +x Sisyphus*.AppImage
./Sisyphus*.AppImage
```

### Release channels

- **Stable:** validated versions
- **Beta:** pre-releases
- **Nightly:** development builds

We recommend the official releases. They are the only verified versions, and it will be hard for us to help you with an unofficial one.

## Build from source

You need [Node.js](https://nodejs.org) 22 or later, Git, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (Rust and a C++ compiler).

```bash
git clone https://github.com/Sisyphus-System/Sisyphus.git
cd Sisyphus/Sisyphus
npm install

# Windows
npm run tauri build -- --bundles nsis

# Linux
npm run tauri build -- --bundles appimage
```

Your build will be in `Sisyphus/src-tauri/target/release/bundle/`.

## Screenshots

![Settings](Example-Screen/Settings-example.png)
![Concentration](Example-Screen/Concentration-example.png)
![Pomodoro](Example-Screen/Pomodoro-example.png)

## Tech stack

HTML, CSS (Tailwind), JavaScript, Rust and Tauri.

## Contributing

Contributions are welcome: bug reports, ideas, design, translations and pull requests. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. New features need an approved feature request before you write code.

## License

This project is licensed under the GPL 3.0 License. See the [LICENSE](LICENSE) file for details.

## Contact

contact@sisyphusapp.us.ci

---

Made with ❤ by [TenoxleGOAT](https://github.com/TenoxleGOAT)
