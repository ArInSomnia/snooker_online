# Snooker Online

Online 15-red snooker built for playing with friends in real time.

## Features

- Full 15-red snooker physics and rules (red/color sequence, optional color nomination, WPBSA spot-fallback respotting, clearance Yellow to Black, 4 to 7 point fouls, D-zone placement, Free Ball, Put Opponent Back In, Respotted Black).
- Private rooms via 6-character code or shareable `?room=CODE` invite links.
- Two multiplayer formats: **Turn Rotation** (2 to 5 players, individual scores) and **2v2 Teams** (4 players, shared Team A vs Team B scores), plus spectator fallback and **Solo Practice**.
- Live-editable guest display names saved in browser storage.
- 4 selectable snooker cue designs synced across the room so friends see your cue when you shoot.
- Built-in Web Audio sound effects (cue strike, speed-scaled ball clacks, cushion thuds, pocket drops, foul and frame tones) with mute and volume controls.

## Run Locally

Requirements: Node.js 20 or newer.

```bash
npm install
npm start
```

Open `http://localhost:3000`. Friends on the same Wi-Fi or LAN can open `http://<your-computer-ip>:3000` (or paste your copied invite link with your LAN IP).

Run automated tests:

```bash
npm test
```

## Deploy Free Online (Render.com)

Socket.IO needs persistent WebSockets and in-memory rooms, so use a free Node.js web host rather than a static/serverless host.

1. Push this folder to a GitHub repository (`.gitignore` already excludes `node_modules`).
2. Create a free account at https://render.com (no credit card required for the free tier).
3. Click **New +** -> **Blueprint** (or **Web Service**), connect your GitHub repository, and let Render read `render.yaml` automatically.
4. Wait ~1 to 2 minutes for the build (`npm ci` and `npm start`) to finish.
5. Open your generated `https://<your-app>.onrender.com` URL, create a room, click **Copy Invite Link**, and send it to your friends.

Note on Render's free tier: the server sleeps after 15 minutes with no visitors and wakes in roughly 30 to 50 seconds on the first request. While friends are playing, the table stays awake.

## Deploy Anywhere With Docker

```bash
docker build -t snooker-online .
docker run -p 3000:3000 snooker-online
```

Optional environment variables:
- `PORT`: Listening port (default `3000`; set automatically by Render, Fly.io, Railway, and Koyeb).
- `ALLOWED_ORIGIN`: Optional comma-separated list of allowed CORS origins if serving the client from a separate domain.
