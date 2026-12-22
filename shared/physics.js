import {
  TABLE_W,
  TABLE_H,
  BALL_R,
  BAULK_X,
  D_RADIUS,
  D_CENTER,
  CORNER_OPEN,
  MIDDLE_OPEN,
  POCKETS,
  KNUCKLES,
  COLOR_SPECS,
  RESPOT_ORDER,
  MAX_SHOT_SPEED,
  MIN_SHOT_SPEED,
  PHYSICS_DT,
  STOP_SPEED
} from './constants.js';

const BALL_RESTITUTION = 0.94;
const CUSHION_RESTITUTION = 0.79;
const KNUCKLE_RESTITUTION = 0.72;
const LINEAR_DRAG = 0.44;
const CLOTH_DECEL = 26;
const SUBSTEPS = 2;

export function createInitialBalls() {
  const balls = [];

  balls.push({
    id: 'cue',
    type: 'cue',
    value: 0,
    x: BAULK_X - 46,
    y: TABLE_H / 2 + 34,
    vx: 0,
    vy: 0,
    spinX: 0,
    spinY: 0,
    potted: false
  });

  // Pack the 15 reds in a 5-row triangle just behind the pink spot.
  const apexX = COLOR_SPECS.pink.spot.x + BALL_R * 2 + 3;
  const dx = BALL_R * Math.sqrt(3) + 0.65;
  const dy = BALL_R * 2 + 0.65;
  let redIndex = 1;

  for (let row = 0; row < 5; row++) {
    const x = apexX + row * dx;
    const startY = TABLE_H / 2 - (row * dy) / 2;
    for (let col = 0; col <= row; col++) {
      balls.push({
        id: `red-${redIndex}`,
        type: 'red',
        value: 1,
        x,
        y: startY + col * dy,
        vx: 0,
        vy: 0,
        spinX: 0,
        spinY: 0,
        potted: false
      });
      redIndex++;
    }
  }

  for (const spec of Object.values(COLOR_SPECS)) {
    balls.push({
      id: spec.id,
      type: spec.id,
      value: spec.value,
      x: spec.spot.x,
      y: spec.spot.y,
      vx: 0,
      vy: 0,
      spinX: 0,
      spinY: 0,
      potted: false
    });
  }

  return balls;
}

export function cloneBalls(balls) {
  return balls.map((b) => ({ ...b }));
}

export function isPointInD(x, y) {
  if (x > BAULK_X + 0.01) return false;
  const dist = Math.hypot(x - D_CENTER.x, y - D_CENTER.y);
  return dist <= D_RADIUS + 0.01;
}

export function clampPointToD(x, y) {
  const clampedX = Math.min(x, BAULK_X);
  const dx = clampedX - D_CENTER.x;
  const dy = y - D_CENTER.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= D_RADIUS) {
    return { x: clampedX, y };
  }
  const scale = D_RADIUS / dist;
  return {
    x: D_CENTER.x + dx * scale,
    y: D_CENTER.y + dy * scale
  };
}

export function hasBallOverlap(x, y, balls, ignoreId = null) {
  const minDist = BALL_R * 2 + 0.6;
  for (const ball of balls) {
    if (ball.potted || ball.id === ignoreId) continue;
    if (Math.hypot(ball.x - x, ball.y - y) < minDist) {
      return true;
    }
  }
  return false;
}

export function isValidCuePlacement(x, y, balls) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (!isPointInD(x, y)) return false;
  return !hasBallOverlap(x, y, balls, 'cue');
}

