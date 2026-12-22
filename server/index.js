import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { RoomManager } from './rooms.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const server = http.createServer(app);
// Render's reverse proxy recommends 120s keep-alive timeouts so idle HTTP sockets do not drop at 5s.
server.keepAliveTimeout = 120000;
server.headersTimeout = 125000;

const io = new Server(server, {
  ...(allowedOrigins.length > 0 ? { cors: { origin: allowedOrigins, methods: ['GET', 'POST'] } } : {}),
  transports: ['websocket', 'polling'],
  perMessageDeflate: false,
  httpCompression: false,
  pingTimeout: 60000,
  pingInterval: 25000
});

const roomManager = new RoomManager();
const startedAt = Date.now();

app.use('/shared', express.static(path.join(ROOT_DIR, 'shared'), { maxAge: 0, etag: true }));
app.use(express.static(path.join(ROOT_DIR, 'public'), { maxAge: 0, etag: true }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    activeRooms: roomManager.getRoomCount(),
    uptimeSec: Math.floor((Date.now() - startedAt) / 1000)
  });
});

function broadcastRoom(room) {
  io.to(room.code).emit('room:state', roomManager.serializeRoom(room));
}

io.on('connection', (socket) => {
  socket.on('room:create', (payload = {}, ack) => {
    const result = roomManager.createRoom(socket.id, payload);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    socket.join(result.room.code);
    const serialized = roomManager.serializeRoom(result.room);
    if (typeof ack === 'function') ack({ ok: true, room: serialized, role: result.role, playerId: result.playerId });
    broadcastRoom(result.room);
  });

  socket.on('room:join', (payload = {}, ack) => {
    const result = roomManager.joinRoom(socket.id, payload);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    socket.join(result.room.code);
    const serialized = roomManager.serializeRoom(result.room);
    if (typeof ack === 'function') {
      ack({ ok: true, room: serialized, role: result.role, reconnected: Boolean(result.reconnected), playerId: result.playerId });
    }
    broadcastRoom(result.room);
  });

  socket.on('room:rejoin', (payload = {}, ack) => {
    const result = roomManager.rejoinRoom(socket.id, payload);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    socket.join(result.room.code);
    const serialized = roomManager.serializeRoom(result.room);
    if (typeof ack === 'function') {
      ack({ ok: true, room: serialized, role: result.role, reconnected: Boolean(result.reconnected), playerId: result.playerId });
    }
    broadcastRoom(result.room);
  });

  socket.on('room:leave', (_payload, ack) => {
    const prev = roomManager.getRoomBySocket(socket.id);
    if (prev) socket.leave(prev.code);
    const left = roomManager.leaveRoom(socket.id);
    if (left && !left.deleted && left.room) {
      broadcastRoom(left.room);
    }
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('room:removeSeat', (payload = {}, ack) => {
    const result = roomManager.removeDisconnectedSeat(socket.id, payload.targetPlayerId);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('player:rename', (payload = {}, ack) => {
    const result = roomManager.updateDisplayName(socket.id, payload.name);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true, name: result.name });
    broadcastRoom(result.room);
  });

  socket.on('player:setCue', (payload = {}, ack) => {
    const result = roomManager.updateCueDesign(socket.id, payload.cueId);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true, cueId: result.cueId });
    broadcastRoom(result.room);
  });

  socket.on('room:settings', (payload = {}, ack) => {
    const result = roomManager.updateRoomSettings(socket.id, payload);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('room:setTeam', (payload = {}, ack) => {
    const result = roomManager.setPlayerTeam(socket.id, payload);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('room:toggleSeat', (_payload, ack) => {
    const result = roomManager.toggleSeatSpectator(socket.id);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('room:start', (_payload, ack) => {
    const result = roomManager.startMatch(socket.id, false);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('game:rematch', (_payload, ack) => {
    const result = roomManager.startMatch(socket.id, true);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('game:backToLobby', (_payload, ack) => {
    const result = roomManager.returnToLobby(socket.id);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('game:placeCue', (payload = {}, ack) => {
    const result = roomManager.handlePlaceCue(socket.id, payload);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('game:confirmCue', (_payload, ack) => {
    const result = roomManager.handleConfirmCue(socket.id);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('game:nominateColor', (payload = {}, ack) => {
    const result = roomManager.handleNominateColor(socket.id, payload);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('game:toggleFreeBall', (payload = {}, ack) => {
    const result = roomManager.handleToggleFreeBall(socket.id, payload);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('game:playAgain', (_payload, ack) => {
    const result = roomManager.handlePlayAgain(socket.id);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('game:concede', (_payload, ack) => {
    const result = roomManager.handleConcede(socket.id);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('game:skipDisconnected', (_payload, ack) => {
    const result = roomManager.handleSkipDisconnectedTurn(socket.id);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    broadcastRoom(result.room);
  });

  socket.on('aim:update', (payload = {}) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || !roomManager.isActiveShooter(socket.id)) return;
    socket.to(room.code).emit('aim:update', {
      angle: Number(payload.angle) || 0,
      power: Number(payload.power) || 0.45,
      spinX: Number(payload.spinX) || 0,
      spinY: Number(payload.spinY) || 0
    });
  });

  socket.on('game:shoot', (payload = {}, ack) => {
    const result = roomManager.handleShoot(socket.id, payload);
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }
    if (typeof ack === 'function') ack({ ok: true });
    io.to(result.room.code).emit('shot:played', result.shotPayload);
  });

  socket.on('disconnect', () => {
    const disconnected = roomManager.handleDisconnect(socket.id);
    if (disconnected && !disconnected.deleted && disconnected.room) {
      broadcastRoom(disconnected.room);
    }
  });
});

// Sweep idle and abandoned rooms every 5 minutes to keep memory lean on free hosting.
const cleanupTimer = setInterval(() => {
  roomManager.pruneIdleRooms();
}, 5 * 60 * 1000);
cleanupTimer.unref();

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

server.listen(PORT, HOST, () => {
  console.log(`Snooker Online server listening on http://localhost:${PORT}`);
});

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down cleanly.`);
  clearInterval(cleanupTimer);
  io.close(() => {
    server.close(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
