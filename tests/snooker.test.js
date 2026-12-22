import test from 'node:test';
import assert from 'node:assert/strict';

import { COLOR_SPECS, BALL_R } from '../shared/constants.js';
import { CUE_DESIGNS, DEFAULT_CUE_ID, sanitizeCueId, getCueDesign } from '../shared/cues.js';
import {
  createInitialBalls,
  isValidCuePlacement,
  findRespotPosition,
  stepPhysics,
  applyShot,
  simulateShot
} from '../shared/physics.js';
import {
  createFrameState,
  confirmCueBallPlacement,
  nominateColor,
  evaluateShot,
  choosePlayAgain,
  toggleFreeBall
} from '../shared/rules.js';
import { RoomManager } from '../server/rooms.js';

test('initial rack has 22 unpotted balls (1 cue, 15 reds, 6 colors)', () => {
  const balls = createInitialBalls();
  assert.equal(balls.length, 22);
  assert.equal(balls.filter((b) => b.type === 'red').length, 15);
  assert.equal(balls.filter((b) => b.id === 'cue').length, 1);
  assert.equal(balls.every((b) => !b.potted), true);
});

test('cue ball placement validates inside D and rejects outside baulk line', () => {
  const balls = createInitialBalls();
  assert.equal(isValidCuePlacement(200, 300, balls), true);
  assert.equal(isValidCuePlacement(300, 300, balls), false);
  // Overlapping brown spot is invalid
  assert.equal(isValidCuePlacement(COLOR_SPECS.brown.spot.x, COLOR_SPECS.brown.spot.y, balls), false);
});

test('topspin follow vs backspin screw changes cue ball post-impact position', () => {
  const setupTwoBalls = () => [
    { id: 'cue', type: 'cue', value: 0, x: 300, y: 300, vx: 0, vy: 0, spinX: 0, spinY: 0, potted: false },
    { id: 'red-1', type: 'red', value: 1, x: 520, y: 300, vx: 0, vy: 0, spinX: 0, spinY: 0, potted: false }
  ];

  const follow = simulateShot(setupTwoBalls(), { angle: 0, power: 0.55, spinX: 0, spinY: 0.9 });
  const screw = simulateShot(setupTwoBalls(), { angle: 0, power: 0.55, spinX: 0, spinY: -0.9 });

  const followCue = follow.balls.find((b) => b.id === 'cue');
  const screwCue = screw.balls.find((b) => b.id === 'cue');
  assert.equal(follow.events.firstHitBallId, 'red-1');
  assert.equal(screw.events.firstHitBallId, 'red-1');
  assert.ok(followCue.x > screwCue.x + 80, `Expected topspin cue (${followCue.x}) far ahead of screw (${screwCue.x})`);
});

test('color respotting uses highest available spot when own spot is occupied', () => {
  const balls = createInitialBalls();
  // Move red-1 onto yellow spot and pocket yellow
  const red1 = balls.find((b) => b.id === 'red-1');
  const yellow = balls.find((b) => b.id === 'yellow');
  const black = balls.find((b) => b.id === 'black');
  red1.x = COLOR_SPECS.yellow.spot.x;
  red1.y = COLOR_SPECS.yellow.spot.y;
  yellow.potted = true;
  // Clear black off its spot so black spot is highest open spot
  black.x = 700;
  black.y = 150;

  const spot = findRespotPosition('yellow', balls);
  assert.equal(spot.x, COLOR_SPECS.black.spot.x);
  assert.equal(spot.y, COLOR_SPECS.black.spot.y);
});

test('15-red rules: red pot transitions to color, color pot respots and returns to red', () => {
  let state = createFrameState({
    mode: 'rotation',
    players: [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' }
    ]
  });
  confirmCueBallPlacement(state);

  const afterRedBalls = state.balls.map((b) => (b.id === 'red-1' ? { ...b, potted: true } : { ...b }));
  state = evaluateShot(state, { firstHitBallId: 'red-1', pottedBallIds: ['red-1'], cushionsHit: 0 }, afterRedBalls);

  assert.equal(state.sides[0].score, 1);
  assert.equal(state.currentBreak, 1);
  assert.equal(state.turnIndex, 0);
  assert.equal(state.targetPhase, 'color');

  assert.equal(nominateColor(state, 'black'), true);
  const afterBlackBalls = state.balls.map((b) => (b.id === 'black' ? { ...b, potted: true } : { ...b }));
  state = evaluateShot(state, { firstHitBallId: 'black', pottedBallIds: ['black'], cushionsHit: 0 }, afterBlackBalls);

  assert.equal(state.sides[0].score, 8);
  assert.equal(state.currentBreak, 8);
  assert.equal(state.turnIndex, 0);
  assert.equal(state.targetPhase, 'red');
  assert.equal(state.balls.find((b) => b.id === 'black').potted, false);
});

