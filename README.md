# Shelf
A free, open-source local game launcher. No account, no internet needed.

## Features
- Add `.exe`, `.bat`, `.cmd` or `.lnk` games with a folder, launch options, icon and cover
- Play time tracking and search
- Local profile: name, picture and banner (GIF, APNG, WebP, MP4, WebM animate)

## Run from source
Install [Node.js](https://nodejs.org) 24 or newer, then:

    npm install
    npm start

## Build the Windows app
    npm run dist

The installer and portable `.exe` appear in `dist/`.

## Where data is saved
`%APPDATA%\shelf-launcher` or `%APPDATA%\Shelf` (library.json and copied media). Game files are never moved or deleted.

## Limits
- Play time is not tracked for `.bat`/`.lnk` files or games that need administrator rights, and launch options are ignored for them.
- If a game opens through its own launcher and that closes, tracking stops there.
- Closing Shelf stops the timer.