export function findDefaultCuePlacement(balls) {
  const candidates = [
    { x: BAULK_X - 46, y: TABLE_H / 2 + 34 },
    { x: BAULK_X - 46, y: TABLE_H / 2 - 34 },
    { x: BAULK_X - 58, y: TABLE_H / 2 },
    { x: BAULK_X - 30, y: TABLE_H / 2 + 54 },
    { x: BAULK_X - 30, y: TABLE_H / 2 - 54 }
  ];

  for (const pt of candidates) {
    if (isValidCuePlacement(pt.x, pt.y, balls)) return pt;
  }

  // Fallback radial scan across the D if standard break spots are obstructed.
  for (let r = 12; r <= D_RADIUS - 2; r += 10) {
    for (let deg = 95; deg <= 265; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const x = D_CENTER.x + Math.cos(rad) * r;
      const y = D_CENTER.y + Math.sin(rad) * r;
      if (isValidCuePlacement(x, y, balls)) return { x, y };
    }
  }

  return { x: BAULK_X - 46, y: TABLE_H / 2 };
}

// WPBSA respotting: own spot, then highest available color spot, then closest line toward top cushion.
export function findRespotPosition(ballId, balls) {
  const spec = COLOR_SPECS[ballId];
  if (!spec) return { x: TABLE_W / 2, y: TABLE_H / 2 };

  if (!hasBallOverlap(spec.spot.x, spec.spot.y, balls, ballId)) {
    return { x: spec.spot.x, y: spec.spot.y };
  }

  for (const spotId of RESPOT_ORDER) {
    const candidate = COLOR_SPECS[spotId].spot;
    if (!hasBallOverlap(candidate.x, candidate.y, balls, ballId)) {
      return { x: candidate.x, y: candidate.y };
    }
  }

  for (let x = spec.spot.x + 2; x <= TABLE_W - BALL_R - 1; x += 2) {
    if (!hasBallOverlap(x, spec.spot.y, balls, ballId)) {
      return { x, y: spec.spot.y };
    }
  }

  for (let x = spec.spot.x - 2; x >= BALL_R + 1; x -= 2) {
    if (!hasBallOverlap(x, spec.spot.y, balls, ballId)) {
      return { x, y: spec.spot.y };
    }
  }

  return { x: spec.spot.x, y: spec.spot.y };
}

export function clampShotInput(shot) {
  const angle = Number.isFinite(shot?.angle) ? shot.angle : 0;
  const power = Math.max(0.05, Math.min(1, Number.isFinite(shot?.power) ? shot.power : 0.4));
  let spinX = Math.max(-1, Math.min(1, Number.isFinite(shot?.spinX) ? shot.spinX : 0));
  let spinY = Math.max(-1, Math.min(1, Number.isFinite(shot?.spinY) ? shot.spinY : 0));

  const spinMag = Math.hypot(spinX, spinY);
  if (spinMag > 1) {
    spinX /= spinMag;
    spinY /= spinMag;
  }

  return { angle, power, spinX, spinY };
}

export function applyShot(balls, rawShot) {
  const shot = clampShotInput(rawShot);
  const cue = balls.find((b) => b.id === 'cue');
  if (!cue || cue.potted) return shot;

  // Quadratic power curve gives fine touch on soft safeties while preserving full break speed.
  const speed = MIN_SHOT_SPEED + (MAX_SHOT_SPEED - MIN_SHOT_SPEED) * Math.pow(shot.power, 1.35);
  cue.vx = Math.cos(shot.angle) * speed;
  cue.vy = Math.sin(shot.angle) * speed;
  cue.spinX = shot.spinX;
  cue.spinY = shot.spinY * (0.45 + 0.55 * shot.power);
  return shot;
}

export function areBallsMoving(balls) {
  for (const b of balls) {
    if (b.potted) continue;
    if (b.vx !== 0 || b.vy !== 0) return true;
  }
  return false;
}

function isInsidePocket(ball) {
  for (const p of POCKETS) {
    if (Math.hypot(ball.x - p.x, ball.y - p.y) <= p.r) {
      return p.id;
    }
  }
  if (ball.x < -BALL_R * 0.4 || ball.x > TABLE_W + BALL_R * 0.4 || ball.y < -BALL_R * 0.4 || ball.y > TABLE_H + BALL_R * 0.4) {
    return 'oob';
  }
  return null;
}

