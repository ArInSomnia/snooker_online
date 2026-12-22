import { COLOR_SPECS, CLEARANCE_ORDER, RED_HEX, PHYSICS_DT } from '/shared/constants.js';
import { CUE_DESIGNS, DEFAULT_CUE_ID, getCueDesign, sanitizeCueId } from '/shared/cues.js';
import { cloneBalls, applyShot, stepPhysics, areBallsMoving, simulateShot } from '/shared/physics.js';
import {
  createFrameState,
  placeCueBall,
  confirmCueBallPlacement,
  nominateColor,
  toggleFreeBall,
  evaluateShot,
  getLegalTargetIds,
  getTargetLabel
} from '/shared/rules.js';
import { SoundEngine } from './audio.js';
import { TableRenderer, renderCuePreview } from './renderer.js';
import { ShotControls } from './controls.js';

const NAME_STORAGE_KEY = 'snooker_online_display_name';
const CUE_STORAGE_KEY = 'snooker_online_cue_id';
const PLAYER_ID_SESSION_KEY = 'snooker_online_player_id';
const STRIKE_ANIM_MS = 180;
const SHOT_ACK_TIMEOUT_MS = 8000;

const socket = window.io({
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000
});
const sound = new SoundEngine();

const els = {
  connectionStatus: document.getElementById('connection-status'),
  brandHomeLink: document.getElementById('brand-home-link'),
  headerPlayerName: document.getElementById('header-player-name'),
  openRenameBtn: document.getElementById('open-rename-btn'),
  soundMuteBtn: document.getElementById('sound-mute-btn'),
  soundVolumeSlider: document.getElementById('sound-volume-slider'),
  openCueBtn: document.getElementById('open-cue-btn'),
  openRulesBtn: document.getElementById('open-rules-btn'),
  globalAlert: document.getElementById('global-alert'),
  globalAlertText: document.getElementById('global-alert-text'),
  dismissAlertBtn: document.getElementById('dismiss-alert-btn'),

  viewLobby: document.getElementById('view-lobby'),
  viewWaiting: document.getElementById('view-waiting'),
  viewGame: document.getElementById('view-game'),

  lobbyNameForm: document.getElementById('lobby-name-form'),
  lobbyNameInput: document.getElementById('lobby-name-input'),
  lobbyCueName: document.getElementById('lobby-cue-name'),
  lobbyCueBtn: document.getElementById('lobby-cue-btn'),
  createRoomForm: document.getElementById('create-room-form'),
  createModeSelect: document.getElementById('create-mode-select'),
  createMaxGroup: document.getElementById('create-max-players-group'),
  createMaxSelect: document.getElementById('create-max-players'),
  createRoomSubmit: document.getElementById('create-room-submit'),
  joinRoomForm: document.getElementById('join-room-form'),
  joinCodeInput: document.getElementById('join-code-input'),
  joinRoomSubmit: document.getElementById('join-room-submit'),
  startPracticeBtn: document.getElementById('start-practice-btn'),

  waitingRoomCode: document.getElementById('waiting-room-code'),
  waitingModeSummary: document.getElementById('waiting-mode-summary'),
  copyInviteBtn: document.getElementById('copy-invite-btn'),
  leaveWaitingBtn: document.getElementById('leave-waiting-btn'),
  seatCount: document.getElementById('seat-count'),
  seatCapacity: document.getElementById('seat-capacity'),
  toggleSeatBtn: document.getElementById('toggle-seat-btn'),
  waitingSeatsList: document.getElementById('waiting-seats-list'),
  waitingEmptyHint: document.getElementById('waiting-empty-hint'),
  waitingSpectatorsList: document.getElementById('waiting-spectators-list'),
  waitingNoSpectators: document.getElementById('waiting-no-spectators'),
  hostPermissionNote: document.getElementById('host-permission-note'),
  waitingModeSelect: document.getElementById('waiting-mode-select'),
  waitingMaxGroup: document.getElementById('waiting-max-group'),
  waitingMaxSelect: document.getElementById('waiting-max-select'),
  waitingValidation: document.getElementById('waiting-validation'),
  startMatchBtn: document.getElementById('start-match-btn'),

  gameRoomBadge: document.getElementById('game-room-badge'),
  gameFrameLabel: document.getElementById('game-frame-label'),
  targetBallPip: document.getElementById('target-ball-pip'),
  targetBallText: document.getElementById('target-ball-text'),
  currentBreakValue: document.getElementById('current-break-value'),
  pointsRemainingValue: document.getElementById('points-remaining-value'),
  gameCopyLinkBtn: document.getElementById('game-copy-link-btn'),
  practiceRerackBtn: document.getElementById('practice-rerack-btn'),
  gameLeaveBtn: document.getElementById('game-leave-btn'),
  scoreboardSides: document.getElementById('scoreboard-sides'),
  eventTicker: document.getElementById('event-ticker'),

  canvas: document.getElementById('snooker-canvas'),
  frameOverPanel: document.getElementById('frame-over-panel'),
  frameOverTitle: document.getElementById('frame-over-title'),
  frameOverSummary: document.getElementById('frame-over-summary'),
  frameOverHighBreak: document.getElementById('frame-over-high-break'),
  rematchBtn: document.getElementById('rematch-btn'),
  backToRoomLobbyBtn: document.getElementById('back-to-room-lobby-btn'),

  placementControls: document.getElementById('placement-controls'),
  confirmCueBtn: document.getElementById('confirm-cue-btn'),
  aimingControls: document.getElementById('aiming-controls'),
  powerSlider: document.getElementById('power-slider'),
  powerPercent: document.getElementById('power-percent'),
  shootBtn: document.getElementById('shoot-btn'),
  fineAimBtn: document.getElementById('fine-aim-btn'),
  nominationBar: document.getElementById('nomination-bar'),
  colorNominationChips: document.getElementById('color-nomination-chips'),
  foulOptionsBar: document.getElementById('foul-options-bar'),
  playAgainBtn: document.getElementById('play-again-btn'),
  freeBallBtn: document.getElementById('free-ball-btn'),
  concedeBtn: document.getElementById('concede-btn'),
  skipDisconnectedBtn: document.getElementById('skip-disconnected-btn'),
  spectatorNote: document.getElementById('spectator-note'),
  turnWaitNote: document.getElementById('turn-wait-note'),

  spinPad: document.getElementById('spin-pad'),
  spinDot: document.getElementById('spin-dot'),
  spinReadout: document.getElementById('spin-readout'),
  resetSpinBtn: document.getElementById('reset-spin-btn'),

  renameDialog: document.getElementById('rename-dialog'),
  renameDialogForm: document.getElementById('rename-dialog-form'),
  dialogNameInput: document.getElementById('dialog-name-input'),
  cueDialog: document.getElementById('cue-dialog'),
  cueOptionsGrid: document.getElementById('cue-options-grid'),
  rulesDialog: document.getElementById('rules-dialog')
};

