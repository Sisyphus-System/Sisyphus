# Sisyphus

<p align="center">
  <img src="https://tenox.vortex-smp.fr/assets/64x64.png">
</p>
A work companion app with a cute companion

## Table of Contents

- [Features](#features)
- [Installation](#installation)
- [Screenshots](#screenshots)
- [Contributing](#contributing)
- [License](#license)

## Features

- A work time meter
- A complete meter with all time on your computer

### Tech Stack

- **Html**
- **CSS**
- **JS**
- **Tauri**
- **Rust**

## Installation

You can install it in the release section or here : https://github.com/TenoxleGOAT/Sisyphus/releases

If you want to build it yourself :

```bash
git clone https://github.com/TenoxleGOAT/sisyphus.git
cd sisyphus
npm install
npm run tauri build
```

Your build will be placed in /Sisyphus/Sisyphus/src-tauri/target/release/your-build.appimage or .exe

On Linux, sound playback relies on GStreamer. When building from source, install the plugins and audio sinks before bundling so they get included in the AppImage:

```bash
sudo apt install gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-plugins-ugly gstreamer1.0-libav gstreamer1.0-alsa gstreamer1.0-pulseaudio
```

I recommend to use the release because it's the only version that is verify and we will have problem to help you if you dont use the official version

## Screenshots
Screenshot will be added when the app will got her fist release
<!-- Ligne ignorée à l'affichage -->![Screenshot](https://via.placeholder.com/800x400?text=Screenshot)

## Contributing

Contributions are welcome! All you need to know is write in [CONTRIBUTING.md](CONTRIBUTING.md)

## License

This project is licensed under the GPL 3.0 License - see the [LICENSE](LICENSE) file for details.

---

Made with ❤ by [TenoxleGOAT](https://github.com/TenoxleGOAT)