test('foul awards penalty points, enables play again, and handles scratch ball-in-hand', () => {
  let state = createFrameState({
    mode: 'rotation',
    players: [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' }
    ]
  });
  confirmCueBallPlacement(state);

  const afterScratch = state.balls.map((b) => (b.id === 'cue' ? { ...b, potted: true } : { ...b }));
  state = evaluateShot(state, { firstHitBallId: 'black', pottedBallIds: ['cue'], cushionsHit: 1 }, afterScratch);

  assert.equal(state.sides[1].score, 7);
  assert.equal(state.turnIndex, 1);
  assert.equal(state.phase, 'placing_cue');
  assert.equal(state.canPlayAgain, true);

  assert.equal(choosePlayAgain(state), true);
  assert.equal(state.turnIndex, 0);
  assert.equal(state.canPlayAgain, false);
});

test('tied score on final black triggers respotted black sudden death', () => {
  let state = createFrameState({
    mode: 'rotation',
    players: [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' }
    ]
  });
  confirmCueBallPlacement(state);
  state.targetPhase = 'clearance';
  state.clearanceIndex = 5;
  state.sides[0].score = 40;
  state.sides[1].score = 47;

  const ballsOnlyBlack = state.balls.map((b) => ({
    ...b,
    potted: b.id !== 'cue' && b.id !== 'black'
  }));
  state.balls = ballsOnlyBlack;

  const afterBlackPot = ballsOnlyBlack.map((b) => (b.id === 'black' ? { ...b, potted: true } : { ...b }));
  state = evaluateShot(state, { firstHitBallId: 'black', pottedBallIds: ['black'], cushionsHit: 0 }, afterBlackPot);

  assert.equal(state.sides[0].score, 47);
  assert.equal(state.sides[1].score, 47);
  assert.equal(state.respottedBlack, true);
  assert.equal(state.phase, 'placing_cue');
  assert.equal(state.balls.find((b) => b.id === 'black').potted, false);
});

test('RoomManager supports 5-player Turn Rotation, spectator overflow, live rename, and rematch frame tracking', () => {
  const rm = new RoomManager();
  const { room } = rm.createRoom('s1', { name: 'P1', mode: 'rotation', maxPlayers: 5 });

  for (let i = 2; i <= 5; i++) {
    const res = rm.joinRoom(`s${i}`, { code: room.code, name: `P${i}` });
    assert.equal(res.role, 'player');
  }
  const overflow = rm.joinRoom('s6', { code: room.code, name: 'Watcher' });
  assert.equal(overflow.role, 'spectator');

  const started = rm.startMatch('s1', false);
  assert.ok(!started.error);
  assert.equal(room.game.players.length, 5);

  // Live display name change propagates to game state
  rm.updateDisplayName('s3', 'Charlie');
  assert.equal(room.game.players[2].name, 'Charlie');
  assert.equal(room.game.sides[2].name, 'Charlie');

  // Concede frame 1 so P2 wins (highest among non-conceding, index 1) and verify rematch preserves framesWon
  rm.handleConfirmCue('s1');
  rm.handleConcede('s1');
  assert.equal(room.game.phase, 'frame_over');
  const winnerIdx = room.game.winnerSideIndex;
  assert.equal(room.game.sides[winnerIdx].framesWon, 1);

  const rematch = rm.startMatch('s1', true);
  assert.ok(!rematch.error);
  assert.equal(room.game.frameNumber, 2);
  assert.equal(room.game.turnIndex, 1);
  assert.equal(room.game.sides[winnerIdx].framesWon, 1);
  assert.equal(room.game.sides[0].name, 'P1');
});

