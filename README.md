# MCNP ObilSika Grinder ⛏️

An automated 24/7 Minecraft AFK bot tailored for player **`robin65737`** on the **`mcnp.network`** server.

Built with [Mineflayer](https://github.com/PrismarineJS/mineflayer), Express, and Socket.IO, this bot automatically handles registration/login authentication, hotbar selection, GUI navigation to Survival mode, periodic chat keep-alive, auto-respawn, and auto-reconnection.

---

## ⚡ What It Does (Step-by-Step)

1. **Joins Server:** Connects to `mcnp.network:25565` using offline auth with username **`robin65737`**.
2. **Auto-Register & Auto-Login:** Automatically detects if the server requires `/register tynorix tynorix` or `/login tynorix` upon detecting the prompt (with automatic timer fallback).
3. **Hotbar Selection:** Moves to the **2nd hotbar slot** (quickbar index 1).
4. **Right Click:** Right-clicks (activates) the held navigation item to pop open the Game Modes GUI.
5. **GUI Selection:** Identifies and clicks the **Blue Diamond Pickaxe** (Slot 11) in the 27-slot chest menu to transfer directly to the **Survival** realm.
6. **Periodic Chat Keep-Alive:** Once transferred to Survival:
   - Automatically sends `/msg _nNhdkhdfnbgvnjb yoo` once every 3 minutes (`180000` ms).
7. **Auto-Respawn on Death:** If killed by mobs or environment, automatically respawns after 1.5s and resumes.
8. **Auto-Reconnect (Stops on Kick):** Reconnects after network disconnects (8s delay), but does **not** rejoin automatically if kicked by the server.

---

## 🚀 Quick Start

### 1. Prerequisites
- **Node.js** v18+ (tested on Node v20/v24)
- **npm**

### 2. Installation
```bash
git clone https://github.com/AsbinPaneru79/mcnp-obilsika-grinder.git
cd mcnp-obilsika-grinder
npm install
```

### 3. Running the Bot

#### Mode A: Full Web Dashboard & Background Server (Recommended)
```bash
npm start
```
- Starts the bot immediately and hosts the interactive Web Dashboard on `http://localhost:3000` (or `8080`).
- View live server logs, bot health, send chat commands, or adjust configurations in real-time.

#### Mode B: Pure CLI / Headless Runner
```bash
npm run bot
```
- Runs the lightweight terminal script directly (`index.js`).

---

## ⚙️ Configuration

Settings can be customized via `config.json` or environment variables (`.env`):

| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `MC_HOST` | `mcnp.network` | Target Minecraft server host |
| `MC_PORT` | `25565` | Target Minecraft server port |
| `MC_USERNAME` | `robin65737` | Bot's Minecraft username |
| `MC_PASSWORD` | `tynorix` | Password used for `/register` & `/login` |
| `HOTBAR_SLOT` | `2` | Hotbar position to select (1-9) |
| `GUI_TARGET_ITEM` | `diamond_pickaxe` | Item identifier in the menu |
| `GUI_TARGET_SLOT` | `11` | Primary slot for the Diamond Pickaxe |
| `AUTO_RECONNECT` | `true` | Automatically reconnect on disconnect (disabled on kick) |
| `RECONNECT_DELAY_MS` | `8000` | Reconnection cooldown in milliseconds |
| `PERIODIC_CHAT` | `true` | Send periodic message in Survival chat |
| `PERIODIC_CHAT_MESSAGE` | `/msg _nNhdkhdfnbgvnjb yoo` | Message/command to send periodically |
| `PERIODIC_CHAT_INTERVAL_MS` | `180000` | Interval in ms between messages (3 min) |
| `PORT` | `3000` | Web server & health-check port |

---

## 🌐 24/7 Cloud Deployment (Railway)

This repository includes full configuration for 1-click or git deployment to **Railway**:
1. Fork or push this repository to GitHub.
2. In Railway, click **New Project** -> **Deploy from GitHub repo**.
3. Select `mcnp-obilsika-grinder`.
4. Railway will automatically detect `railway.json` / `Procfile` and deploy the service 24/7!

---

## 📜 License
MIT License. Created for AsbinPaneru79 / ObilSika_.