const appState = {
  connected: false,
  myPlayerId: loadOrCreatePlayerId(),
  displayName: loadSavedName(),
  cueId: loadSavedCue(),
  mode: 'lobby', // 'lobby' | 'room' | 'practice'
  room: null,
  practiceGame: null,
  animating: false,
  shotPending: false,
  shotTimeoutId: null,
  animBalls: null,
  strikeAnim: null,
  pendingResultRoom: null,
  pendingPracticeResult: null,
  animLastTs: 0,
  animAccumulator: 0,
  animSteps: 0,
  pendingAutoJoinCode: null,
  hasConnectionAlert: false
};

// Persists player identity across mobile sleep/reconnects and refreshes while keeping tabs distinct.
function loadOrCreatePlayerId() {
  try {
    const existing = sessionStorage.getItem(PLAYER_ID_SESSION_KEY);
    if (existing && existing.length >= 6) return existing;
    const created = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(PLAYER_ID_SESSION_KEY, created);
    return created;
  } catch {
    return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function loadSavedName() {
  try {
    const saved = localStorage.getItem(NAME_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 20);
  } catch {
    // Ignore storage restriction errors in private browsing modes.
  }
  return `Player ${Math.floor(10 + Math.random() * 89)}`;
}

function loadSavedCue() {
  try {
    const saved = localStorage.getItem(CUE_STORAGE_KEY);
    if (saved) return sanitizeCueId(saved);
  } catch {
    // Ignore storage errors.
  }
  return DEFAULT_CUE_ID;
}

function saveDisplayName(rawName) {
  const cleaned = String(rawName || '').replace(/\s+/g, ' ').trim().slice(0, 20);
  if (!cleaned) return appState.displayName;
  appState.displayName = cleaned;
  try {
    localStorage.setItem(NAME_STORAGE_KEY, cleaned);
  } catch {
    // Storage write is optional.
  }
  syncNameDisplays();
  return cleaned;
}

function saveCueId(rawCueId) {
  const validId = sanitizeCueId(rawCueId);
  appState.cueId = validId;
  try {
    localStorage.setItem(CUE_STORAGE_KEY, validId);
  } catch {
    // Storage write is optional.
  }
  syncCueDisplays();
  return validId;
}

function syncNameDisplays() {
  els.headerPlayerName.textContent = appState.displayName;
  els.lobbyNameInput.value = appState.displayName;
  els.dialogNameInput.value = appState.displayName;
}

function syncCueDisplays() {
  const cue = getCueDesign(appState.cueId);
  els.lobbyCueName.textContent = cue.name;
  renderCueOptions();
}

function syncAudioControls() {
  els.soundMuteBtn.setAttribute('aria-pressed', String(sound.muted));
  els.soundMuteBtn.textContent = sound.muted ? 'Sound: Muted' : 'Sound: On';
  els.soundVolumeSlider.value = String(Math.round(sound.volume * 100));
  els.soundVolumeSlider.disabled = sound.muted;
}

function clearShotPending() {
  appState.shotPending = false;
  if (appState.shotTimeoutId !== null) {
    clearTimeout(appState.shotTimeoutId);
    appState.shotTimeoutId = null;
  }
}

function renderCueOptions() {
  els.cueOptionsGrid.innerHTML = '';
  for (const cue of CUE_DESIGNS) {
    const isSelected = cue.id === appState.cueId;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cue-option-card';
    btn.setAttribute('aria-pressed', String(isSelected));

    const head = document.createElement('div');
    head.className = 'cue-option-head';

    const title = document.createElement('span');
    title.className = 'cue-option-title';
    title.textContent = cue.name;
    head.appendChild(title);

    if (isSelected) {
      const badge = document.createElement('span');
      badge.className = 'cue-option-state';
      badge.textContent = 'Selected';
      head.appendChild(badge);
    }

    const sub = document.createElement('span');
    sub.className = 'cue-option-sub';
    sub.textContent = cue.subtitle;

    const previewCanvas = document.createElement('canvas');
    previewCanvas.className = 'cue-preview-canvas';
    previewCanvas.width = 360;
    previewCanvas.height = 44;
    previewCanvas.setAttribute('aria-hidden', 'true');
    renderCuePreview(previewCanvas, cue.id);

    btn.append(head, sub, previewCanvas);
    btn.addEventListener('click', () => selectCueDesign(cue.id));
    els.cueOptionsGrid.appendChild(btn);
  }
}

function selectCueDesign(cueId) {
  const validId = saveCueId(cueId);
  const cue = getCueDesign(validId);

  if (appState.mode === 'practice' && appState.practiceGame) {
    appState.practiceGame.players[0].cueId = validId;
  } else if (appState.mode === 'room') {
    socket.emit('player:setCue', { cueId: validId }, (res) => {
      if (res && !res.ok && res.error) showAlert(res.error);
    });
  }
  showAlert(`Cue switched to ${cue.name}.`, 'success');
}

function showAlert(message, kind = 'error', { isConnectionAlert = false } = {}) {
  appState.hasConnectionAlert = isConnectionAlert;
  els.globalAlertText.textContent = message;
  els.globalAlert.classList.remove('hidden', 'success');
  if (kind === 'success') els.globalAlert.classList.add('success');
}

function clearAlert() {
  appState.hasConnectionAlert = false;
  els.globalAlert.classList.add('hidden');
}

function getActiveGame() {
  if (appState.mode === 'practice') return appState.practiceGame;
  if (appState.mode === 'room' && appState.room?.status === 'playing') return appState.room.game;
  return null;
}

function getActiveShooterCueId(game) {
  if (!game) return appState.cueId;
  const shooter = game.players[game.turnIndex];
  return sanitizeCueId(shooter?.cueId || appState.cueId);
}

function isMyTurnNow() {
  const game = getActiveGame();
  if (!game || game.phase === 'frame_over') return false;
  if (appState.mode === 'practice') return true;
  if (!appState.connected) return false;
  const shooter = game.players[game.turnIndex];
  return Boolean(shooter && shooter.id === appState.myPlayerId);
}

function getDisplayBalls() {
  if (appState.animating && appState.animBalls) return appState.animBalls;
  const game = getActiveGame();
  return game ? game.balls : [];
}

const renderer = new TableRenderer(els.canvas);
const controls = new ShotControls({
  canvas: els.canvas,
  renderer,
  powerSlider: els.powerSlider,
  powerPercent: els.powerPercent,
  shootBtn: els.shootBtn,
  fineAimBtn: els.fineAimBtn,
  confirmCueBtn: els.confirmCueBtn,
  spinPad: els.spinPad,
  spinDot: els.spinDot,
  spinReadout: els.spinReadout,
  resetSpinBtn: els.resetSpinBtn,
  getState: () => ({
    game: getActiveGame(),
    balls: getDisplayBalls(),
    isMyTurn: isMyTurnNow(),
    isAnimating: appState.animating,
    shotPending: appState.shotPending
  }),
  onAimChange: (aim) => {
    if (appState.mode === 'room' && isMyTurnNow() && !appState.animating && !appState.shotPending) {
      socket.emit('aim:update', aim);
    }
  },
  onPlaceCue: (x, y) => {
    if (appState.mode === 'practice' && appState.practiceGame) {
      placeCueBall(appState.practiceGame, x, y);
      return;
    }
    if (appState.mode === 'room' && appState.connected) {
      socket.emit('game:placeCue', { x, y }, (res) => {
        if (res && !res.ok && res.error) showAlert(res.error);
      });
    }
  },
  onConfirmCue: () => {
    if (appState.mode === 'practice' && appState.practiceGame) {
      confirmCueBallPlacement(appState.practiceGame);
      controls.pointTowardDefaultTarget(appState.practiceGame.balls, getLegalTargetIds(appState.practiceGame));
      renderUI();
      return;
    }
    if (appState.mode === 'room') {
      if (!appState.connected) {
        showAlert('Reconnecting to server. Try confirming again in a moment.', 'error', { isConnectionAlert: true });
        return;
      }
      socket.emit('game:confirmCue', {}, (res) => {
        if (res && !res.ok && res.error) showAlert(res.error);
      });
    }
  },
  onShoot: (shot) => {
    clearAlert();
    if (appState.mode === 'practice' && appState.practiceGame) {
      const preBalls = cloneBalls(appState.practiceGame.balls);
      const sim = simulateShot(preBalls, shot);
      const nextState = evaluateShot(appState.practiceGame, sim.events, sim.balls);
      startShotAnimation(preBalls, sim.shot, null, nextState, appState.cueId);
      return;
    }
    if (appState.mode === 'room') {
      if (!appState.connected) {
        showAlert('Reconnecting to server. Try taking your shot again in a moment.', 'error', { isConnectionAlert: true });
        return;
      }
      if (appState.shotPending) return;
      appState.shotPending = true;
      renderUI();

      appState.shotTimeoutId = setTimeout(() => {
        if (appState.shotPending && !appState.animating) {
          clearShotPending();
          renderUI();
          showAlert('Shot timed out waiting for server response. Try taking your shot again.');
        }
      }, SHOT_ACK_TIMEOUT_MS);

      socket.emit('game:shoot', shot, (res) => {
        if (res && !res.ok) {
          clearShotPending();
          renderUI();
          showAlert(res.error || 'Shot could not be played.');
        }
      });
    }
  }
});

function startShotAnimation(preBalls, shot, resultRoom, practiceNextState, shooterCueId) {
  clearShotPending();
  const preCue = preBalls.find((b) => b.id === 'cue');
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  appState.animating = true;
  appState.animBalls = cloneBalls(preBalls);
  applyShot(appState.animBalls, shot);
  appState.pendingResultRoom = resultRoom;
  appState.pendingPracticeResult = practiceNextState;
  appState.animLastTs = performance.now();
  appState.animAccumulator = 0;
  appState.animSteps = 0;
  appState.strikeAnim = preCue && !reducedMotion
    ? {
        originX: preCue.x,
        originY: preCue.y,
        aim: { ...shot },
        cueId: sanitizeCueId(shooterCueId || appState.cueId),
        startedAt: appState.animLastTs,
        progress: 0
      }
    : null;

  sound.playCueStrike(shot.power);
  renderUI();
}

function finishShotAnimation() {
  clearShotPending();
  appState.animating = false;
  appState.animBalls = null;
  appState.strikeAnim = null;

  if (appState.pendingResultRoom) {
    appState.room = appState.pendingResultRoom;
    appState.pendingResultRoom = null;
  }
  if (appState.pendingPracticeResult) {
    appState.practiceGame = appState.pendingPracticeResult;
    appState.pendingPracticeResult = null;
  }

  const game = getActiveGame();
  if (game) {
    if (game.phase === 'frame_over') {
      sound.playFrameWin();
    } else if (game.lastEvent?.type === 'foul') {
      sound.playFoul();
    }
    if (isMyTurnNow() && game.phase === 'aiming') {
      controls.pointTowardDefaultTarget(game.balls, getLegalTargetIds(game));
    }
  }
  controls.resetSpin();
  renderUI();
}

function animationLoop(ts) {
  if (appState.animating && appState.animBalls) {
    const elapsedSec = Math.min(0.05, Math.max(0, (ts - appState.animLastTs) / 1000));
    appState.animLastTs = ts;
    appState.animAccumulator += elapsedSec;

    if (appState.strikeAnim) {
      appState.strikeAnim.progress = Math.min(1, Math.max(0, (ts - appState.strikeAnim.startedAt) / STRIKE_ANIM_MS));
    }

    const frameAudio = { ballHits: [], cushionHits: [], pocketDrops: [] };

    while (appState.animAccumulator >= PHYSICS_DT) {
      stepPhysics(appState.animBalls, PHYSICS_DT, frameAudio);
      appState.animAccumulator -= PHYSICS_DT;
      appState.animSteps++;
      if (!areBallsMoving(appState.animBalls) || appState.animSteps >= 3600) {
        finishShotAnimation();
        break;
      }
    }

    if (frameAudio.ballHits.length > 0) {
      sound.playBallHit(Math.max(...frameAudio.ballHits));
    }
    if (frameAudio.cushionHits.length > 0) {
      sound.playCushionHit(Math.max(...frameAudio.cushionHits));
    }
    if (frameAudio.pocketDrops.length > 0) {
      sound.playPocketDrop(Math.max(...frameAudio.pocketDrops));
    }
  }

  const game = getActiveGame();
  if (game) {
    renderer.render({
      balls: getDisplayBalls(),
      game,
      aim: controls.getAim(),
      isMyTurn: isMyTurnNow(),
      isAnimating: appState.animating,
      legalTargetIds: getLegalTargetIds(game),
      cueId: getActiveShooterCueId(game),
      strikeAnim: appState.strikeAnim
    });
  }

  requestAnimationFrame(animationLoop);
}

function updateUrlRoomParam(code) {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  window.history.replaceState({}, '', url);
}

function getTargetPipColor(game) {
  if (!game || game.phase === 'frame_over') return '#77827b';
  if (game.respottedBlack) return COLOR_SPECS.black.hex;
  if (game.freeBallActive) return '#dfb14b';
  if (game.targetPhase === 'red') return RED_HEX;
  if (game.targetPhase === 'color') {
    if (game.nominatedColor && COLOR_SPECS[game.nominatedColor]) {
      return COLOR_SPECS[game.nominatedColor].hex;
    }
    return '#dfb14b';
  }
  const colorId = CLEARANCE_ORDER[game.clearanceIndex];
  return COLOR_SPECS[colorId]?.hex || '#dfb14b';
}

function renderWaitingRoom() {
  const room = appState.room;
  if (!room) return;

  const isHost = room.hostId === appState.myPlayerId;
  els.waitingRoomCode.textContent = room.code;
  els.waitingModeSummary.textContent = room.mode === 'teams'
    ? '2v2 Teams (4 players: Team A vs Team B)'
    : `Turn Rotation (2 to ${room.maxPlayers} players, individual scores)`;

  els.seatCount.textContent = String(room.seats.length);
  els.seatCapacity.textContent = String(room.capacity);

  const amSeated = room.seats.some((s) => s.id === appState.myPlayerId);
  els.toggleSeatBtn.textContent = amSeated ? 'Move to Spectators' : 'Take Open Seat';
  els.toggleSeatBtn.disabled = amSeated ? room.seats.length <= 1 : room.seats.length >= room.capacity;

  els.waitingSeatsList.innerHTML = '';
  room.seats.forEach((seat, idx) => {
    const li = document.createElement('li');
    li.className = 'roster-item';

    const left = document.createElement('div');
    left.className = 'roster-name-col';

    const num = document.createElement('span');
    num.className = 'seat-number';
    num.textContent = `Seat ${idx + 1}`;
    left.appendChild(num);

    const nameEl = document.createElement('strong');
    nameEl.textContent = seat.id === appState.myPlayerId ? `${seat.name} (You)` : seat.name;
    left.appendChild(nameEl);

    const cueLabel = document.createElement('span');
    cueLabel.className = 'seat-number';
    cueLabel.textContent = `Cue: ${getCueDesign(seat.cueId).name}`;
    left.appendChild(cueLabel);

    if (seat.id === room.hostId) {
      const hostTag = document.createElement('span');
      hostTag.className = 'role-tag host';
      hostTag.textContent = 'Host';
      left.appendChild(hostTag);
    }

    if (!seat.connected) {
      const dcTag = document.createElement('span');
      dcTag.className = 'role-tag';
      dcTag.textContent = 'Reconnecting';
      left.appendChild(dcTag);
    }

    if (room.mode === 'teams') {
      const teamTag = document.createElement('span');
      teamTag.className = `role-tag ${seat.team === 0 ? 'team-a' : 'team-b'}`;
      teamTag.textContent = seat.team === 0 ? 'Team A' : 'Team B';
      left.appendChild(teamTag);
    }

    li.appendChild(left);

    const actions = document.createElement('div');
    actions.className = 'team-controls';

    if (room.mode === 'teams' && (isHost || seat.id === appState.myPlayerId)) {
      const btnA = document.createElement('button');
      btnA.type = 'button';
      btnA.className = 'btn btn-secondary btn-compact';
      btnA.textContent = 'Team A';
      btnA.setAttribute('aria-pressed', String(seat.team === 0));
      btnA.addEventListener('click', () => {
        socket.emit('room:setTeam', { targetPlayerId: seat.id, team: 0 }, (res) => {
          if (res && !res.ok && res.error) showAlert(res.error);
        });
      });

      const btnB = document.createElement('button');
      btnB.type = 'button';
      btnB.className = 'btn btn-secondary btn-compact';
      btnB.textContent = 'Team B';
      btnB.setAttribute('aria-pressed', String(seat.team === 1));
      btnB.addEventListener('click', () => {
        socket.emit('room:setTeam', { targetPlayerId: seat.id, team: 1 }, (res) => {
          if (res && !res.ok && res.error) showAlert(res.error);
        });
      });

      actions.append(btnA, btnB);
    }

    if (isHost && !seat.connected) {
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-secondary btn-compact';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => {
        socket.emit('room:removeSeat', { targetPlayerId: seat.id }, (res) => {
          if (res && !res.ok && res.error) showAlert(res.error);
        });
      });
      actions.appendChild(removeBtn);
    }

    if (actions.childNodes.length > 0) {
      li.appendChild(actions);
    }

    els.waitingSeatsList.appendChild(li);
  });

  const connectedSeats = room.seats.filter((s) => s.connected);
  els.waitingEmptyHint.classList.toggle('hidden', connectedSeats.length >= 2);

  els.waitingSpectatorsList.innerHTML = '';
  room.spectators.forEach((spec) => {
    const li = document.createElement('li');
    li.className = 'roster-item';
    li.textContent = spec.id === appState.myPlayerId ? `${spec.name} (You)` : spec.name;
    els.waitingSpectatorsList.appendChild(li);
  });
  els.waitingNoSpectators.classList.toggle('hidden', room.spectators.length > 0);

  els.waitingModeSelect.value = room.mode;
  els.waitingModeSelect.disabled = !isHost;
  els.waitingMaxSelect.value = String(room.maxPlayers);
  els.waitingMaxSelect.disabled = !isHost;
  els.waitingMaxGroup.classList.toggle('hidden', room.mode === 'teams');
  els.hostPermissionNote.textContent = isHost
    ? 'You are the room host. Pick the format and start when everyone is seated.'
    : 'Waiting for the room host to confirm match settings and start the frame.';

  let canStart = false;
  let statusMessage = '';
  if (room.mode === 'teams') {
    const teamA = connectedSeats.filter((s) => s.team === 0).length;
    const teamB = connectedSeats.filter((s) => s.team === 1).length;
    if (teamA === 2 && teamB === 2) {
      canStart = true;
      statusMessage = 'Ready for 2v2 Teams: 2 players on Team A and 2 players on Team B.';
    } else {
      statusMessage = `Need 2 players on Team A (${teamA}/2) and 2 on Team B (${teamB}/2) to start 2v2.`;
    }
  } else if (connectedSeats.length >= 2) {
    canStart = true;
    statusMessage = `Ready to start Turn Rotation with ${connectedSeats.length} players.`;
  } else {
    statusMessage = 'Need at least 2 seated players to start Turn Rotation.';
  }

  els.waitingValidation.textContent = statusMessage;
  els.waitingValidation.classList.toggle('ready', canStart);
  els.startMatchBtn.disabled = !isHost || !canStart;
}