function isWithinTopBottomCushion(x) {
  return (x >= CORNER_OPEN && x <= TABLE_W / 2 - MIDDLE_OPEN) ||
    (x >= TABLE_W / 2 + MIDDLE_OPEN && x <= TABLE_W - CORNER_OPEN);
}

function isWithinLeftRightCushion(y) {
  return y >= CORNER_OPEN && y <= TABLE_H - CORNER_OPEN;
}

function resolveCushionsAndKnuckles(ball, events) {
  let hitCushion = false;
  let peakImpact = 0;

  if (ball.y < BALL_R && isWithinTopBottomCushion(ball.x)) {
    ball.y = BALL_R;
    if (ball.vy < 0) {
      const impactSpeed = Math.abs(ball.vy);
      peakImpact = Math.max(peakImpact, impactSpeed);
      ball.vy = -ball.vy * CUSHION_RESTITUTION;
      if (ball.spinX !== 0) {
        ball.vx += ball.spinX * impactSpeed * 0.34;
        ball.spinX *= 0.45;
      }
      hitCushion = true;
    }
  } else if (ball.y > TABLE_H - BALL_R && isWithinTopBottomCushion(ball.x)) {
    ball.y = TABLE_H - BALL_R;
    if (ball.vy > 0) {
      const impactSpeed = Math.abs(ball.vy);
      peakImpact = Math.max(peakImpact, impactSpeed);
      ball.vy = -ball.vy * CUSHION_RESTITUTION;
      if (ball.spinX !== 0) {
        ball.vx -= ball.spinX * impactSpeed * 0.34;
        ball.spinX *= 0.45;
      }
      hitCushion = true;
    }
  }

  if (ball.x < BALL_R && isWithinLeftRightCushion(ball.y)) {
    ball.x = BALL_R;
    if (ball.vx < 0) {
      const impactSpeed = Math.abs(ball.vx);
      peakImpact = Math.max(peakImpact, impactSpeed);
      ball.vx = -ball.vx * CUSHION_RESTITUTION;
      if (ball.spinX !== 0) {
        ball.vy -= ball.spinX * impactSpeed * 0.34;
        ball.spinX *= 0.45;
      }
      hitCushion = true;
    }
  } else if (ball.x > TABLE_W - BALL_R && isWithinLeftRightCushion(ball.y)) {
    ball.x = TABLE_W - BALL_R;
    if (ball.vx > 0) {
      const impactSpeed = Math.abs(ball.vx);
      peakImpact = Math.max(peakImpact, impactSpeed);
      ball.vx = -ball.vx * CUSHION_RESTITUTION;
      if (ball.spinX !== 0) {
        ball.vy += ball.spinX * impactSpeed * 0.34;
        ball.spinX *= 0.45;
      }
      hitCushion = true;
    }
  }

  for (const k of KNUCKLES) {
    const dx = ball.x - k.x;
    const dy = ball.y - k.y;
    const minDist = BALL_R + k.r;
    const distSq = dx * dx + dy * dy;
    if (distSq < minDist * minDist && distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = k.x + nx * minDist;
      ball.y = k.y + ny * minDist;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        peakImpact = Math.max(peakImpact, Math.abs(vn));
        ball.vx -= (1 + KNUCKLE_RESTITUTION) * vn * nx;
        ball.vy -= (1 + KNUCKLE_RESTITUTION) * vn * ny;
        hitCushion = true;
      }
    }
  }

  if (hitCushion && events) {
    if (typeof events.cushionsHit === 'number') events.cushionsHit++;
    if (Array.isArray(events.cushionHits) && peakImpact > 14) {
      events.cushionHits.push(Math.min(1, peakImpact / 900));
    }
  }
}

