import {
  TABLE_W,
  TABLE_H,
  RAIL_W,
  CANVAS_W,
  CANVAS_H,
  BALL_R,
  BAULK_X,
  D_RADIUS,
  D_CENTER,
  CORNER_OPEN,
  MIDDLE_OPEN,
  POCKETS,
  COLOR_SPECS,
  RED_HEX,
  CUE_HEX
} from '/shared/constants.js';
import { getCueDesign } from '/shared/cues.js';
import { computeAimPreview } from '/shared/physics.js';

// Fallback path helper so older mobile Safari / WebViews without ctx.roundRect never throw.
function traceRoundedRect(ctx, x, y, w, h, radii) {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radii);
    return;
  }
  const [tl, tr, br, bl] = Array.isArray(radii)
    ? [radii[0] || 0, radii[1] || 0, radii[2] || 0, radii[3] || 0]
    : [radii || 0, radii || 0, radii || 0, radii || 0];
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

export function drawCueGeometry(ctx, cue, { startX = 0, length = 310, tipHalf = 2.6, buttHalf = 6.4, withShadow = true }) {
  const tipLen = 5;
  const ferruleLen = 9;
  const shaftEnd = length * 0.58;
  const jointLen = 7;
  const bumperLen = 7;

  const halfWidthAt = (dist) => tipHalf + (buttHalf - tipHalf) * Math.max(0, Math.min(1, dist / length));

  if (withShadow) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.moveTo(startX + 4, -tipHalf + 6);
    ctx.lineTo(startX + length + 4, -buttHalf + 6);
    ctx.lineTo(startX + length + 4, buttHalf + 6);
    ctx.lineTo(startX + 4, tipHalf + 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Chalked leather tip
  ctx.fillStyle = cue.tip;
  traceRoundedRect(ctx, startX, -tipHalf, tipLen, tipHalf * 2, [2.5, 0, 0, 2.5]);
  ctx.fill();

  // Ferrule
  const ferruleX = startX + tipLen;
  const ferruleW = halfWidthAt(tipLen + ferruleLen);
  ctx.fillStyle = cue.ferrule;
  ctx.beginPath();
  ctx.moveTo(ferruleX, -tipHalf);
  ctx.lineTo(ferruleX + ferruleLen, -ferruleW);
  ctx.lineTo(ferruleX + ferruleLen, ferruleW);
  ctx.lineTo(ferruleX, tipHalf);
  ctx.closePath();
  ctx.fill();

  // Tapered shaft
  const shaftX = ferruleX + ferruleLen;
  const shaftEndX = startX + shaftEnd;
  const shaftEndHalf = halfWidthAt(shaftEnd);
  const shaftGrad = ctx.createLinearGradient(shaftX, 0, shaftEndX, 0);
  shaftGrad.addColorStop(0, cue.shaftStart);
  shaftGrad.addColorStop(1, cue.shaftEnd);

  ctx.fillStyle = shaftGrad;
  ctx.beginPath();
  ctx.moveTo(shaftX, -ferruleW);
  ctx.lineTo(shaftEndX, -shaftEndHalf);
  ctx.lineTo(shaftEndX, shaftEndHalf);
  ctx.lineTo(shaftX, ferruleW);
  ctx.closePath();
  ctx.fill();

  // Joint collar
  const jointEndX = shaftEndX + jointLen;
  const jointHalf = halfWidthAt(shaftEnd + jointLen);
  ctx.fillStyle = cue.joint;
  ctx.beginPath();
  ctx.moveTo(shaftEndX, -shaftEndHalf);
  ctx.lineTo(jointEndX, -jointHalf);
  ctx.lineTo(jointEndX, jointHalf);
  ctx.lineTo(shaftEndX, shaftEndHalf);
  ctx.closePath();
  ctx.fill();

  // Hand-spliced butt
  const buttEndX = startX + length - bumperLen;
  const buttEndHalf = halfWidthAt(length - bumperLen);
  const buttGrad = ctx.createLinearGradient(0, -buttEndHalf, 0, buttEndHalf);
  buttGrad.addColorStop(0, cue.butt);
  buttGrad.addColorStop(0.35, cue.buttHighlight);
  buttGrad.addColorStop(1, cue.butt);

  ctx.fillStyle = buttGrad;
  ctx.beginPath();
  ctx.moveTo(jointEndX, -jointHalf);
  ctx.lineTo(buttEndX, -buttEndHalf);
  ctx.lineTo(buttEndX, buttEndHalf);
  ctx.lineTo(jointEndX, jointHalf);
  ctx.closePath();
  ctx.fill();

  // Pointed splice veneers on the upper butt section
  const spliceTipX = jointEndX + (buttEndX - jointEndX) * 0.14;
  const spliceBaseX = jointEndX + (buttEndX - jointEndX) * 0.62;
  const spliceHalf = halfWidthAt(shaftEnd + jointLen + (buttEndX - jointEndX) * 0.62) * 0.72;

  ctx.fillStyle = cue.spliceOuter;
  ctx.beginPath();
  ctx.moveTo(spliceTipX, 0);
  ctx.lineTo(spliceBaseX, -spliceHalf);
  ctx.lineTo(spliceBaseX, spliceHalf);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = cue.spliceInner;
  ctx.beginPath();
  ctx.moveTo(spliceTipX + 10, 0);
  ctx.lineTo(spliceBaseX, -spliceHalf * 0.56);
  ctx.lineTo(spliceBaseX, spliceHalf * 0.56);
  ctx.closePath();
  ctx.fill();

  // Decorative butt ring
  const ringX = buttEndX - 18;
  const ringHalf = halfWidthAt(length - bumperLen - 18);
  ctx.fillStyle = cue.ring;
  ctx.fillRect(ringX, -ringHalf, 4, ringHalf * 2);

  // Rubber butt bumper
  ctx.fillStyle = cue.bumper;
  traceRoundedRect(ctx, buttEndX, -buttEndHalf, bumperLen, buttEndHalf * 2, [0, 3, 3, 0]);
  ctx.fill();

  // Subtle cylindrical specular highlight running along the upper edge
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(ferruleX + 2, -tipHalf * 0.45);
  ctx.lineTo(buttEndX - 2, -buttEndHalf * 0.45);
  ctx.stroke();
}

export function renderCuePreview(canvas, cueId) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Subtle felt strip backdrop matching the snooker table
  ctx.fillStyle = '#0e4d2e';
  ctx.fillRect(0, 0, w, h);

  const cue = getCueDesign(cueId);
  ctx.save();
  ctx.translate(16, h / 2);
  drawCueGeometry(ctx, cue, {
    startX: 0,
    length: w - 32,
    tipHalf: 3.1,
    buttHalf: 7.4,
    withShadow: true
  });
  ctx.restore();
}