function renderGameView() {
  const game = getActiveGame();
  if (!game) return;

  const isPractice = appState.mode === 'practice';
  const room = appState.room;
  const isHost = !isPractice && room?.hostId === appState.myPlayerId;
  const amSeated = isPractice || room?.seats.some((s) => s.id === appState.myPlayerId);
  const myTurn = isMyTurnNow();
  const activeShooter = game.players[game.turnIndex];

  els.gameRoomBadge.textContent = isPractice
    ? 'Solo Practice'
    : `Room ${room.code} (${room.mode === 'teams' ? '2v2 Teams' : 'Turn Rotation'})`;
  els.gameFrameLabel.textContent = `Frame ${game.frameNumber}`;
  els.targetBallText.textContent = getTargetLabel(game);
  els.targetBallPip.style.backgroundColor = getTargetPipColor(game);
  els.currentBreakValue.textContent = String(game.currentBreak);
  els.pointsRemainingValue.textContent = String(game.pointsRemaining);

  els.gameCopyLinkBtn.classList.toggle('hidden', isPractice);
  els.practiceRerackBtn.classList.toggle('hidden', !isPractice);

  els.scoreboardSides.innerHTML = '';
  const activeSideIndex = activeShooter ? activeShooter.team : 0;

  game.sides.forEach((side) => {
    const cell = document.createElement('div');
    const isActiveSide = game.phase !== 'frame_over' && side.index === activeSideIndex;
    cell.className = `score-cell${isActiveSide ? ' active-turn' : ''}`;

    const info = document.createElement('div');
    info.className = 'score-side-info';

    const titleRow = document.createElement('div');
    titleRow.className = 'score-side-name';

    if (isActiveSide) {
      const flag = document.createElement('span');
      flag.className = 'turn-flag';
      flag.textContent = 'At Table';
      titleRow.appendChild(flag);
    }

    const nameSpan = document.createElement('span');
    nameSpan.textContent = side.name;
    titleRow.appendChild(nameSpan);
    info.appendChild(titleRow);

    if (game.mode === 'teams') {
      const sub = document.createElement('div');
      sub.className = 'score-side-sub';
      sub.textContent = isActiveSide && activeShooter
        ? `Shooting: ${activeShooter.name} (${side.playerNames.join(', ')})`
        : side.playerNames.join(', ');
      info.appendChild(sub);
    }

    const nums = document.createElement('div');
    nums.className = 'score-numbers tabular';

    if (game.sides.length > 1) {
      const frames = document.createElement('span');
      frames.className = 'frames-won';
      frames.textContent = `(${side.framesWon})`;
      frames.title = 'Frames won';
      nums.appendChild(frames);
    }

    const pts = document.createElement('span');
    pts.className = 'points-total';
    pts.textContent = String(side.score);
    nums.appendChild(pts);

    cell.append(info, nums);
    els.scoreboardSides.appendChild(cell);
  });

  els.eventTicker.textContent = game.lastEvent?.text || '';
  els.eventTicker.className = `event-ticker ${game.lastEvent?.type || 'info'}`;

  const isOver = game.phase === 'frame_over' && !appState.animating;
  els.frameOverPanel.classList.toggle('hidden', !isOver);
  if (isOver) {
    const winner = game.sides[game.winnerSideIndex];
    els.frameOverTitle.textContent = winner ? `${winner.name} Wins Frame ${game.frameNumber}` : 'Frame Complete';
    els.frameOverSummary.textContent = game.sides.map((s) => `${s.name}: ${s.score}`).join(' | ');
    els.frameOverHighBreak.textContent = game.highestBreak.points > 0
      ? `Highest break this frame: ${game.highestBreak.points} by ${game.highestBreak.playerName}`
      : 'No scoring break recorded in this frame.';
    els.rematchBtn.textContent = isPractice ? 'New Practice Frame' : 'Play Next Frame';
    els.rematchBtn.disabled = !isPractice && !isHost;
    els.backToRoomLobbyBtn.classList.toggle('hidden', isPractice || !isHost);
  }

  const canPlace = myTurn && game.phase === 'placing_cue' && !appState.animating;
  const canAim = myTurn && game.phase === 'aiming' && !appState.animating && !appState.shotPending;

  els.placementControls.classList.toggle('hidden', !canPlace);
  els.aimingControls.classList.toggle('hidden', canPlace || isOver);
  els.shootBtn.disabled = !canAim;
  els.powerSlider.disabled = !canAim;
  els.fineAimBtn.disabled = !canAim;
  els.resetSpinBtn.disabled = !canAim;

  if (!isPractice && !appState.connected) {
    els.shootBtn.textContent = 'Reconnecting...';
  } else if (appState.animating || appState.shotPending) {
    els.shootBtn.textContent = 'Shooting...';
  } else if (!amSeated) {
    els.shootBtn.textContent = 'Spectating';
  } else if (!myTurn) {
    els.shootBtn.textContent = 'Wait for Turn';
  } else {
    els.shootBtn.textContent = 'Take Shot';
  }

  const showNomination = canAim && game.targetPhase === 'color' && !game.freeBallActive;
  els.nominationBar.classList.toggle('hidden', !showNomination);
  if (showNomination) {
    els.colorNominationChips.innerHTML = '';
    const autoBtn = document.createElement('button');
    autoBtn.type = 'button';
    autoBtn.className = 'color-chip';
    autoBtn.textContent = 'Any Color';
    autoBtn.setAttribute('aria-pressed', String(game.nominatedColor === null));
    autoBtn.addEventListener('click', () => setNomination(null));
    els.colorNominationChips.appendChild(autoBtn);

    for (const colorId of CLEARANCE_ORDER) {
      const ball = game.balls.find((b) => b.id === colorId);
      if (!ball || ball.potted) continue;
      const spec = COLOR_SPECS[colorId];
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'color-chip';
      chip.setAttribute('aria-pressed', String(game.nominatedColor === colorId));

      const pip = document.createElement('span');
      pip.className = 'ball-pip';
      pip.style.backgroundColor = spec.hex;
      pip.setAttribute('aria-hidden', 'true');

      const txt = document.createElement('span');
      txt.textContent = `${spec.label} (${spec.value})`;

      chip.append(pip, txt);
      chip.addEventListener('click', () => setNomination(colorId));
      els.colorNominationChips.appendChild(chip);
    }
  }

  const showPlayAgain = myTurn && game.canPlayAgain && !appState.animating && !appState.shotPending && !isOver;
  const showFreeBall = canAim && game.freeBallAvailable;
  els.foulOptionsBar.classList.toggle('hidden', !showPlayAgain && !showFreeBall);
  els.playAgainBtn.classList.toggle('hidden', !showPlayAgain);
  els.freeBallBtn.classList.toggle('hidden', !showFreeBall);
  els.freeBallBtn.setAttribute('aria-pressed', String(Boolean(game.freeBallActive)));
  els.freeBallBtn.textContent = game.freeBallActive ? 'Free Ball: Active' : 'Nominate Free Ball';

  const activeSeat = !isPractice && room ? room.seats.find((s) => s.id === activeShooter?.id) : null;
  const activeDisconnected = Boolean(activeSeat && !activeSeat.connected);
  els.skipDisconnectedBtn.classList.toggle('hidden', !isHost || !activeDisconnected || isOver);
  els.concedeBtn.classList.toggle('hidden', isPractice || !myTurn || isOver || appState.animating || appState.shotPending);
  els.spectatorNote.classList.toggle('hidden', amSeated);
  els.turnWaitNote.classList.toggle('hidden', !amSeated || myTurn || isOver || appState.animating);
  if (!els.turnWaitNote.classList.contains('hidden')) {
    if (!appState.connected && !isPractice) {
      els.turnWaitNote.textContent = 'Reconnecting to the room...';
    } else if (activeShooter) {
      els.turnWaitNote.textContent = `Waiting for ${activeShooter.name} to play.`;
    }
  }
}

