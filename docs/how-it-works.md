# How it works

| File | Job |
|---|---|
| `main.js` | Window, saving, file dialogs and launching games |
| `preload.js` | The only bridge between the interface and the system |
| `renderer.js` | Draws the library and profile |
| `index.html`, `style.css` | Layout and look |

```mermaid
flowchart LR
  UI[renderer.js] --> Bridge[preload.js] --> Main[main.js]
  Main --> Data[(library.json + media)]
  Main --> Game[Your game]
```

Images and videos you pick are copied into the app's data folder, so moving the originals does not break your library.
