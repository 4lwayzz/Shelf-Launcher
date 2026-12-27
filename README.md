<p align="center"><img src="assets/logo.svg" width="112" alt="Shelf logo"></p>
<h1 align="center">Shelf</h1>
<p align="center">A free, open-source game launcher that keeps everything on your PC. No account needed.</p>
<p align="center">
  <a href="https://github.com/4lwayzz/krizmi-launcher/actions/workflows/build.yml"><img src="https://github.com/4lwayzz/krizmi-launcher/actions/workflows/build.yml/badge.svg" alt="Build status"></a>
  <img src="https://img.shields.io/badge/license-MIT-ffc857" alt="MIT license">
  <img src="https://img.shields.io/badge/platform-Windows-454064" alt="Windows">
</p>
<p align="center"><a href="README.pt.md">Português</a></p>

## Features
| | |
|---|---|
| Library | Add `.exe`, `.bat`, `.cmd` or `.lnk` games with folder, launch options, icon and cover |
| Play time | Tracked for `.exe` games, with search across your library |
| Profile | Name, picture and banner, with no login |
| Animation | GIF, APNG, WebP, MP4 and WebM |
| Privacy | Your library stays on your computer |

## Download
Get the installer or the portable `.exe` from [Releases](https://github.com/4lwayzz/krizmi-launcher/releases). Windows may show a SmartScreen warning because the app is not signed.

## Run from source
Install [Node.js](https://nodejs.org) 24 or newer:

```bash
npm install
npm start
npm run dist   # builds the Windows app into dist/
```

## Where data is saved
`%APPDATA%\shelf-launcher` or `%APPDATA%\Shelf`. Game files are never moved or deleted.

## Known limits
- No play time or launch options for `.bat`/`.lnk` files or games that need administrator rights.
- Tracking stops if a game hands over to another launcher, or when you close Shelf.

## More
[How it works](docs/how-it-works.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [MIT License](LICENSE)