function setNomination(colorId) {
  if (appState.mode === 'practice' && appState.practiceGame) {
    nominateColor(appState.practiceGame, colorId);
    renderUI();
    return;
  }
  socket.emit('game:nominateColor', { colorId }, (res) => {
    if (res && !res.ok && res.error) showAlert(res.error);
  });
}

function renderUI() {
  const showLobby = appState.mode === 'lobby';
  const showWaiting = appState.mode === 'room' && appState.room?.status === 'waiting';
  const showGame = appState.mode === 'practice' || (appState.mode === 'room' && appState.room?.status === 'playing');

  els.viewLobby.classList.toggle('hidden', !showLobby);
  els.viewWaiting.classList.toggle('hidden', !showWaiting);
  els.viewGame.classList.toggle('hidden', !showGame);

  if (showWaiting) renderWaitingRoom();
  if (showGame) renderGameView();
}

function copyInviteLink() {
  if (!appState.room) return;
  const url = new URL(window.location.href);
  url.searchParams.set('room', appState.room.code);
  const link = url.toString();

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(link)
      .then(() => showAlert(`Invite link copied for room ${appState.room.code}.`, 'success'))
      .catch(() => showAlert(`Share this room code with your friends: ${appState.room.code}`, 'success'));
  } else {
    showAlert(`Share this room code with your friends: ${appState.room.code}`, 'success');
  }
}

