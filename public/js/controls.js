import { clampPointToD, isValidCuePlacement, computeAimPreview } from '/shared/physics.js';

function trySetPointerCapture(el, pointerId) {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Ignore synthetic or unsupported touch capture calls on older mobile WebViews.
  }
}

export class ShotControls {
  constructor({
    canvas,
    renderer,
    powerSlider,
    powerPercent,
    shootBtn,
    fineAimBtn,
    confirmCueBtn,
    spinPad,
    spinDot,
    spinReadout,
    resetSpinBtn,
    getState,
    onAimChange,
    onPlaceCue,
    onConfirmCue,
    onShoot
  }) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.powerSlider = powerSlider;
    this.powerPercent = powerPercent;
    this.shootBtn = shootBtn;
    this.fineAimBtn = fineAimBtn;
    this.confirmCueBtn = confirmCueBtn;
    this.spinPad = spinPad;
    this.spinDot = spinDot;
    this.spinReadout = spinReadout;
    this.resetSpinBtn = resetSpinBtn;

    this.getState = getState;
    this.onAimChange = onAimChange;
    this.onPlaceCue = onPlaceCue;
    this.onConfirmCue = onConfirmCue;
    this.onShoot = onShoot;

    this.aim = { angle: 0, power: 0.45, spinX: 0, spinY: 0 };
    this.fineAim = false;
    this.activeCanvasPointerId = null;
    this.activeSpinPointerId = null;
    this.lastPointerAngle = null;
    this.lastAimEmitAt = 0;
    this.lastPlaceEmitAt = 0;
    this.pendingPlacePoint = null;