export class TableRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;
  }

  clientToTableCoords(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    const canvasX = (clientX - rect.left) * scaleX;
    const canvasY = (clientY - rect.top) * scaleY;
    return {
      x: canvasX - RAIL_W,
      y: canvasY - RAIL_W
    };
  }

  render({ balls, game, aim, isMyTurn, isAnimating, legalTargetIds, cueId, strikeAnim }) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    this.drawWoodenFrame(ctx);
    this.drawBaizeBed(ctx, game?.phase === 'placing_cue' && isMyTurn && !isAnimating);
    this.drawCushionStrips(ctx);
    this.drawPockets(ctx);

    const legalSet = new Set(legalTargetIds || []);
    const showAim = Boolean(
      game &&
      game.phase === 'aiming' &&
      !isAnimating &&
      aim
    );

    if (showAim) {
      this.drawAimGuide(ctx, balls, aim, isMyTurn, legalSet);
    }

    this.drawBalls(ctx, balls, game?.phase === 'aiming' && isMyTurn && !isAnimating ? legalSet : null);

    if (showAim) {
      this.drawCueStick(ctx, balls, aim, isMyTurn, cueId, null);
    } else if (strikeAnim && strikeAnim.progress < 1) {
      this.drawCueStick(ctx, balls, strikeAnim.aim, true, strikeAnim.cueId || cueId, strikeAnim);
    }
  }

  drawWoodenFrame(ctx) {
    const woodGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    woodGrad.addColorStop(0, '#683625');
    woodGrad.addColorStop(0.5, '#4b2418');
    woodGrad.addColorStop(1, '#391a11');

    ctx.fillStyle = woodGrad;
    traceRoundedRect(ctx, 0, 0, CANVAS_W, CANVAS_H, 16);
    ctx.fill();

    ctx.strokeStyle = '#7e4733';
    ctx.lineWidth = 2;
    traceRoundedRect(ctx, 3, 3, CANVAS_W - 6, CANVAS_H - 6, 14);
    ctx.stroke();

    // Brass corner and middle pocket plates
    ctx.fillStyle = '#c89b3c';
    ctx.strokeStyle = '#6c4f15';
    ctx.lineWidth = 1.5;

    const cornerPlates = [
      [0, 0, 48, 48],
      [CANVAS_W - 48, 0, 48, 48],
      [0, CANVAS_H - 48, 48, 48],
      [CANVAS_W - 48, CANVAS_H - 48, 48, 48]
    ];
    for (const [x, y, w, h] of cornerPlates) {
      traceRoundedRect(ctx, x, y, w, h, 10);
      ctx.fill();
      ctx.stroke();
    }

    const midPlates = [
      [RAIL_W + TABLE_W / 2 - 28, 0, 56, 26],
      [RAIL_W + TABLE_W / 2 - 28, CANVAS_H - 26, 56, 26]
    ];
    for (const [x, y, w, h] of midPlates) {
      traceRoundedRect(ctx, x, y, w, h, 4);
      ctx.fill();
      ctx.stroke();
    }
  }

  drawBaizeBed(ctx, highlightD) {
    ctx.save();
    ctx.translate(RAIL_W, RAIL_W);

    const feltGrad = ctx.createRadialGradient(
      TABLE_W * 0.5,
      TABLE_H * 0.5,
      60,
      TABLE_W * 0.5,
      TABLE_H * 0.5,
      TABLE_W * 0.65
    );
    feltGrad.addColorStop(0, '#167546');
    feltGrad.addColorStop(0.68, '#116039');
    feltGrad.addColorStop(1, '#0c4b2c');

    ctx.fillStyle = feltGrad;
    ctx.fillRect(-14, -14, TABLE_W + 28, TABLE_H + 28);

    ctx.strokeStyle = highlightD ? '#dfb14b' : 'rgba(244, 240, 230, 0.52)';
    ctx.lineWidth = highlightD ? 2.5 : 1.6;

    ctx.beginPath();
    ctx.moveTo(BAULK_X, 0);
    ctx.lineTo(BAULK_X, TABLE_H);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(D_CENTER.x, D_CENTER.y, D_RADIUS, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();

    if (highlightD) {
      ctx.fillStyle = 'rgba(223, 177, 75, 0.14)';
      ctx.beginPath();
      ctx.arc(D_CENTER.x, D_CENTER.y, D_RADIUS, Math.PI * 0.5, Math.PI * 1.5);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(244, 240, 230, 0.62)';
    for (const key of ['yellow', 'green', 'brown', 'blue', 'pink', 'black']) {
      const sp = COLOR_SPECS[key].spot;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawCushionStrips(ctx) {
    ctx.save();
    ctx.translate(RAIL_W, RAIL_W);
    const depth = 16;

    const strips = [
      [
        [CORNER_OPEN - 8, -depth],
        [TABLE_W / 2 - MIDDLE_OPEN + 4, -depth],
        [TABLE_W / 2 - MIDDLE_OPEN, 0],
        [CORNER_OPEN, 0]
      ],
      [
        [TABLE_W / 2 + MIDDLE_OPEN - 4, -depth],
        [TABLE_W - CORNER_OPEN + 8, -depth],
        [TABLE_W - CORNER_OPEN, 0],
        [TABLE_W / 2 + MIDDLE_OPEN, 0]
      ],
      [
        [CORNER_OPEN, TABLE_H],
        [TABLE_W / 2 - MIDDLE_OPEN, TABLE_H],
        [TABLE_W / 2 - MIDDLE_OPEN + 4, TABLE_H + depth],
        [CORNER_OPEN - 8, TABLE_H + depth]
      ],
      [
        [TABLE_W / 2 + MIDDLE_OPEN, TABLE_H],
        [TABLE_W - CORNER_OPEN, TABLE_H],
        [TABLE_W - CORNER_OPEN + 8, TABLE_H + depth],
        [TABLE_W / 2 + MIDDLE_OPEN - 4, TABLE_H + depth]
      ],
      [
        [-depth, CORNER_OPEN - 8],
        [0, CORNER_OPEN],
        [0, TABLE_H - CORNER_OPEN],
        [-depth, TABLE_H - CORNER_OPEN + 8]
      ],
      [
        [TABLE_W, CORNER_OPEN],
        [TABLE_W + depth, CORNER_OPEN - 8],
        [TABLE_W + depth, TABLE_H - CORNER_OPEN + 8],
        [TABLE_W, TABLE_H - CORNER_OPEN]
      ]
    ];

    for (const poly of strips) {
      ctx.fillStyle = '#0b4427';
      ctx.beginPath();
      ctx.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i][0], poly[i][1]);
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#1b8550';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.restore();
  }

  drawPockets(ctx) {
    ctx.save();
    ctx.translate(RAIL_W, RAIL_W);

    for (const p of POCKETS) {
      ctx.fillStyle = '#090b0a';
      ctx.beginPath();
      ctx.arc(p.drawX, p.drawY, p.drawR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#2d1c12';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }

  getBallHex(ball) {
    if (ball.id === 'cue') return CUE_HEX;
    if (ball.type === 'red') return RED_HEX;
    return COLOR_SPECS[ball.id]?.hex || '#cccccc';
  }

  drawBalls(ctx, balls, legalSet) {
    ctx.save();
    ctx.translate(RAIL_W, RAIL_W);

    for (const ball of balls) {
      if (ball.potted) continue;

      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.arc(ball.x + 2.4, ball.y + 3.2, BALL_R * 0.98, 0, Math.PI * 2);
      ctx.fill();

      const baseHex = this.getBallHex(ball);
      const grad = ctx.createRadialGradient(
        ball.x - BALL_R * 0.34,
        ball.y - BALL_R * 0.34,
        1.5,
        ball.x,
        ball.y,
        BALL_R
      );
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.22, baseHex);
      grad.addColorStop(1, ball.id === 'black' ? '#07090a' : '#121212');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
      ctx.fill();

      if (ball.id === 'black') {
        ctx.strokeStyle = 'rgba(245, 241, 232, 0.28)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (legalSet && legalSet.has(ball.id)) {
        ctx.strokeStyle = 'rgba(223, 177, 75, 0.45)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, BALL_R + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  drawAimGuide(ctx, balls, aim, isMyTurn, legalSet) {
    const cue = balls.find((b) => b.id === 'cue');
    if (!cue || cue.potted) return;

    const preview = computeAimPreview(balls, aim.angle, 1350);
    if (!preview) return;

    ctx.save();
    ctx.translate(RAIL_W, RAIL_W);

    const isFoulAim = preview.hitBallId && legalSet.size > 0 && !legalSet.has(preview.hitBallId);
    const lineColor = !isMyTurn
      ? 'rgba(245, 241, 232, 0.32)'
      : isFoulAim
        ? 'rgba(232, 114, 114, 0.8)'
        : 'rgba(245, 241, 232, 0.78)';

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(cue.x, cue.y);
    ctx.lineTo(preview.contactX, preview.contactY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(preview.contactX, preview.contactY, BALL_R, 0, Math.PI * 2);
    ctx.stroke();

    if (preview.hitBallId) {
      const target = balls.find((b) => b.id === preview.hitBallId);
      if (target) {
        const vecLen = isMyTurn ? 78 : 48;
        ctx.strokeStyle = isFoulAim ? 'rgba(232, 114, 114, 0.75)' : 'rgba(223, 177, 75, 0.85)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(target.x, target.y);
        ctx.lineTo(target.x + preview.objectDirX * vecLen, target.y + preview.objectDirY * vecLen);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  drawCueStick(ctx, balls, aim, isMyTurn, cueId, strikeAnim) {
    let originX;
    let originY;
    let pullback;
    let alpha = isMyTurn ? 1 : 0.72;

    if (strikeAnim) {
      originX = strikeAnim.originX;
      originY = strikeAnim.originY;
      // Forward follow-through lunge and clean fade over 180ms.
      const startPull = 16 + aim.power * 52;
      const lungeEnd = 4;
      const t = Math.min(1, strikeAnim.progress / 0.35);
      pullback = startPull + (lungeEnd - startPull) * t;
      alpha = Math.max(0, 1 - Math.max(0, (strikeAnim.progress - 0.35) / 0.65));
    } else {
      const cueBall = balls.find((b) => b.id === 'cue');
      if (!cueBall || cueBall.potted) return;
      originX = cueBall.x;
      originY = cueBall.y;
      pullback = 16 + aim.power * 52;
    }

    const cueDesign = getCueDesign(cueId);
    ctx.save();
    ctx.translate(RAIL_W + originX, RAIL_W + originY);
    ctx.rotate(aim.angle + Math.PI);
    ctx.globalAlpha = alpha;

    drawCueGeometry(ctx, cueDesign, {
      startX: pullback,
      length: 310,
      tipHalf: 2.6,
      buttHalf: 6.4,
      withShadow: true
    });

    ctx.restore();
  }
}