function leaveCurrentTable() {
  clearAlert();
  clearShotPending();
  appState.animating = false;
  appState.animBalls = null;
  appState.strikeAnim = null;
  appState.pendingResultRoom = null;
  appState.pendingPracticeResult = null;

  if (appState.mode === 'room') {
    socket.emit('room:leave', {}, () => {});
  }

  appState.mode = 'lobby';
  appState.room = null;
  appState.practiceGame = null;
  updateUrlRoomParam(null);
  renderUI();
}

function startSoloPractice(nextFrame = false) {
  clearAlert();
  clearShotPending();
  if (appState.mode === 'room') {
    socket.emit('room:leave', {}, () => {});
    appState.room = null;
  }
  const prevFrames = nextFrame && appState.practiceGame ? [appState.practiceGame.sides[0].framesWon] : null;
  const frameNumber = nextFrame && appState.practiceGame ? appState.practiceGame.frameNumber + 1 : 1;

  appState.mode = 'practice';
  appState.animating = false;
  appState.animBalls = null;
  appState.strikeAnim = null;
  appState.practiceGame = createFrameState({
    mode: 'practice',
    players: [{ id: appState.myPlayerId, name: appState.displayName, team: 0, cueId: appState.cueId }],
    previousFrames: prevFrames,
    frameNumber
  });
  controls.pointTowardDefaultTarget(appState.practiceGame.balls, getLegalTargetIds(appState.practiceGame));
  controls.resetSpin();
  updateUrlRoomParam(null);
  renderUI();
}