test('RoomManager supports 2v2 Teams with alternating team turns and shared team scores', () => {
  const rm = new RoomManager();
  const { room } = rm.createRoom('a1', { name: 'Ana', mode: 'teams' });
  rm.joinRoom('b1', { code: room.code, name: 'Ben' });
  rm.joinRoom('a2', { code: room.code, name: 'Carl' });

  // Should block starting with only 3 players
  assert.ok(rm.startMatch('a1').error);

  rm.joinRoom('b2', { code: room.code, name: 'Dana' });
  const started = rm.startMatch('a1');
  assert.ok(!started.error);

  assert.equal(room.game.sides.length, 2);
  assert.deepEqual(
    room.game.players.map((p) => p.team),
    [0, 1, 0, 1]
  );

  // Skip disconnected active player works cleanly
  rm.leaveRoom(room.game.players[0].id);
  const hostId = room.hostId;
  const skipped = rm.handleSkipDisconnectedTurn(hostId);
  assert.ok(!skipped.error);
  assert.equal(room.game.turnIndex, 1);
});

test('Free Ball toggle activates when snookered and scores ball-on value', () => {
  let state = createFrameState({
    mode: 'rotation',
    players: [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' }
    ]
  });
  confirmCueBallPlacement(state);
  state.freeBallAvailable = true;
  assert.equal(toggleFreeBall(state, true), true);

  const afterFreePot = state.balls.map((b) => (b.id === 'yellow' ? { ...b, potted: true } : { ...b }));
  state = evaluateShot(state, { firstHitBallId: 'yellow', pottedBallIds: ['yellow'], cushionsHit: 0 }, afterFreePot);
  assert.equal(state.sides[0].score, 1);
  assert.equal(state.targetPhase, 'color');
  assert.equal(state.balls.find((b) => b.id === 'yellow').potted, false);
});

test('cue catalog sanitizes invalid IDs and returns valid cue styles', () => {
  assert.equal(CUE_DESIGNS.length, 4);
  assert.equal(sanitizeCueId('matte-carbon'), 'matte-carbon');
  assert.equal(sanitizeCueId('non-existent'), DEFAULT_CUE_ID);
  assert.equal(getCueDesign('ebony-maple').name, 'Ebony & Maple');
});

test('stepPhysics records collision impact intensities for ball hits and cushion rebounds', () => {
  const balls = [
    { id: 'cue', type: 'cue', value: 0, x: 200, y: 300, vx: 0, vy: 0, spinX: 0, spinY: 0, potted: false },
    { id: 'red-1', type: 'red', value: 1, x: 280, y: 300, vx: 0, vy: 0, spinX: 0, spinY: 0, potted: false }
  ];
  applyShot(balls, { angle: 0, power: 0.75, spinX: 0, spinY: 0 });
  const events = { ballHits: [], cushionHits: [], pocketDrops: [], pottedBallIds: [], cushionsHit: 0, firstHitBallId: null };
  for (let i = 0; i < 600; i++) {
    stepPhysics(balls, 1 / 120, events);
  }
  assert.ok(events.ballHits.length > 0, 'Expected ball impact intensity recorded');
  assert.ok(events.cushionHits.length > 0, 'Expected cushion impact intensity recorded');
});

test('RoomManager syncs player cue selection, enforces create rate limit, and prunes idle rooms', () => {
  const rm = new RoomManager({ maxCreatesPerWindow: 2, rateWindowMs: 60000 });
  const r1 = rm.createRoom('u1', { name: 'Host', mode: 'rotation', cueId: 'walnut-brass' });
  assert.equal(r1.room.seats[0].cueId, 'walnut-brass');

  rm.joinRoom('u2', { code: r1.room.code, name: 'Guest', cueId: 'matte-carbon' });
  rm.startMatch('u1');
  assert.equal(r1.room.game.players[0].cueId, 'walnut-brass');
  assert.equal(r1.room.game.players[1].cueId, 'matte-carbon');

  rm.updateCueDesign('u1', 'ebony-maple');
  assert.equal(r1.room.game.players[0].cueId, 'ebony-maple');

  rm.handleConfirmCue('u1');
  const shotRes = rm.handleShoot('u1', { angle: 0, power: 0.45, spinX: 0, spinY: 0 });
  assert.equal(shotRes.shotPayload.cueId, 'ebony-maple');

  // Rate limit allows 2nd create, blocks 3rd within window
  const r2 = rm.createRoom('u1', { name: 'Host' });
  assert.ok(!r2.error);
  const r3 = rm.createRoom('u1', { name: 'Host' });
  assert.ok(r3.error);

  // Idle room cleanup removes stale rooms
  r2.room.lastActivityAt = Date.now() - 3 * 60 * 60 * 1000;
  const pruned = rm.pruneIdleRooms(2 * 60 * 60 * 1000);
  assert.ok(pruned >= 1);
});