function resolveBallCollisions(balls, events) {
  const minDist = BALL_R * 2;
  const minDistSq = minDist * minDist;

  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (a.potted) continue;

    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (b.potted) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distSq = dx * dx + dy * dy;

      if (distSq >= minDistSq || distSq <= 1e-9) continue;

      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;

      // Separate overlapping balls evenly before applying impulse.
      const overlap = (minDist - dist) * 0.5;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const relNormal = rvx * nx + rvy * ny;

      if (relNormal >= 0) continue;

      if (events) {
        if (!events.firstHitBallId) {
          if (a.id === 'cue') events.firstHitBallId = b.id;
          else if (b.id === 'cue') events.firstHitBallId = a.id;
        }
        if (Array.isArray(events.ballHits)) {
          const impact = Math.abs(relNormal);
          if (impact > 12) events.ballHits.push(Math.min(1, impact / 950));
        }
      }

      // Preserve pre-impact cue heading for topspin follow-through and screw-back.
      const cueBall = a.id === 'cue' ? a : (b.id === 'cue' ? b : null);
      let preCueSpeed = 0;
      let preCueDirX = 0;
      let preCueDirY = 0;
      if (cueBall && Math.abs(cueBall.spinY) > 0.02) {
        preCueSpeed = Math.hypot(cueBall.vx, cueBall.vy);
        if (preCueSpeed > 10) {
          preCueDirX = cueBall.vx / preCueSpeed;
          preCueDirY = cueBall.vy / preCueSpeed;
        }
      }

      const impulse = (-(1 + BALL_RESTITUTION) * relNormal) / 2;
      a.vx -= impulse * nx;
      a.vy -= impulse * ny;
      b.vx += impulse * nx;
      b.vy += impulse * ny;

      if (cueBall && preCueSpeed > 25 && Math.abs(cueBall.spinY) > 0.02) {
        // Full-ball impacts transfer more spin; glancing cuts keep their natural tangent roll.
        const impactNormalX = cueBall === a ? nx : -nx;
        const impactNormalY = cueBall === a ? ny : -ny;
        const fullness = Math.max(0, preCueDirX * impactNormalX + preCueDirY * impactNormalY);
        const spinKick = cueBall.spinY * preCueSpeed * 0.48 * fullness;
        cueBall.vx += preCueDirX * spinKick;
        cueBall.vy += preCueDirY * spinKick;
        cueBall.spinY *= 0.2;
      }
    }
  }
}

export function stepPhysics(balls, dt = PHYSICS_DT, events = null) {
  const subDt = dt / SUBSTEPS;

  for (let s = 0; s < SUBSTEPS; s++) {
    for (const ball of balls) {
      if (ball.potted) continue;
      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;

      // Cloth gradually wears away cue spin during travel.
      if (ball.id === 'cue') {
        ball.spinY *= Math.max(0, 1 - 0.55 * subDt);
        ball.spinX *= Math.max(0, 1 - 0.25 * subDt);
      }

      const pocketId = isInsidePocket(ball);
      if (pocketId) {
        const entrySpeed = Math.hypot(ball.vx, ball.vy);
        ball.potted = true;
        ball.vx = 0;
        ball.vy = 0;
        ball.spinX = 0;
        ball.spinY = 0;
        if (events) {
          if (Array.isArray(events.pottedBallIds)) events.pottedBallIds.push(ball.id);
          if (Array.isArray(events.pocketDrops)) {
            events.pocketDrops.push(Math.min(1, Math.max(0.2, entrySpeed / 700)));
          }
        }
        continue;
      }

      resolveCushionsAndKnuckles(ball, events);
    }

    resolveBallCollisions(balls, events);
  }

  for (const ball of balls) {
    if (ball.potted) continue;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed === 0) continue;

    const dragFactor = Math.max(0, 1 - LINEAR_DRAG * dt);
    const nextSpeed = Math.max(0, speed * dragFactor - CLOTH_DECEL * dt);

    if (nextSpeed < STOP_SPEED) {
      ball.vx = 0;
      ball.vy = 0;
      ball.spinX = 0;
      ball.spinY = 0;
    } else {
      const ratio = nextSpeed / speed;
      ball.vx *= ratio;
      ball.vy *= ratio;
    }
  }
}