    this.bindEvents();
    this.updateSpinUI();
  }

  getAim() {
    return { ...this.aim };
  }

  setRemoteAim(remoteAim) {
    if (!remoteAim) return;
    this.aim = {
      angle: Number(remoteAim.angle) || 0,
      power: Math.max(0.05, Math.min(1, Number(remoteAim.power) || 0.45)),
      spinX: Math.max(-1, Math.min(1, Number(remoteAim.spinX) || 0)),
      spinY: Math.max(-1, Math.min(1, Number(remoteAim.spinY) || 0))
    };
  }

  resetSpin() {
    this.aim.spinX = 0;
    this.aim.spinY = 0;
    this.updateSpinUI();
    this.emitAim(true);
  }

  pointTowardDefaultTarget(balls, legalTargetIds = []) {
    const cue = balls?.find((b) => b.id === 'cue');
    if (!cue || cue.potted) return;

    const legalSet = legalTargetIds.length > 0 ? new Set(legalTargetIds) : null;
    const candidates = balls.filter((b) => {
      if (b.potted || b.id === 'cue') return false;
      return legalSet ? legalSet.has(b.id) : b.type === 'red';
    });
    const fallbackPool = candidates.length > 0
      ? candidates
      : balls.filter((b) => !b.potted && b.id !== 'cue');

    // Prefer any line that strikes a legal target first so break-off clears Blue and Pink.
    for (const target of fallbackPool) {
      const angle = Math.atan2(target.y - cue.y, target.x - cue.x);
      const preview = computeAimPreview(balls, angle, 1350);
      if (preview && preview.hitBallId) {
        const hitsLegal = legalSet
          ? legalSet.has(preview.hitBallId)
          : preview.hitBallId.startsWith('red-');
        if (hitsLegal) {
          this.aim.angle = angle;
          return;
        }
      }
    }

    if (fallbackPool[0]) {
      this.aim.angle = Math.atan2(fallbackPool[0].y - cue.y, fallbackPool[0].x - cue.x);
    }
  }

  emitAim(force = false) {
    const now = performance.now();
    if (!force && now - this.lastAimEmitAt < 65) return;
    this.lastAimEmitAt = now;
    this.onAimChange(this.getAim());
  }

  emitPlaceCue(x, y, force = false) {
    this.pendingPlacePoint = { x, y };
    const now = performance.now();
    if (!force && now - this.lastPlaceEmitAt < 70) return;
    this.lastPlaceEmitAt = now;
    this.onPlaceCue(x, y);
  }

  updateSpinUI() {
    const leftPct = 50 + this.aim.spinX * 38;
    const topPct = 50 - this.aim.spinY * 38;
    this.spinDot.style.left = `${leftPct}%`;
    this.spinDot.style.top = `${topPct}%`;

    const parts = [];
    if (this.aim.spinY > 0.16) parts.push('Topspin');
    else if (this.aim.spinY < -0.16) parts.push('Screw');

    if (this.aim.spinX > 0.16) parts.push('Right');
    else if (this.aim.spinX < -0.16) parts.push('Left');

    this.spinReadout.textContent = parts.length > 0 ? parts.join(' + ') : 'Center';
  }

  canInteract() {
    const ctx = this.getState();
    return Boolean(ctx && ctx.game && ctx.isMyTurn && !ctx.isAnimating && !ctx.shotPending);
  }

  handleCanvasPointer(event, isInitialPress) {
    if (!this.canInteract()) return;
    const { game, balls } = this.getState();
    const tablePt = this.renderer.clientToTableCoords(event.clientX, event.clientY);

    if (game.phase === 'placing_cue') {
      const clamped = clampPointToD(tablePt.x, tablePt.y);
      if (isValidCuePlacement(clamped.x, clamped.y, balls)) {
        // Update local cue ball immediately for smooth 60fps touch drag while throttling network sync.
        const cue = balls.find((b) => b.id === 'cue');
        if (cue) {
          cue.x = clamped.x;
          cue.y = clamped.y;
        }
        this.emitPlaceCue(clamped.x, clamped.y, isInitialPress);
      }
      return;
    }

    if (game.phase !== 'aiming') return;
    const cue = balls.find((b) => b.id === 'cue');
    if (!cue || cue.potted) return;

    const pointerAngle = Math.atan2(tablePt.y - cue.y, tablePt.x - cue.x);
    const useFine = this.fineAim || event.shiftKey;

    if (isInitialPress || this.lastPointerAngle === null) {
      if (!useFine) {
        this.aim.angle = pointerAngle;
      }
      this.lastPointerAngle = pointerAngle;
    } else {
      let delta = pointerAngle - this.lastPointerAngle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      this.aim.angle += useFine ? delta * 0.22 : delta;
      this.lastPointerAngle = pointerAngle;
    }

    this.emitAim(false);
  }

  updateSpinFromPointer(clientX, clientY) {
    if (!this.canInteract()) return;
    const rect = this.spinPad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.42;

    let nx = (clientX - cx) / maxR;
    let ny = -(clientY - cy) / maxR;
    const mag = Math.hypot(nx, ny);
    if (mag > 1) {
      nx /= mag;
      ny /= mag;
    }

    this.aim.spinX = Math.round(nx * 100) / 100;
    this.aim.spinY = Math.round(ny * 100) / 100;
    this.updateSpinUI();
    this.emitAim(false);
  }

  syncPowerFromSlider(forceEmit = false) {
    const pct = Math.max(5, Math.min(100, Number(this.powerSlider.value) || 45));
    this.aim.power = pct / 100;
    this.powerPercent.textContent = `${pct}%`;
    this.emitAim(forceEmit);
  }

  bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.canInteract()) return;
      if (this.activeCanvasPointerId !== null) return;
      this.activeCanvasPointerId = e.pointerId;
      this.lastPointerAngle = null;
      this.pendingPlacePoint = null;
      trySetPointerCapture(this.canvas, e.pointerId);
      this.handleCanvasPointer(e, true);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activeCanvasPointerId) return;
      this.handleCanvasPointer(e, false);
    });

    const endCanvasDrag = (e) => {
      if (this.activeCanvasPointerId === null) return;
      if (e && e.pointerId !== undefined && e.pointerId !== this.activeCanvasPointerId) return;
      this.activeCanvasPointerId = null;
      this.lastPointerAngle = null;
      if (this.pendingPlacePoint) {
        const { x, y } = this.pendingPlacePoint;
        this.pendingPlacePoint = null;
        this.emitPlaceCue(x, y, true);
      } else {
        this.emitAim(true);
      }
    };
    this.canvas.addEventListener('pointerup', endCanvasDrag);
    this.canvas.addEventListener('pointercancel', endCanvasDrag);
    this.canvas.addEventListener('lostpointercapture', endCanvasDrag);

    this.powerSlider.addEventListener('input', () => this.syncPowerFromSlider(false));
    this.powerSlider.addEventListener('change', () => this.syncPowerFromSlider(true));

    this.fineAimBtn.addEventListener('click', () => {
      this.fineAim = !this.fineAim;
      this.fineAimBtn.setAttribute('aria-pressed', String(this.fineAim));
      this.fineAimBtn.textContent = this.fineAim ? 'Fine Aim: On' : 'Fine Aim: Off';
    });

    this.shootBtn.addEventListener('click', () => {
      if (!this.canInteract()) return;
      const { game } = this.getState();
      if (game.phase !== 'aiming') return;
      this.onShoot(this.getAim());
    });

    this.confirmCueBtn.addEventListener('click', () => {
      if (!this.canInteract()) return;
      this.onConfirmCue();
    });

    this.spinPad.addEventListener('pointerdown', (e) => {
      if (!this.canInteract()) return;
      if (this.activeSpinPointerId !== null) return;
      this.activeSpinPointerId = e.pointerId;
      trySetPointerCapture(this.spinPad, e.pointerId);
      this.updateSpinFromPointer(e.clientX, e.clientY);
    });

    this.spinPad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activeSpinPointerId) return;
      this.updateSpinFromPointer(e.clientX, e.clientY);
    });

    const endSpinDrag = (e) => {
      if (this.activeSpinPointerId === null) return;
      if (e && e.pointerId !== undefined && e.pointerId !== this.activeSpinPointerId) return;
      this.activeSpinPointerId = null;
      this.emitAim(true);
    };
    this.spinPad.addEventListener('pointerup', endSpinDrag);
    this.spinPad.addEventListener('pointercancel', endSpinDrag);
    this.spinPad.addEventListener('lostpointercapture', endSpinDrag);

    this.spinPad.addEventListener('keydown', (e) => {
      if (!this.canInteract()) return;
      const step = 0.15;
      let changed = false;
      if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') {
        this.aim.spinY = Math.min(1, this.aim.spinY + step);
        changed = true;
      } else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') {
        this.aim.spinY = Math.max(-1, this.aim.spinY - step);
        changed = true;
      } else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') {
        this.aim.spinX = Math.min(1, this.aim.spinX + step);
        changed = true;
      } else if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') {
        this.aim.spinX = Math.max(-1, this.aim.spinX - step);
        changed = true;
      }
      if (changed) {
        e.preventDefault();
        const mag = Math.hypot(this.aim.spinX, this.aim.spinY);
        if (mag > 1) {
          this.aim.spinX /= mag;
          this.aim.spinY /= mag;
        }
        this.updateSpinUI();
        this.emitAim(true);
      }
    });

    this.resetSpinBtn.addEventListener('click', () => this.resetSpin());

    // Keyboard aiming and shooting shortcuts when not typing in an input or dialog.
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (document.querySelector('dialog[open]')) return;
      if (!this.canInteract()) return;

      const { game } = this.getState();
      if (game.phase === 'placing_cue') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.onConfirmCue();
        }
        return;
      }

      if (game.phase !== 'aiming') return;

      const angleStep = (this.fineAim || e.shiftKey) ? 0.0045 : 0.022;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.aim.angle -= angleStep;
        this.emitAim(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.aim.angle += angleStep;
        this.emitAim(false);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const nextPct = Math.min(100, Math.round(this.aim.power * 100) + 5);
        this.aim.power = nextPct / 100;
        this.powerSlider.value = String(nextPct);
        this.powerPercent.textContent = `${nextPct}%`;
        this.emitAim(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextPct = Math.max(5, Math.round(this.aim.power * 100) - 5);
        this.aim.power = nextPct / 100;
        this.powerSlider.value = String(nextPct);
        this.powerPercent.textContent = `${nextPct}%`;
        this.emitAim(false);
      } else if (e.key === ' ' && document.activeElement !== this.shootBtn) {
        e.preventDefault();
        this.onShoot(this.getAim());
      }
    });
  }
}
