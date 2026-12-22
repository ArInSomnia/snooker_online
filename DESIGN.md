# Design Direction: Classic Snooker Hall

## Design Read

Reading this as: real-time multiplayer snooker game app for friends, in a classic snooker hall broadcast style, dial ENERGY 2 / RHYTHM 2 / MOTION 1.

- **ENERGY 2 (Balanced)**: Confident hall atmosphere where the illuminated green baize table commands immediate attention without visual clutter.
- **RHYTHM 2 (Consistent with intentional breaks)**: Lobby uses a two-part asymmetric composition (identity + create/join on left, room format guide/quick practice on right); game screen switches to a tight top broadcast scoreboard bar, dominant center table stage, and focused bottom shot-control dock.
- **MOTION 1 (Hover states and functional transitions only)**: Canvas balls move smoothly at 60fps for gameplay; UI controls use crisp 140ms state transitions only. No looping pulses, bounces, or decorative animations. Respects `prefers-reduced-motion: reduce`.

## Palette (3 Core Colors + 1 Accent)

- **Hall Surround (Core 1, Neutrals)**:
  - Canvas background: `#121714` (dimmed snooker hall backdrop so the lit table is the sole focal point; justifies dark theme under R-21)
  - Elevated panels and scoreboard bar: `#1B231E`
  - Secondary recessed controls / inputs: `#101512`
  - Panel borders and dividers: `#3D4E44` (non-text structural contrast)
- **Tournament Baize Green (Core 2)**:
  - Table baize felt: `#136A3F` (lit center) to `#0D5230` (rail vignette)
  - Primary action buttons: `#156E42` (hover `#1A844F`, text `#F5F1E8`)
- **Mahogany Wood & Warm Ivory (Core 3)**:
  - Table wooden rails: `#4E271B` with `#6C3827` bevel highlights
  - Primary text: `#F5F1E8` (warm ivory, high contrast against dark hall panels)
  - Secondary text: `#C4C9C1` (muted sage-ivory, verified >= 4.5:1 on `#1B231E`)
- **Broadcast Brass (1 Deliberate Accent)**:
  - Active turn marker, focus outline, brass pocket plates, and key highlights: `#DFB14B`
  - Dark text on brass surfaces: `#121714`
- **Functional Status Colors (paired with text/labels, never color alone)**:
  - Foul / error banner background `#3B1A1A`, border `#D96B6B`, text `#FCE8E8`
  - Legal pot / success notice background `#153324`, border `#4FB87F`, text `#E5F7ED`

## Typography

- **Display & Hall Title**: `Georgia, Cambria, "Times New Roman", serif` for classic club heritage on the lobby title and frame-result headings.
- **UI & Broadcast Scoreboard**: `"Segoe UI", "Helvetica Neue", Arial, sans-serif` for clean readability across desktop and mobile.
- **Numeric Scores**: `font-variant-numeric: tabular-nums` on scores, breaks, and points remaining so digits never shift horizontally during play.
- **Scale**: Fluid `clamp()` sizes so headings and controls scale cleanly across phone, tablet, and desktop without clipping at 200% zoom.

## Identity Motif & Visual Assets

- **Motif**: Broadcast scoreboard bar with brass active-turn pointer, crisp ball-value pips for the current target ball, hand-spliced snooker cue designs rendered on felt, and solid mahogany framing around the table canvas.
- **Assets (Owner Approved)**: Clean typographic title and player names on the scoreboard, plus 4 procedural canvas-rendered classic snooker cue designs (Ash & Rosewood, Ebony & Maple, Walnut Brass, Matte Carbon). No generated logo image, no AI avatars, no decorative emoji.

## Layout & Responsive Breakpoints

Three deliberate viewport states (content-driven):
1. **Desktop (> 960px)**: Horizontal lobby split; full-width broadcast scoreboard above the 2:1 snooker table with shot controls neatly arranged below in one compact dock.
2. **Tablet / Small Laptop (640px to 960px)**: Lobby stacks into balanced panels; scoreboard wraps cleanly to two compact rows; shot controls group into a two-zone dock below the table.
3. **Mobile (< 640px)**: Compact single-column lobby; streamlined scoreboard showing active turn, scores, and remaining points; touch-friendly 44px+ buttons, power slider, and spin pad directly beneath the table with zero horizontal overflow.

## Antislop Purpose Notes (R-31)

- **Dark theme**: Mirrors overhead-lit snooker hall contrast so the green baize and colored balls read accurately without screen glare.
- **Subtle radial felt lighting on canvas**: Models overhead tournament lighting on the playing surface rather than decorative page gradients.
- **Single elevation shadow on modals and table frame**: Separates the playing table and modal dialogs from the hall floor while keeping panels flat.
- **Radius hierarchy**: `4px` on score cells and badges, `6px` on inputs and buttons, `10px` on panels and table surround, `999px` only on circular ball indicators and the cue-ball spin pad.
