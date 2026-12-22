import { sanitizeCueId } from '../shared/cues.js';
import {
  cloneBalls,
  simulateShot
} from '../shared/physics.js';
import {
  createFrameState,
  placeCueBall,
  confirmCueBallPlacement,
  nominateColor,
  toggleFreeBall,
  choosePlayAgain,
  concedeFrame,
  evaluateShot,
  getActiveSideIndex
} from '../shared/rules.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 5;
const DEFAULT_IDLE_TTL_MS = 2 * 60 * 60 * 1000;
const EMPTY_DISCONNECT_TTL_MS = 10 * 60 * 1000;
const DEFAULT_CREATE_LIMIT = 6;
const DEFAULT_RATE_WINDOW_MS = 60 * 1000;

export function sanitizeDisplayName(raw, fallback = 'Player') {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 20);
  return cleaned || fallback;
}

export function sanitizePlayerId(raw, fallback) {
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    if (cleaned.length >= 2) return cleaned;
  }
  return String(fallback);
}

export class RoomManager {
  constructor({
    maxCreatesPerWindow = DEFAULT_CREATE_LIMIT,
    rateWindowMs = DEFAULT_RATE_WINDOW_MS
  } = {}) {
    this.rooms = new Map();
    this.socketToSession = new Map();
    this.createTimestamps = new Map();
    this.maxCreatesPerWindow = maxCreatesPerWindow;
    this.rateWindowMs = rateWindowMs;
  }

  generateCode() {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `S${Date.now().toString(36).slice(-5).toUpperCase()}`;
  }

  touchRoom(room) {
    if (room) room.lastActivityAt = Date.now();
  }

  getSession(socketId) {
    const entry = this.socketToSession.get(socketId);
    if (!entry) return null;
    const room = this.rooms.get(entry.code);
    if (!room) {
      this.socketToSession.delete(socketId);
      return null;
    }
    return { room, playerId: entry.playerId };
  }

  getRoomBySocket(socketId) {
    return this.getSession(socketId)?.room || null;
  }

  isCreateRateLimited(rateKey, now = Date.now()) {
    const history = this.createTimestamps.get(rateKey) || [];
    const recent = history.filter((t) => now - t < this.rateWindowMs);
    if (recent.length >= this.maxCreatesPerWindow) {
      this.createTimestamps.set(rateKey, recent);
      return true;
    }
    recent.push(now);
    this.createTimestamps.set(rateKey, recent);
    return false;
  }

  pruneIdleRooms(maxIdleMs = DEFAULT_IDLE_TTL_MS, now = Date.now(), emptyTtlMs = EMPTY_DISCONNECT_TTL_MS) {
    let removed = 0;
    for (const [code, room] of this.rooms.entries()) {
      const connectedSeats = room.seats.filter((s) => s.connected).length;
      const connectedSpecs = room.spectators.filter((s) => s.connected).length;
      const idleDuration = now - room.lastActivityAt;
      const isAbandoned = connectedSeats + connectedSpecs === 0 && idleDuration >= emptyTtlMs;
      if (idleDuration >= maxIdleMs || isAbandoned) {
        for (const s of room.seats) {
          if (s.socketId) this.socketToSession.delete(s.socketId);
        }
        for (const sp of room.spectators) {
          if (sp.socketId) this.socketToSession.delete(sp.socketId);
        }
        this.rooms.delete(code);
        removed++;
      }
    }
    for (const [key, history] of this.createTimestamps.entries()) {
      const recent = history.filter((t) => now - t < this.rateWindowMs);
      if (recent.length === 0) this.createTimestamps.delete(key);
      else this.createTimestamps.set(key, recent);
    }
    return removed;
  }

  getRoomCount() {
    return this.rooms.size;
  }

  getSeatCapacity(room) {
    return room.mode === 'teams' ? 4 : room.maxPlayers;
  }