function joinRoomByCode(code) {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) {
    showAlert('Enter a valid room code to join.');
    return;
  }
  clearAlert();
  els.joinRoomSubmit.disabled = true;
  socket.emit('room:join', {
    code: cleanCode,
    playerId: appState.myPlayerId,
    name: appState.displayName,
    cueId: appState.cueId
  }, (res) => {
    els.joinRoomSubmit.disabled = false;
    if (!res || !res.ok) {
      showAlert(res?.error || 'Could not join room.');
      return;
    }
    appState.mode = 'room';
    appState.room = res.room;
    updateUrlRoomParam(res.room.code);
    if (res.reconnected) {
      showAlert(`Reconnected to your seat in room ${res.room.code}.`, 'success');
    } else if (res.role === 'spectator') {
      showAlert(`Joined room ${res.room.code} as a spectator.`, 'success');
    }
    renderUI();
  });
}

function rejoinCurrentRoom() {
  if (appState.mode !== 'room' || !appState.room?.code) return;
  const code = appState.room.code;
  socket.emit('room:rejoin', {
    code,
    playerId: appState.myPlayerId,
    name: appState.displayName,
    cueId: appState.cueId
  }, (res) => {
    clearShotPending();
    if (!res || !res.ok) {
      appState.mode = 'lobby';
      appState.room = null;
      appState.animating = false;
      appState.animBalls = null;
      updateUrlRoomParam(null);
      renderUI();
      showAlert(res?.error || 'Room expired while disconnected.');
      return;
    }
    appState.room = res.room;
    if (appState.hasConnectionAlert) clearAlert();
    renderUI();
  });
}