export function simulateShot(initialBalls, rawShot) {
  const balls = cloneBalls(initialBalls);
  const events = {
    firstHitBallId: null,
    pottedBallIds: [],
    cushionsHit: 0
  };

  const shot = applyShot(balls, rawShot);
  const maxSteps = 3600;

  for (let step = 0; step < maxSteps; step++) {
    stepPhysics(balls, PHYSICS_DT, events);
    if (!areBallsMoving(balls)) break;
  }

  for (const b of balls) {
    b.vx = 0;
    b.vy = 0;
    b.spinX = 0;
    b.spinY = 0;
  }

  return { balls, events, shot };
}

// Swept-circle raycast for the aiming line and ghost-ball contact marker.
export function computeAimPreview(balls, angle, maxLen = 1350) {
  const cue = balls.find((b) => b.id === 'cue');
  if (!cue || cue.potted) return null;

  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const hitRadius = BALL_R * 2;
  let bestT = maxLen;
  let hitBall = null;

  if (dx < -1e-6) bestT = Math.min(bestT, (BALL_R - cue.x) / dx);
  if (dx > 1e-6) bestT = Math.min(bestT, (TABLE_W - BALL_R - cue.x) / dx);
  if (dy < -1e-6) bestT = Math.min(bestT, (BALL_R - cue.y) / dy);
  if (dy > 1e-6) bestT = Math.min(bestT, (TABLE_H - BALL_R - cue.y) / dy);

  for (const ball of balls) {
    if (ball.potted || ball.id === 'cue') continue;
    const ocX = cue.x - ball.x;
    const ocY = cue.y - ball.y;
    const b = ocX * dx + ocY * dy;
    const c = ocX * ocX + ocY * ocY - hitRadius * hitRadius;
    const disc = b * b - c;
    if (disc < 0) continue;
    const t = -b - Math.sqrt(disc);
    if (t > 0 && t < bestT) {
      bestT = t;
      hitBall = ball;
    }
  }

  const contactX = cue.x + dx * bestT;
  const contactY = cue.y + dy * bestT;

  if (!hitBall) {
    return { contactX, contactY, hitBallId: null, objectDirX: 0, objectDirY: 0 };
  }

  const nx = hitBall.x - contactX;
  const ny = hitBall.y - contactY;
  const len = Math.hypot(nx, ny) || 1;
  return {
    contactX,
    contactY,
    hitBallId: hitBall.id,
    objectDirX: nx / len,
    objectDirY: ny / len
  };
}

// Checks whether the cue ball can directly strike both extreme edges of at least one target ball.
export function isSnookeredOnTargets(balls, targetIds) {
  const cue = balls.find((b) => b.id === 'cue');
  if (!cue || cue.potted || targetIds.length === 0) return false;

  const targetSet = new Set(targetIds);

  for (const target of balls) {
    if (target.potted || !targetSet.has(target.id)) continue;

    const toX = target.x - cue.x;
    const toY = target.y - cue.y;
    const dist = Math.hypot(toX, toY);
    if (dist <= BALL_R * 2 + 1) return false;

    const baseAngle = Math.atan2(toY, toX);
    const edgeSpread = Math.asin(Math.min(0.95, (BALL_R * 1.85) / dist));
    const sampleAngles = [baseAngle, baseAngle - edgeSpread * 0.85, baseAngle + edgeSpread * 0.85];

    let blockedCount = 0;
    for (const a of sampleAngles) {
      const preview = computeAimPreview(balls, a, dist + BALL_R * 2);
      if (!preview || preview.hitBallId !== target.id) {
        blockedCount++;
      }
    }

    if (blockedCount === 0) {
      return false;
    }
  }

  return true;
}