  assignBalancedTeam(room) {
    const teamACount = room.seats.filter((s) => s.team === 0).length;
    const teamBCount = room.seats.filter((s) => s.team === 1).length;
    return teamACount <= teamBCount ? 0 : 1;
  }

  syncPlayerMetadataToGame(room, playerId, name, cueId) {
    if (!room.game) return;
    for (const p of room.game.players) {
      if (p.id === playerId) {
        if (name) p.name = name;
        if (cueId) p.cueId = cueId;
      }
    }
    if (name) {
      if (room.game.mode === 'teams') {
        room.game.sides[0].playerNames = room.game.players.filter((p) => p.team === 0).map((p) => p.name);
        room.game.sides[1].playerNames = room.game.players.filter((p) => p.team === 1).map((p) => p.name);
      } else {
        for (const p of room.game.players) {
          const side = room.game.sides[p.team];
          if (side) {
            side.name = p.name;
            side.playerNames = [p.name];
          }
        }
      }
    }
  }

  createRoom(socketId, { playerId, name, mode = 'rotation', maxPlayers = 5, cueId } = {}) {
    const pid = sanitizePlayerId(playerId, socketId);
    if (this.isCreateRateLimited(pid)) {
      return { error: 'Too many rooms created quickly. Wait a minute before creating another room.' };
    }

    this.leaveRoom(socketId);

    const normalizedMode = mode === 'teams' ? 'teams' : 'rotation';
    const clampedMax = normalizedMode === 'teams'
      ? 4
      : Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Number(maxPlayers) || 5));

    const code = this.generateCode();
    const displayName = sanitizeDisplayName(name, 'Player 1');
    const cleanCue = sanitizeCueId(cueId);

    const room = {
      code,
      hostId: pid,
      mode: normalizedMode,
      maxPlayers: clampedMax,
      status: 'waiting',
      seats: [{ id: pid, socketId, name: displayName, team: 0, cueId: cleanCue, connected: true }],
      spectators: [],
      frameNumber: 0,
      frameWins: null,
      breakOffset: 0,
      game: null,
      shotCounter: 0,
      lastActivityAt: Date.now()
    };

    this.rooms.set(code, room);
    this.socketToSession.set(socketId, { code, playerId: pid });
    return { room, role: 'player', playerId: pid };
  }

  reclaimExistingMember(room, socketId, pid, { name, cueId }) {
    const seat = room.seats.find((s) => s.id === pid);
    if (seat) {
      if (seat.socketId && seat.socketId !== socketId) {
        this.socketToSession.delete(seat.socketId);
      }
      const wasDisconnected = !seat.connected;
      seat.socketId = socketId;
      seat.connected = true;
      if (name) seat.name = sanitizeDisplayName(name, seat.name);
      if (cueId) seat.cueId = sanitizeCueId(cueId);
      this.syncPlayerMetadataToGame(room, pid, seat.name, seat.cueId);

      if (wasDisconnected && room.game) {
        room.game.lastEvent = {
          type: 'info',
          text: `${seat.name} reconnected.`
        };
      }

      // Restore host if the current host is disconnected.
      const hostSeat = room.seats.find((s) => s.id === room.hostId);
      if (!hostSeat || !hostSeat.connected) {
        room.hostId = pid;
      }

      this.touchRoom(room);
      this.socketToSession.set(socketId, { code: room.code, playerId: pid });
      return { room, role: 'player', reconnected: true, playerId: pid };
    }

    const spec = room.spectators.find((s) => s.id === pid);
    if (spec) {
      if (spec.socketId && spec.socketId !== socketId) {
        this.socketToSession.delete(spec.socketId);
      }
      spec.socketId = socketId;
      spec.connected = true;
      if (name) spec.name = sanitizeDisplayName(name, spec.name);
      if (cueId) spec.cueId = sanitizeCueId(cueId);
      this.touchRoom(room);
      this.socketToSession.set(socketId, { code: room.code, playerId: pid });
      return { room, role: 'spectator', reconnected: true, playerId: pid };
    }

    return null;
  }

  joinRoom(socketId, { code, playerId, name, cueId } = {}) {
    const normalizedCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const room = this.rooms.get(normalizedCode);
    if (!room) {
      return { error: `Room "${normalizedCode || '(empty)'}" was not found. Check the code and try again.` };
    }

    const pid = sanitizePlayerId(playerId, socketId);
    const existingSession = this.socketToSession.get(socketId);
    if (existingSession && existingSession.code !== room.code) {
      this.leaveRoom(socketId);
    }

    const reclaimed = this.reclaimExistingMember(room, socketId, pid, { name, cueId });
    if (reclaimed) return reclaimed;

    const fallbackName = `Player ${room.seats.length + room.spectators.length + 1}`;
    const displayName = sanitizeDisplayName(name, fallbackName);
    const cleanCue = sanitizeCueId(cueId);
    const capacity = this.getSeatCapacity(room);

    let role = 'spectator';
    if (room.status === 'waiting' && room.seats.length < capacity) {
      const team = room.mode === 'teams' ? this.assignBalancedTeam(room) : room.seats.length;
      room.seats.push({ id: pid, socketId, name: displayName, team, cueId: cleanCue, connected: true });
      role = 'player';
    } else {
      room.spectators.push({ id: pid, socketId, name: displayName, cueId: cleanCue, connected: true });
    }

    this.touchRoom(room);
    this.socketToSession.set(socketId, { code: room.code, playerId: pid });
    return { room, role, playerId: pid };
  }

  rejoinRoom(socketId, { code, playerId, name, cueId } = {}) {
    const normalizedCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const room = this.rooms.get(normalizedCode);
    if (!room) {
      return { error: `Room "${normalizedCode || '(empty)'}" is no longer active.` };
    }
    const pid = sanitizePlayerId(playerId, socketId);
    const reclaimed = this.reclaimExistingMember(room, socketId, pid, { name, cueId });
    if (reclaimed) return reclaimed;
    return this.joinRoom(socketId, { code: normalizedCode, playerId: pid, name, cueId });
  }

  // Handles unexpected socket drops (e.g. phone screen lock or app switch) without destroying the seat.
  handleDisconnect(socketId) {
    const entry = this.socketToSession.get(socketId);
    if (!entry) return null;
    this.socketToSession.delete(socketId);

    const room = this.rooms.get(entry.code);
    if (!room) return null;

    const specIdx = room.spectators.findIndex((s) => s.id === entry.playerId && s.socketId === socketId);
    if (specIdx !== -1) {
      room.spectators.splice(specIdx, 1);
    }

    const seat = room.seats.find((s) => s.id === entry.playerId);
    if (seat && seat.socketId === socketId) {
      seat.connected = false;
      seat.socketId = null;
      if (room.status === 'playing' && room.game) {
        room.game.lastEvent = {
          type: 'info',
          text: `${seat.name} disconnected. Waiting for them to reconnect, or host can skip their turn.`
        };
      }
      if (room.hostId === seat.id) {
        const nextConnectedSeat = room.seats.find((s) => s.connected);
        if (nextConnectedSeat) room.hostId = nextConnectedSeat.id;
      }
    }

    this.touchRoom(room);
    return { code: room.code, room, deleted: false };
  }

  // Explicit leave removes the member immediately and deletes empty rooms.
  leaveRoom(socketId) {
    const entry = this.socketToSession.get(socketId);
    if (!entry) return null;
    this.socketToSession.delete(socketId);

    const room = this.rooms.get(entry.code);
    if (!room) return null;

    const specIdx = room.spectators.findIndex((s) => s.id === entry.playerId);
    if (specIdx !== -1) {
      room.spectators.splice(specIdx, 1);
    }

    const seatIdx = room.seats.findIndex((s) => s.id === entry.playerId);
    if (seatIdx !== -1) {
      if (room.status === 'waiting') {
        room.seats.splice(seatIdx, 1);
      } else {
        room.seats[seatIdx].connected = false;
        room.seats[seatIdx].socketId = null;
        if (room.game) {
          room.game.lastEvent = {
            type: 'info',
            text: `${room.seats[seatIdx].name} left the table. The host can skip their turn or return to the room lobby.`
          };
        }
      }
    }

    const connectedSeats = room.seats.filter((s) => s.connected);
    const connectedSpecs = room.spectators.filter((s) => s.connected);
    if (connectedSeats.length + connectedSpecs.length === 0) {
      this.rooms.delete(entry.code);
      return { code: entry.code, deleted: true };
    }

    if (room.hostId === entry.playerId) {
      const nextHost = connectedSeats[0] || connectedSpecs[0];
      if (nextHost) room.hostId = nextHost.id;
    }

    this.touchRoom(room);
    return { code: entry.code, room, deleted: false };
  }

  removeDisconnectedSeat(socketId, targetPlayerId) {
    const session = this.getSession(socketId);
    if (!session) return { error: 'Room not found.' };
    const { room, playerId } = session;
    if (room.hostId !== playerId) return { error: 'Only the host can remove disconnected seats.' };
    if (room.status !== 'waiting') return { error: 'Seats can only be removed in the waiting room.' };

    const idx = room.seats.findIndex((s) => s.id === targetPlayerId);
    if (idx === -1) return { error: 'Player seat not found.' };
    if (room.seats[idx].connected) return { error: 'Only disconnected players can be removed.' };

    room.seats.splice(idx, 1);
    this.touchRoom(room);
    return { room };
  }

  updateDisplayName(socketId, rawName) {
    const session = this.getSession(socketId);
    if (!session) return { error: 'Not currently in a room.' };
    const { room, playerId } = session;

    const seat = room.seats.find((s) => s.id === playerId);
    const spectator = room.spectators.find((s) => s.id === playerId);
    const currentFallback = seat?.name || spectator?.name || 'Player';
    const nextName = sanitizeDisplayName(rawName, currentFallback);

    if (seat) seat.name = nextName;
    if (spectator) spectator.name = nextName;
    this.syncPlayerMetadataToGame(room, playerId, nextName, null);

    this.touchRoom(room);
    return { room, name: nextName };
  }

  updateCueDesign(socketId, rawCueId) {
    const session = this.getSession(socketId);
    if (!session) return { error: 'Not currently in a room.' };
    const { room, playerId } = session;

    const validCue = sanitizeCueId(rawCueId);
    const seat = room.seats.find((s) => s.id === playerId);
    const spectator = room.spectators.find((s) => s.id === playerId);
    if (seat) seat.cueId = validCue;
    if (spectator) spectator.cueId = validCue;
    this.syncPlayerMetadataToGame(room, playerId, null, validCue);

    this.touchRoom(room);
    return { room, cueId: validCue };
  }

  updateRoomSettings(socketId, { mode, maxPlayers }) {
    const session = this.getSession(socketId);
    if (!session) return { error: 'Room not found.' };
    const { room, playerId } = session;
    if (room.hostId !== playerId) return { error: 'Only the host can change room settings.' };
    if (room.status !== 'waiting') return { error: 'Return to the waiting room to change match format.' };

    if (mode === 'teams' || mode === 'rotation') {
      room.mode = mode;
    }

    if (room.mode === 'teams') {
      room.maxPlayers = 4;
      while (room.seats.length > 4) {
        const overflow = room.seats.pop();
        room.spectators.unshift({
          id: overflow.id,
          socketId: overflow.socketId,
          name: overflow.name,
          cueId: overflow.cueId,
          connected: overflow.connected
        });
      }
      room.seats.forEach((seat, idx) => {
        seat.team = idx % 2;
      });
    } else {
      const requested = Number(maxPlayers);
      if (Number.isFinite(requested)) {
        room.maxPlayers = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Math.floor(requested)));
      }
      while (room.seats.length > room.maxPlayers) {
        const overflow = room.seats.pop();
        room.spectators.unshift({
          id: overflow.id,
          socketId: overflow.socketId,
          name: overflow.name,
          cueId: overflow.cueId,
          connected: overflow.connected
        });
      }
      room.seats.forEach((seat, idx) => {
        seat.team = idx;
      });
    }

    this.touchRoom(room);
    return { room };
  }

  setPlayerTeam(socketId, { targetPlayerId, team }) {
    const session = this.getSession(socketId);
    if (!session) return { error: 'Room not found.' };
    const { room, playerId } = session;
    if (room.status !== 'waiting') return { error: 'Teams can only be changed before the frame starts.' };
    if (room.mode !== 'teams') return { error: 'Switch to 2v2 Teams mode to assign teams.' };

    const desiredId = targetPlayerId || playerId;
    if (desiredId !== playerId && room.hostId !== playerId) {
      return { error: 'Only the host can move other players between teams.' };
    }

    const seat = room.seats.find((s) => s.id === desiredId);
    if (!seat) return { error: 'Player is not seated.' };

    const nextTeam = team === 1 ? 1 : 0;
    if (seat.team === nextTeam) return { room };

    const targetTeamMembers = room.seats.filter((s) => s.team === nextTeam);
    if (targetTeamMembers.length >= 2) {
      targetTeamMembers[targetTeamMembers.length - 1].team = seat.team;
    }
    seat.team = nextTeam;
    this.touchRoom(room);
    return { room };
  }

  toggleSeatSpectator(socketId) {
    const session = this.getSession(socketId);
    if (!session) return { error: 'Room not found.' };
    const { room, playerId } = session;
    if (room.status !== 'waiting') return { error: 'Seats can only be changed in the waiting room.' };

    const seatIdx = room.seats.findIndex((s) => s.id === playerId);
    if (seatIdx !== -1) {
      if (room.seats.length <= 1) {
        return { error: 'At least one player must remain seated in the room.' };
      }
      const [removed] = room.seats.splice(seatIdx, 1);
      room.spectators.push({
        id: removed.id,
        socketId: removed.socketId,
        name: removed.name,
        cueId: removed.cueId,
        connected: removed.connected
      });
      if (room.hostId === playerId) {
        const nextHost = room.seats.find((s) => s.connected) || room.seats[0];
        if (nextHost) room.hostId = nextHost.id;
      }
      this.touchRoom(room);
      return { room };
    }

    const specIdx = room.spectators.findIndex((s) => s.id === playerId);
    if (specIdx !== -1) {
      const capacity = this.getSeatCapacity(room);
      if (room.seats.length >= capacity) {
        return { error: `All ${capacity} seats are currently filled.` };
      }
      const [spec] = room.spectators.splice(specIdx, 1);
      const team = room.mode === 'teams' ? this.assignBalancedTeam(room) : room.seats.length;
      room.seats.push({
        id: spec.id,
        socketId: spec.socketId,
        name: spec.name,
        team,
        cueId: spec.cueId,
        connected: spec.connected
      });
      this.touchRoom(room);
      return { room };
    }

    return { error: 'Player not found in room.' };
  }

  buildOrderedPlayersForFrame(room) {
    const activeSeats = room.seats.filter((s) => s.connected);

    if (room.mode === 'teams') {
      const teamA = activeSeats.filter((s) => s.team === 0);
      const teamB = activeSeats.filter((s) => s.team === 1);
      if (teamA.length !== 2 || teamB.length !== 2) {
        return { error: '2v2 Teams requires 4 connected players (2 on Team A and 2 on Team B).' };
      }
      return {
        players: [
          { id: teamA[0].id, name: teamA[0].name, team: 0, cueId: teamA[0].cueId },
          { id: teamB[0].id, name: teamB[0].name, team: 1, cueId: teamB[0].cueId },
          { id: teamA[1].id, name: teamA[1].name, team: 0, cueId: teamA[1].cueId },
          { id: teamB[1].id, name: teamB[1].name, team: 1, cueId: teamB[1].cueId }
        ]
      };
    }

    if (activeSeats.length < MIN_PLAYERS) {
      return { error: 'At least 2 connected seated players are needed to start a multiplayer frame.' };
    }
    if (activeSeats.length > MAX_PLAYERS) {
      return { error: 'Turn rotation supports up to 5 players.' };
    }

    return {
      players: activeSeats.map((s, idx) => ({ id: s.id, name: s.name, team: idx, cueId: s.cueId }))
    };
  }

  startMatch(socketId, isRematch = false) {
    const session = this.getSession(socketId);
    if (!session) return { error: 'Room not found.' };
    const { room, playerId } = session;
    if (room.hostId !== playerId) return { error: 'Only the host can start the frame.' };

    if (isRematch) {
      room.seats = room.seats.filter((s) => s.connected);
      room.breakOffset += 1;
    } else {
      room.seats = room.seats.filter((s) => s.connected);
      room.frameNumber = 0;
      room.frameWins = null;
      room.breakOffset = 0;
    }

    const { players, error } = this.buildOrderedPlayersForFrame(room);
    if (error) return { error };

    if (room.game && isRematch) {
      room.frameWins = room.game.sides.map((s) => s.framesWon);
    }

    room.frameNumber += 1;
    room.status = 'playing';
    room.game = createFrameState({
      mode: room.mode,
      players,
      previousFrames: room.frameWins,
      frameNumber: room.frameNumber,
      startingTurnIndex: room.breakOffset % players.length
    });

    this.touchRoom(room);
    return { room };
  }

  returnToLobby(socketId) {
    const session = this.getSession(socketId);
    if (!session) return { error: 'Room not found.' };
    const { room, playerId } = session;
    if (room.hostId !== playerId) return { error: 'Only the host can return to the room lobby.' };

    room.seats = room.seats.filter((s) => s.connected);
    room.status = 'waiting';
    room.game = null;
    room.frameWins = null;
    this.touchRoom(room);
    return { room };
  }

  isActiveShooter(socketId) {
    const session = this.getSession(socketId);
    if (!session) return false;
    const { room, playerId } = session;
    if (room.status !== 'playing' || !room.game) return false;
    const active = room.game.players[room.game.turnIndex];
    return Boolean(active && active.id === playerId);
  }

  handlePlaceCue(socketId, { x, y }) {
    const session = this.getSession(socketId);
    if (!session || !this.isActiveShooter(socketId)) return { error: 'It is not your turn.' };
    if (!placeCueBall(session.room.game, x, y)) {
      return { error: 'Place the cue ball inside the D without touching another ball.' };
    }
    this.touchRoom(session.room);
    return { room: session.room };
  }

  handleConfirmCue(socketId) {
    const session = this.getSession(socketId);
    if (!session || !this.isActiveShooter(socketId)) return { error: 'It is not your turn.' };
    if (!confirmCueBallPlacement(session.room.game)) return { error: 'Cue ball is already placed.' };
    this.touchRoom(session.room);
    return { room: session.room };
  }

  handleNominateColor(socketId, { colorId }) {
    const session = this.getSession(socketId);
    if (!session || !this.isActiveShooter(socketId)) return { error: 'It is not your turn.' };
    if (!nominateColor(session.room.game, colorId)) return { error: 'Cannot nominate that color right now.' };
    this.touchRoom(session.room);
    return { room: session.room };
  }

  handleToggleFreeBall(socketId, { enabled }) {
    const session = this.getSession(socketId);
    if (!session || !this.isActiveShooter(socketId)) return { error: 'It is not your turn.' };
    if (!toggleFreeBall(session.room.game, enabled)) return { error: 'Free Ball is not available right now.' };
    this.touchRoom(session.room);
    return { room: session.room };
  }

  handlePlayAgain(socketId) {
    const session = this.getSession(socketId);
    if (!session || !this.isActiveShooter(socketId)) return { error: 'It is not your turn.' };
    if (!choosePlayAgain(session.room.game)) return { error: 'Play Again is not available.' };
    this.touchRoom(session.room);
    return { room: session.room };
  }

  handleConcede(socketId) {
    const session = this.getSession(socketId);
    if (!session || !this.isActiveShooter(socketId)) return { error: 'Only the active player can concede their frame.' };
    const sideIdx = getActiveSideIndex(session.room.game);
    if (!concedeFrame(session.room.game, sideIdx)) return { error: 'Frame is already finished.' };
    this.touchRoom(session.room);
    return { room: session.room };
  }

  handleSkipDisconnectedTurn(socketId) {
    const session = this.getSession(socketId);
    if (!session) return { error: 'No active frame.' };
    const { room, playerId } = session;
    if (room.status !== 'playing' || !room.game) return { error: 'No active frame.' };
    if (room.hostId !== playerId) return { error: 'Only the host can skip a disconnected player.' };

    const active = room.game.players[room.game.turnIndex];
    const seat = room.seats.find((s) => s.id === active?.id);
    if (seat && seat.connected) {
      return { error: 'Active player is still connected.' };
    }

    const total = room.game.players.length;
    for (let offset = 1; offset < total; offset++) {
      const nextIdx = (room.game.turnIndex + offset) % total;
      const candidate = room.game.players[nextIdx];
      const candidateSeat = room.seats.find((s) => s.id === candidate.id);
      if (candidateSeat && candidateSeat.connected) {
        room.game.turnIndex = nextIdx;
        room.game.currentBreak = 0;
        room.game.canPlayAgain = false;
        room.game.freeBallAvailable = false;
        room.game.freeBallActive = false;
        room.game.lastEvent = {
          type: 'info',
          text: `Skipped disconnected player ${active.name}. ${candidate.name} to play.`
        };
        this.touchRoom(room);
        return { room };
      }
    }

    return { error: 'No other connected player is seated.' };
  }

  handleShoot(socketId, rawShot) {
    const session = this.getSession(socketId);
    if (!session || !this.isActiveShooter(socketId)) return { error: 'It is not your turn.' };
    const { room } = session;
    if (room.game.phase !== 'aiming') return { error: 'Confirm cue ball placement before shooting.' };

    const shooter = room.game.players[room.game.turnIndex];
    const shooterCueId = sanitizeCueId(shooter?.cueId);
    const preBalls = cloneBalls(room.game.balls);
    const { balls: finalBalls, events, shot } = simulateShot(preBalls, rawShot);
    room.game = evaluateShot(room.game, events, finalBalls);
    room.shotCounter += 1;
    this.touchRoom(room);

    return {
      room,
      shotPayload: {
        shotId: room.shotCounter,
        cueId: shooterCueId,
        preBalls,
        shot,
        events,
        resultRoom: this.serializeRoom(room)
      }
    };
  }

  serializeRoom(room) {
    return {
      code: room.code,
      hostId: room.hostId,
      mode: room.mode,
      maxPlayers: room.maxPlayers,
      capacity: this.getSeatCapacity(room),
      status: room.status,
      frameNumber: room.frameNumber,
      seats: room.seats.map((s) => ({
        id: s.id,
        name: s.name,
        team: s.team,
        cueId: sanitizeCueId(s.cueId),
        connected: s.connected
      })),
      spectators: room.spectators.map((s) => ({
        id: s.id,
        name: s.name,
        cueId: sanitizeCueId(s.cueId)
      })),
      game: room.game
    };
  }
}
