# Snooker Online: Project Specification

This is the living specification for Snooker Online. Read this file and `DESIGN.md` at the start of every session to keep project context, rules, and preferences aligned.

## Owner Preferences

- **Gameplay**: 2D top-down snooker table with full 15-red rules, mouse and touch aiming, shot power control, and cue-ball spin (topspin, backspin, left/right side).
- **Multiplayer**: Private room codes and shareable invite URLs supporting 2 to 5 players. Rooms let the host pick between **Turn Rotation** (2 to 5 players, individual scores) and **2v2 Teams** (4 players, shared team scores, alternating teammate turns), plus **Solo Practice** mode and frame **Rematch**.
- **Player Identity**: Guest display names only (no login or database). Players can edit their display name at any time in the lobby or during a room session, saved in browser `localStorage`.
- **Visual Style**: Classic snooker hall (deep tournament green baize, mahogany rails, crisp broadcast scoreboard), responsive across desktop, tablet, and mobile.
- **Audio & Cue Customization**: Built-in Web Audio synthesized snooker sounds (cue strike, speed-scaled ball clacks, cushion thuds, pocket drops, foul and frame tones) with mute/volume controls; 4 selectable spliced cue designs (Ash & Rosewood, Ebony & Maple, Walnut Brass, Matte Carbon) saved per player and synced live across multiplayer rooms.
- **Tech Stack & Hosting**: Node.js + Express + Socket.IO backend with vanilla HTML, CSS, and ES Modules JavaScript + HTML5 2D Canvas frontend. Configured for free hosting on Render.com (`render.yaml`) and portable container hosting (`Dockerfile`).
- **UI Quality Mode**: Apply `antislop` rules during development.

## Architecture Overview

- `shared/constants.js`: 2:1 inner playing surface geometry (1200 x 600), pocket positions and knuckle bumpers, baulk line, D-zone, ball spots, and scoring values.
- `shared/cues.js`: Shared catalog of 4 selectable snooker cue designs (`ash-rosewood`, `ebony-maple`, `walnut-brass`, `matte-carbon`).
- `shared/physics.js`: Deterministic fixed-timestep 2D physics shared by server and client, emitting collision impact intensities for speed-scaled audio.
- `shared/rules.js`: Full 15-red snooker rules state machine (red/color alternating phases, optional color nomination, WPBSA color respotting with spot fallback, final clearance Yellow through Black, 4 to 7 point fouls, cue-ball placement in the D, free ball detection, play-again foul option, respotted black tiebreak, and frame scoring for both Turn Rotation and 2v2 Teams).
- `server/index.js`: Production-hardened Express static server and Socket.IO entrypoint (`trust proxy`, security headers, configurable CORS, `/api/health`, periodic idle room cleanup, graceful shutdown).
- `server/rooms.js`: Room lifecycle, 6-character join codes, seat/team assignment, spectator fallback, live display name and cue updates, room creation rate limiting, idle TTL pruning, server-authoritative shot execution, aiming relay, and rematch tracking.
- `public/`: Single-page client with lobby view, waiting room, broadcast scoreboard, 2D canvas renderer (with spliced cue styles and strike animation), Web Audio sound engine (`public/js/audio.js`), cue picker dialog, and desktop/mobile shot controls.
- Hosting configs: `render.yaml`, `Dockerfile`, `.dockerignore`, `.gitignore`, and `README.md`.

## Roadmap & Future Ideas

Completed in V1 & V1.1:
- Full 15-red snooker physics with cue spin
- Full snooker rules including fouls, D-zone placement, free ball, play again, and respotted black
- 2 to 5 player Turn Rotation, 2v2 Teams, Spectators, and Solo Practice
- Shareable room invite links and live-editable guest display names
- Synthesized snooker hall Web Audio sound effects with mute and volume controls
- 4 selectable classic cue designs with live canvas previews and multiplayer sync
- Render.com free deployment blueprint, Docker setup, and production server hardening

Potential V2 additions (discuss before building):
- Quick 6-red and 10-red room presets alongside full 15-red
- Match chat or shot-clock timer option
- Persistent player accounts and break leaderboards
