# MeetFlow AI — Windows Desktop Companion (Hindi JARVIS)

A lightweight, always-on-top floating AI desktop companion built with **Electron** for Windows 10/11 (and macOS-ready). It stays accessible above Chrome, VS Code, Excel, PowerPoint, and minimized browsers, sharing the exact same authenticated backend, database, and conversation history as the MeetFlow Web App.

## Key Features
- **Always-on-top Frameless Floating Orb**: Transparent glowing violet/indigo orb (`setAlwaysOnTop(true, "screen-saver")`), draggable anywhere on screen, remembers position across sessions and multi-monitor layouts.
- **Hindi JARVIS Voice Persona**: Speaks in calm, composed Iron Man Hindi-JARVIS Hinglish/Hindi using free OS/Chromium SpeechSynthesis (`Microsoft Prabhat`, `Microsoft Madhur`, `Microsoft Hemant`, `Microsoft Ravi`, `Google हिन्दी`, tuned at `rate: 0.97`, `pitch: 0.86`) with instant interruption support.
- **System Tray & Global Shortcuts**:
  - `Alt+Shift+M` — Open / Close MeetFlow AI Assistant
  - `Alt+Shift+L` — Start / Stop Voice Listening
  - `Alt+Shift+O` — Show / Hide Floating Orb
  - Tray controls: Open/Close, Listen, Show/Hide, Launch on Startup (disabled by default), Quit.
- **Zero Surveillance**: No screen monitoring, no keystroke logging, no background audio recording. Only accesses authenticated MeetFlow API data.

## Quick Start (Development)
1. Start the MeetFlow web/backend server from the repository root:
   ```bash
   npm run dev
   ```
2. Install desktop dependencies and launch the floating companion:
   ```bash
   npm --prefix desktop install
   npm run desktop:dev
   ```

## Build Portable Windows `.exe`
```bash
npm --prefix desktop install
npm run desktop:build:win
```
The portable Windows x64 build is generated in `desktop/dist/`.

## Connecting to Production (Vercel)
Click the **⚙ Settings** button inside the expanded companion panel and set:
- **MeetFlow Backend URL**: e.g. `https://your-meetflow-app.vercel.app` (or `http://localhost:3000`)
- **Companion Auth Token**: matches `MEETFLOW_COMPANION_TOKEN` if configured on the server.