// Socket listeners
socket.on('connect', () => {
  appState.connected = true;
  const transport = socket.io?.engine?.transport?.name || 'connected';
  els.connectionStatus.textContent = 'Connected';
  els.connectionStatus.title = `Connected via ${transport}`;
  els.connectionStatus.className = 'connection-badge connected';
  els.createRoomSubmit.disabled = false;
  els.joinRoomSubmit.disabled = false;

  if (appState.mode === 'room' && appState.room?.code) {
    rejoinCurrentRoom();
    return;
  }

  if (appState.hasConnectionAlert) {
    clearAlert();
  }

  if (appState.pendingAutoJoinCode) {
    const code = appState.pendingAutoJoinCode;
    appState.pendingAutoJoinCode = null;
    joinRoomByCode(code);
  }
});

socket.on('disconnect', (reason) => {
  appState.connected = false;
  clearShotPending();
  console.warn('Snooker socket disconnected:', reason);
  els.connectionStatus.textContent = 'Disconnected';
  els.connectionStatus.title = `Disconnected (${reason})`;
  els.connectionStatus.className = 'connection-badge disconnected';
  if (appState.mode === 'room') {
    showAlert(`Connection lost (${reason}). Reconnecting to your seat...`, 'error', { isConnectionAlert: true });
    renderUI();
  }
});

socket.on('connect_error', (err) => {
  appState.connected = false;
  clearShotPending();
  const msg = err?.message || 'network error';
  console.warn('Snooker socket connect_error:', msg);
  els.connectionStatus.textContent = 'Reconnecting...';
  els.connectionStatus.title = `Connection error: ${msg}`;
  els.connectionStatus.className = 'connection-badge disconnected';
  if (appState.mode === 'room') {
    renderUI();
  }
});

socket.on('room:state', (room) => {
  if (appState.mode !== 'room') return;
  if (appState.animating) {
    appState.pendingResultRoom = room;
    return;
  }
  clearShotPending();
  const prevTurn = appState.room?.game?.turnIndex;
  const prevPhase = appState.room?.game?.phase;
  appState.room = room;

  if (room.status === 'playing' && room.game && isMyTurnNow()) {
    if (room.game.phase === 'aiming' && (prevTurn !== room.game.turnIndex || prevPhase !== 'aiming')) {
      controls.pointTowardDefaultTarget(room.game.balls, getLegalTargetIds(room.game));
    }
  }
  renderUI();
});

socket.on('aim:update', (remoteAim) => {
  if (appState.mode !== 'room' || isMyTurnNow() || appState.animating) return;
  controls.setRemoteAim(remoteAim);
});

socket.on('shot:played', (payload) => {
  if (appState.mode !== 'room') return;
  // If the phone tab is hidden/backgrounded, skip straight to authoritative post-shot state.
  if (document.visibilityState === 'hidden') {
    clearShotPending();
    appState.animating = false;
    appState.animBalls = null;
    appState.strikeAnim = null;
    appState.room = payload.resultRoom;
    renderUI();
    return;
  }
  startShotAnimation(payload.preBalls, payload.shot, payload.resultRoom, null, payload.cueId);
});

// Wake mobile browsers cleanly after app switch or screen unlock.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (appState.animating && (appState.pendingResultRoom || appState.pendingPracticeResult)) {
    finishShotAnimation();
  }
  if (appState.mode === 'room' && !socket.connected) {
    socket.connect();
  }
});

// UI event wiring
els.brandHomeLink.addEventListener('click', (e) => {
  e.preventDefault();
  leaveCurrentTable();
});

els.dismissAlertBtn.addEventListener('click', clearAlert);

els.soundMuteBtn.addEventListener('click', () => {
  sound.setMuted(!sound.muted);
  syncAudioControls();
  if (!sound.muted) sound.playCueStrike(0.28);
});

els.soundVolumeSlider.addEventListener('input', () => {
  const val = Number(els.soundVolumeSlider.value) / 100;
  sound.setVolume(val);
});

els.openCueBtn.addEventListener('click', () => {
  renderCueOptions();
  els.cueDialog.showModal();
});

els.lobbyCueBtn.addEventListener('click', () => {
  renderCueOptions();
  els.cueDialog.showModal();
});

els.lobbyNameForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const next = saveDisplayName(els.lobbyNameInput.value);
  showAlert(`Display name updated to ${next}.`, 'success');
});

els.createModeSelect.addEventListener('change', () => {
  const isTeams = els.createModeSelect.value === 'teams';
  els.createMaxGroup.classList.toggle('hidden', isTeams);
});

els.createRoomForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!appState.connected) {
    showAlert('Still connecting to the server. Try again in a moment.', 'error', { isConnectionAlert: true });
    return;
  }
  clearAlert();
  saveDisplayName(els.lobbyNameInput.value || appState.displayName);
  const mode = els.createModeSelect.value;
  const maxPlayers = mode === 'teams' ? 4 : Number(els.createMaxSelect.value);

  els.createRoomSubmit.disabled = true;
  socket.emit('room:create', {
    playerId: appState.myPlayerId,
    name: appState.displayName,
    mode,
    maxPlayers,
    cueId: appState.cueId
  }, (res) => {
    els.createRoomSubmit.disabled = false;
    if (!res || !res.ok) {
      showAlert(res?.error || 'Could not create room.');
      return;
    }
    appState.mode = 'room';
    appState.room = res.room;
    updateUrlRoomParam(res.room.code);
    renderUI();
  });
});

els.joinRoomForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!appState.connected) {
    showAlert('Still connecting to the server. Try again in a moment.', 'error', { isConnectionAlert: true });
    return;
  }
  saveDisplayName(els.lobbyNameInput.value || appState.displayName);
  joinRoomByCode(els.joinCodeInput.value);
});

els.startPracticeBtn.addEventListener('click', () => {
  saveDisplayName(els.lobbyNameInput.value || appState.displayName);
  startSoloPractice(false);
});

els.copyInviteBtn.addEventListener('click', copyInviteLink);
els.gameCopyLinkBtn.addEventListener('click', copyInviteLink);
els.leaveWaitingBtn.addEventListener('click', leaveCurrentTable);
els.gameLeaveBtn.addEventListener('click', leaveCurrentTable);

els.toggleSeatBtn.addEventListener('click', () => {
  socket.emit('room:toggleSeat', {}, (res) => {
    if (res && !res.ok && res.error) showAlert(res.error);
  });
});

els.waitingModeSelect.addEventListener('change', () => {
  const mode = els.waitingModeSelect.value;
  const maxPlayers = mode === 'teams' ? 4 : Number(els.waitingMaxSelect.value);
  socket.emit('room:settings', { mode, maxPlayers }, (res) => {
    if (res && !res.ok && res.error) showAlert(res.error);
  });
});

els.waitingMaxSelect.addEventListener('change', () => {
  socket.emit('room:settings', {
    mode: els.waitingModeSelect.value,
    maxPlayers: Number(els.waitingMaxSelect.value)
  }, (res) => {
    if (res && !res.ok && res.error) showAlert(res.error);
  });
});

els.startMatchBtn.addEventListener('click', () => {
  clearAlert();
  socket.emit('room:start', {}, (res) => {
    if (res && !res.ok && res.error) showAlert(res.error);
  });
});

els.practiceRerackBtn.addEventListener('click', () => startSoloPractice(false));

els.rematchBtn.addEventListener('click', () => {
  if (appState.mode === 'practice') {
    startSoloPractice(true);
    return;
  }
  socket.emit('game:rematch', {}, (res) => {
    if (res && !res.ok && res.error) showAlert(res.error);
  });
});

els.backToRoomLobbyBtn.addEventListener('click', () => {
  socket.emit('game:backToLobby', {}, (res) => {
    if (res && !res.ok && res.error) showAlert(res.error);
  });
});

els.playAgainBtn.addEventListener('click', () => {
  socket.emit('game:playAgain', {}, (res) => {
    if (res && !res.ok && res.error) showAlert(res.error);
  });
});

els.freeBallBtn.addEventListener('click', () => {
  const game = getActiveGame();
  if (!game) return;
  const nextVal = !game.freeBallActive;
  if (appState.mode === 'practice') {
    toggleFreeBall(game, nextVal);
    renderUI();
    return;
  }
  socket.emit('game:toggleFreeBall', { enabled: nextVal }, (res) => {
    if (res && !res.ok && res.error) showAlert(res.error);
  });
});

els.concedeBtn.addEventListener('click', () => {
  socket.emit('game:concede', {}, (res) => {
    if (res && !res.ok && res.error) showAlert(res.error);
  });
});

els.skipDisconnectedBtn.addEventListener('click', () => {
  socket.emit('game:skipDisconnected', {}, (res) => {
    if (res && !res.ok && res.error) showAlert(res.error);
  });
});

// Dialogs
els.openRenameBtn.addEventListener('click', () => {
  els.dialogNameInput.value = appState.displayName;
  els.renameDialog.showModal();
  els.dialogNameInput.select();
});

els.renameDialogForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const nextName = saveDisplayName(els.dialogNameInput.value);
  els.renameDialog.close();

  if (appState.mode === 'practice' && appState.practiceGame) {
    appState.practiceGame.players[0].name = nextName;
    appState.practiceGame.sides[0].name = nextName;
    appState.practiceGame.sides[0].playerNames = [nextName];
    renderUI();
    showAlert(`Display name updated to ${nextName}.`, 'success');
    return;
  }

  if (appState.mode === 'room') {
    socket.emit('player:rename', { name: nextName }, (res) => {
      if (res && !res.ok && res.error) showAlert(res.error);
      else showAlert(`Display name updated to ${nextName}.`, 'success');
    });
  } else {
    showAlert(`Display name updated to ${nextName}.`, 'success');
  }
});

els.openRulesBtn.addEventListener('click', () => {
  els.rulesDialog.showModal();
});

document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.getAttribute('data-close-dialog');
    const dialog = document.getElementById(id);
    if (dialog?.open) dialog.close();
  });
});

// Initialize saved settings and optional ?room=CODE invite link
syncNameDisplays();
syncCueDisplays();
syncAudioControls();

const urlParams = new URLSearchParams(window.location.search);
const inviteCode = urlParams.get('room');
if (inviteCode) {
  const cleanInvite = inviteCode.trim().toUpperCase();
  els.joinCodeInput.value = cleanInvite;
  appState.pendingAutoJoinCode = cleanInvite;
}

renderUI();
requestAnimationFrame(animationLoop);
