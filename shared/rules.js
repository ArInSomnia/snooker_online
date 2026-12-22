import { COLOR_SPECS, CLEARANCE_ORDER } from './constants.js';
import { sanitizeCueId } from './cues.js';
import {
  createInitialBalls,
  cloneBalls,
  findDefaultCuePlacement,
  findRespotPosition,
  isValidCuePlacement,
  isSnookeredOnTargets
} from './physics.js';

export function getBallValue(ballId) {
  if (!ballId || ballId === 'cue') return 0;
  if (ballId.startsWith('red-')) return 1;
  return COLOR_SPECS[ballId]?.value || 0;
}

export function getBallLabel(ballId) {
  if (!ballId) return 'None';
  if (ballId === 'cue') return 'Cue Ball';
  if (ballId.startsWith('red-')) return 'Red';
  return COLOR_SPECS[ballId]?.label || ballId;
}

export function countRedsRemaining(balls) {
  let count = 0;
  for (const b of balls) {
    if (b.type === 'red' && !b.potted) count++;
  }
  return count;
}

export function findLowestClearanceIndex(balls) {
  for (let i = 0; i < CLEARANCE_ORDER.length; i++) {
    const ball = balls.find((b) => b.id === CLEARANCE_ORDER[i]);
    if (ball && !ball.potted) return i;
  }
  return -1;
}

export function computePointsRemaining(balls, targetPhase, clearanceIndex, respottedBlack) {
  if (respottedBlack) return 7;
  const reds = countRedsRemaining(balls);
  if (reds > 0) {
    const colorBonus = targetPhase === 'color' ? 7 : 0;
    return reds * 8 + 27 + colorBonus;
  }
  if (targetPhase === 'color') {
    return 7 + 27;
  }
  let sum = 0;
  for (let i = Math.max(0, clearanceIndex); i < CLEARANCE_ORDER.length; i++) {
    const ball = balls.find((b) => b.id === CLEARANCE_ORDER[i]);
    if (ball && !ball.potted) sum += ball.value;
  }
  return sum;
}

export function getLegalTargetIds(state) {
  const activeBalls = state.balls.filter((b) => !b.potted && b.id !== 'cue');
  if (state.freeBallActive) {
    return activeBalls.map((b) => b.id);
  }
  if (state.targetPhase === 'red') {
    return activeBalls.filter((b) => b.type === 'red').map((b) => b.id);
  }
  if (state.targetPhase === 'color') {
    if (state.nominatedColor) {
      return activeBalls.filter((b) => b.id === state.nominatedColor).map((b) => b.id);
    }
    return activeBalls.filter((b) => b.type !== 'red').map((b) => b.id);
  }
  const colorId = CLEARANCE_ORDER[state.clearanceIndex];
  return activeBalls.filter((b) => b.id === colorId).map((b) => b.id);
}

export function getTargetLabel(state) {
  if (state.phase === 'frame_over') return 'Frame Complete';
  if (state.respottedBlack) return 'Respotted Black (7)';
  if (state.freeBallActive) return 'Free Ball (any ball)';
  if (state.targetPhase === 'red') return 'Red (1)';
  if (state.targetPhase === 'color') {
    if (state.nominatedColor) {
      const spec = COLOR_SPECS[state.nominatedColor];
      return `${spec.label} (${spec.value})`;
    }
    return 'Any Color (2 to 7)';
  }
  const colorId = CLEARANCE_ORDER[state.clearanceIndex];
  const spec = COLOR_SPECS[colorId];
  return spec ? `${spec.label} (${spec.value})` : 'Clearance';
}

export function createFrameState({
  mode = 'practice',
  players = [],
  previousFrames = null,
  frameNumber = 1,
  startingTurnIndex = 0
}) {
  const normalizedPlayers = players.length > 0
    ? players.map((p, idx) => ({
        id: p.id,
        name: p.name,
        seat: idx,
        team: mode === 'teams' ? (p.team ?? (idx % 2)) : idx,
        cueId: sanitizeCueId(p.cueId)
      }))
    : [{ id: 'solo', name: 'Player 1', seat: 0, team: 0, cueId: sanitizeCueId(null) }];

  const safeStartTurn = normalizedPlayers.length > 0
    ? ((startingTurnIndex % normalizedPlayers.length) + normalizedPlayers.length) % normalizedPlayers.length
    : 0;

  const sides = mode === 'teams'
    ? [
        {
          index: 0,
          name: 'Team A',
          score: 0,
          framesWon: previousFrames?.[0] || 0,
          playerNames: normalizedPlayers.filter((p) => p.team === 0).map((p) => p.name)
        },
        {
          index: 1,
          name: 'Team B',
          score: 0,
          framesWon: previousFrames?.[1] || 0,
          playerNames: normalizedPlayers.filter((p) => p.team === 1).map((p) => p.name)
        }
      ]
    : normalizedPlayers.map((p, idx) => ({
        index: idx,
        name: p.name,
        score: 0,
        framesWon: previousFrames?.[idx] || 0,
        playerNames: [p.name]
      }));

  const balls = createInitialBalls();
  const state = {
    mode,
    frameNumber,
    players: normalizedPlayers,
    sides,
    turnIndex: safeStartTurn,
    targetPhase: 'red',
    clearanceIndex: 0,
    nominatedColor: null,
    phase: 'placing_cue',
    currentBreak: 0,
    highestBreak: { points: 0, playerName: '' },
    freeBallAvailable: false,
    freeBallActive: false,
    canPlayAgain: false,
    lastFoulPlayerIndex: null,
    respottedBlack: false,
    balls,
    winnerSideIndex: null,
    lastEvent: {
      type: 'info',
      text: `${normalizedPlayers[safeStartTurn].name} to break. Place cue ball in the D or confirm to shoot.`
    }
  };

  state.pointsRemaining = computePointsRemaining(balls, state.targetPhase, state.clearanceIndex, false);
  return state;
}

export function getActiveSideIndex(state) {
  const player = state.players[state.turnIndex];
  return player ? player.team : 0;
}

export function placeCueBall(state, x, y) {
  if (state.phase !== 'placing_cue') return false;
  if (!isValidCuePlacement(x, y, state.balls)) return false;
  const cue = state.balls.find((b) => b.id === 'cue');
  if (!cue) return false;
  cue.potted = false;
  cue.x = x;
  cue.y = y;
  return true;
}

export function confirmCueBallPlacement(state) {
  if (state.phase !== 'placing_cue') return false;
  const cue = state.balls.find((b) => b.id === 'cue');
  if (!cue || cue.potted || !isValidCuePlacement(cue.x, cue.y, state.balls)) {
    const fallback = findDefaultCuePlacement(state.balls);
    if (cue) {
      cue.potted = false;
      cue.x = fallback.x;
      cue.y = fallback.y;
    }
  }
  state.phase = 'aiming';
  const shooter = state.players[state.turnIndex];
  state.lastEvent = {
    type: 'info',
    text: `${shooter.name} to play. Target: ${getTargetLabel(state)}.`
  };
  return true;
}

export function nominateColor(state, colorId) {
  if (state.phase !== 'aiming' || state.targetPhase !== 'color') return false;
  if (colorId === null) {
    state.nominatedColor = null;
    return true;
  }
  if (!COLOR_SPECS[colorId]) return false;
  const ball = state.balls.find((b) => b.id === colorId);
  if (!ball || ball.potted) return false;
  state.nominatedColor = colorId;
  return true;
}

export function toggleFreeBall(state, enabled) {
  if (!state.freeBallAvailable || state.phase !== 'aiming') return false;
  state.freeBallActive = Boolean(enabled);
  const shooter = state.players[state.turnIndex];
  state.lastEvent = {
    type: 'info',
    text: state.freeBallActive
      ? `${shooter.name} nominated a Free Ball. Pot any ball for ${state.targetPhase === 'red' ? 1 : getBallValue(CLEARANCE_ORDER[state.clearanceIndex])} pt(s).`
      : `${shooter.name} cleared Free Ball nomination. Target: ${getTargetLabel(state)}.`
  };
  return true;
}

export function choosePlayAgain(state) {
  if (!state.canPlayAgain || state.lastFoulPlayerIndex === null) return false;
  state.turnIndex = state.lastFoulPlayerIndex;
  state.canPlayAgain = false;
  state.freeBallAvailable = false;
  state.freeBallActive = false;
  state.lastFoulPlayerIndex = null;
  const shooter = state.players[state.turnIndex];
  state.lastEvent = {
    type: 'info',
    text: `${shooter.name} was put back in to play again.`
  };
  return true;
}

export function concedeFrame(state, concedingSideIndex) {
  if (state.phase === 'frame_over') return false;
  let winnerIndex = 0;
  let bestScore = -Infinity;
  for (const side of state.sides) {
    if (state.sides.length > 1 && side.index === concedingSideIndex) continue;
    if (side.score > bestScore) {
      bestScore = side.score;
      winnerIndex = side.index;
    }
  }
  state.phase = 'frame_over';
  state.winnerSideIndex = winnerIndex;
  state.sides[winnerIndex].framesWon += 1;
  state.canPlayAgain = false;
  state.freeBallAvailable = false;
  state.freeBallActive = false;
  const concedingName = state.sides[concedingSideIndex]?.name || 'Player';
  const winnerName = state.sides[winnerIndex]?.name || 'Opponent';
  state.lastEvent = {
    type: 'frame_over',
    text: `${concedingName} conceded the frame. ${winnerName} wins.`
  };
  return true;
}

function getNextTurnIndex(state) {
  if (state.players.length <= 1) return 0;
  return (state.turnIndex + 1) % state.players.length;
}

function getFoulRecipientSideIndex(state, shooterTurnIndex) {
  const shooterSide = state.players[shooterTurnIndex].team;
  if (state.sides.length <= 1) return null;
  if (state.sides.length === 2) {
    return shooterSide === 0 ? 1 : 0;
  }
  const nextPlayer = state.players[(shooterTurnIndex + 1) % state.players.length];
  return nextPlayer.team;
}

function respotBall(balls, ballId) {
  const ball = balls.find((b) => b.id === ballId);
  if (!ball) return;
  const pos = findRespotPosition(ballId, balls);
  ball.potted = false;
  ball.x = pos.x;
  ball.y = pos.y;
  ball.vx = 0;
  ball.vy = 0;
  ball.spinX = 0;
  ball.spinY = 0;
}

function resolveFrameEndOrTie(state, balls) {
  let topScore = -Infinity;
  let leaders = [];
  for (const side of state.sides) {
    if (side.score > topScore) {
      topScore = side.score;
      leaders = [side.index];
    } else if (side.score === topScore) {
      leaders.push(side.index);
    }
  }

  if (leaders.length > 1 && state.sides.length > 1) {
    // Tied frame triggers sudden-death respotted black with ball-in-hand in the D.
    respotBall(balls, 'black');
    const cue = balls.find((b) => b.id === 'cue');
    const cuePos = findDefaultCuePlacement(balls);
    cue.potted = false;
    cue.x = cuePos.x;
    cue.y = cuePos.y;

    state.respottedBlack = true;
    state.targetPhase = 'clearance';
    state.clearanceIndex = 5;
    state.phase = 'placing_cue';
    state.turnIndex = getNextTurnIndex(state);
    state.currentBreak = 0;
    state.canPlayAgain = false;
    state.freeBallAvailable = false;
    state.freeBallActive = false;
    state.pointsRemaining = 7;
    state.lastEvent = {
      type: 'info',
      text: `Scores tied at ${topScore}! Respotted Black. ${state.players[state.turnIndex].name} to place cue ball in the D.`
    };
    return;
  }

  const winnerIndex = leaders[0] ?? 0;
  state.phase = 'frame_over';
  state.winnerSideIndex = winnerIndex;
  state.sides[winnerIndex].framesWon += 1;
  state.currentBreak = 0;
  state.canPlayAgain = false;
  state.freeBallAvailable = false;
  state.freeBallActive = false;
  state.pointsRemaining = 0;
  state.lastEvent = {
    type: 'frame_over',
    text: `Frame complete! ${state.sides[winnerIndex].name} wins with ${state.sides[winnerIndex].score} pts.`
  };
}

export function evaluateShot(prevState, events, finalBalls) {
  const state = {
    ...prevState,
    players: prevState.players.map((p) => ({ ...p })),
    sides: prevState.sides.map((s) => ({ ...s, playerNames: [...s.playerNames] })),
    highestBreak: { ...prevState.highestBreak },
    balls: cloneBalls(finalBalls)
  };

  const shooter = state.players[state.turnIndex];
  const shooterSideIndex = shooter.team;
  const potted = events.pottedBallIds || [];
  const firstHit = events.firstHitBallId;
  const cuePotted = potted.includes('cue');
  const pottedObjects = potted.filter((id) => id !== 'cue');

  const isFreeBallShot = state.freeBallActive;
  const wasRespottedBlack = state.respottedBlack;
  const redsBeforeShot = countRedsRemaining(prevState.balls);
  const onlyBlackRemained = wasRespottedBlack || (redsBeforeShot === 0 && state.targetPhase === 'clearance' && state.clearanceIndex === 5);

  let ballOnValue = 1;
  if (state.targetPhase === 'color') {
    ballOnValue = state.nominatedColor ? getBallValue(state.nominatedColor) : 4;
  } else if (state.targetPhase === 'clearance') {
    ballOnValue = getBallValue(CLEARANCE_ORDER[state.clearanceIndex]);
  }

  // Validate shot legality and gather foul reasons.
  const foulReasons = [];
  let maxPenalty = Math.max(4, ballOnValue);

  if (cuePotted) {
    foulReasons.push('in-off (cue ball potted)');
  }

  if (!firstHit) {
    foulReasons.push('miss (no ball struck)');
  } else {
    const firstHitValue = getBallValue(firstHit);
    if (!isFreeBallShot) {
      if (state.targetPhase === 'red' && !firstHit.startsWith('red-')) {
        foulReasons.push(`hit ${getBallLabel(firstHit)} instead of Red`);
        maxPenalty = Math.max(maxPenalty, firstHitValue);
      } else if (state.targetPhase === 'color') {
        if (firstHit.startsWith('red-')) {
          foulReasons.push('hit Red while on a Color');
        } else if (state.nominatedColor && firstHit !== state.nominatedColor) {
          foulReasons.push(`hit ${getBallLabel(firstHit)} instead of ${getBallLabel(state.nominatedColor)}`);
          maxPenalty = Math.max(maxPenalty, firstHitValue);
        }
      } else if (state.targetPhase === 'clearance') {
        const expected = CLEARANCE_ORDER[state.clearanceIndex];
        if (firstHit !== expected) {
          foulReasons.push(`hit ${getBallLabel(firstHit)} instead of ${getBallLabel(expected)}`);
          maxPenalty = Math.max(maxPenalty, firstHitValue);
        }
      }
    }
  }

  let effectiveColorTarget = state.nominatedColor;
  if (state.targetPhase === 'color' && !effectiveColorTarget && firstHit && !firstHit.startsWith('red-')) {
    effectiveColorTarget = firstHit;
  }

  for (const ballId of pottedObjects) {
    const val = getBallValue(ballId);
    if (isFreeBallShot) {
      const legalTarget = state.targetPhase === 'red'
        ? ballId.startsWith('red-')
        : (state.targetPhase === 'clearance' && ballId === CLEARANCE_ORDER[state.clearanceIndex]);
      if (ballId !== firstHit && !legalTarget) {
        foulReasons.push(`potted ${getBallLabel(ballId)}`);
        maxPenalty = Math.max(maxPenalty, val);
      }
    } else if (state.targetPhase === 'red') {
      if (!ballId.startsWith('red-')) {
        foulReasons.push(`potted ${getBallLabel(ballId)} while on Red`);
        maxPenalty = Math.max(maxPenalty, val);
      }
    } else if (state.targetPhase === 'color') {
      if (ballId.startsWith('red-') || ballId !== effectiveColorTarget) {
        foulReasons.push(`potted ${getBallLabel(ballId)}`);
        maxPenalty = Math.max(maxPenalty, val);
      }
    } else if (state.targetPhase === 'clearance') {
      const expected = CLEARANCE_ORDER[state.clearanceIndex];
      if (ballId !== expected) {
        foulReasons.push(`potted ${getBallLabel(ballId)} instead of ${getBallLabel(expected)}`);
        maxPenalty = Math.max(maxPenalty, val);
      }
    }
  }

  const isFoul = foulReasons.length > 0;
  state.nominatedColor = null;
  state.freeBallActive = false;
  state.freeBallAvailable = false;
  state.canPlayAgain = false;
  state.lastFoulPlayerIndex = null;

  if (isFoul) {
    // Respot any colors potted during a foul; potted reds remain off the table.
    for (const ballId of pottedObjects) {
      if (!ballId.startsWith('red-')) {
        respotBall(state.balls, ballId);
      }
    }

    const recipientSideIndex = getFoulRecipientSideIndex(state, state.turnIndex);
    if (recipientSideIndex !== null) {
      state.sides[recipientSideIndex].score += maxPenalty;
    }

    state.currentBreak = 0;

    if (onlyBlackRemained) {
      // On final black or respotted black, any foul ends the frame unless it creates a tie.
      if (wasRespottedBlack && recipientSideIndex !== null) {
        state.phase = 'frame_over';
        state.winnerSideIndex = recipientSideIndex;
        state.sides[recipientSideIndex].framesWon += 1;
        state.pointsRemaining = 0;
        state.lastEvent = {
          type: 'frame_over',
          text: `Foul on Respotted Black by ${shooter.name} (${foulReasons[0]}). ${state.sides[recipientSideIndex].name} wins the frame.`
        };
        return state;
      }
      resolveFrameEndOrTie(state, state.balls);
      return state;
    }

    const previousTurn = state.turnIndex;
    state.turnIndex = getNextTurnIndex(state);

    const redsLeft = countRedsRemaining(state.balls);
    if (redsLeft > 0) {
      state.targetPhase = 'red';
    } else {
      state.targetPhase = 'clearance';
      state.clearanceIndex = findLowestClearanceIndex(state.balls);
    }

    if (cuePotted) {
      const cue = state.balls.find((b) => b.id === 'cue');
      const pos = findDefaultCuePlacement(state.balls);
      cue.potted = false;
      cue.x = pos.x;
      cue.y = pos.y;
      state.phase = 'placing_cue';
    } else {
      state.phase = 'aiming';
    }

    if (state.mode !== 'practice') {
      state.canPlayAgain = true;
      state.lastFoulPlayerIndex = previousTurn;
      if (state.phase === 'aiming') {
        const nextTargets = getLegalTargetIds(state);
        state.freeBallAvailable = isSnookeredOnTargets(state.balls, nextTargets);
      }
    }

    state.pointsRemaining = computePointsRemaining(state.balls, state.targetPhase, state.clearanceIndex, false);
    const recipientText = recipientSideIndex !== null
      ? ` ${maxPenalty} pts awarded to ${state.sides[recipientSideIndex].name}.`
      : '';
    const freeBallNote = state.freeBallAvailable ? ' Free Ball available.' : '';
    state.lastEvent = {
      type: 'foul',
      text: `Foul by ${shooter.name}: ${foulReasons[0]}.${recipientText}${freeBallNote}`
    };
    return state;
  }

  // Legal shot with no balls potted ends the shooter's visit.
  if (pottedObjects.length === 0) {
    state.currentBreak = 0;
    state.turnIndex = getNextTurnIndex(state);

    if (wasRespottedBlack) {
      state.targetPhase = 'clearance';
      state.clearanceIndex = 5;
      state.phase = 'aiming';
      state.pointsRemaining = 7;
      state.lastEvent = {
        type: 'info',
        text: `${shooter.name} played safe on Respotted Black. ${state.players[state.turnIndex].name} to play.`
      };
      return state;
    }

    const redsLeft = countRedsRemaining(state.balls);
    if (redsLeft > 0) {
      state.targetPhase = 'red';
    } else {
      state.targetPhase = 'clearance';
      state.clearanceIndex = findLowestClearanceIndex(state.balls);
    }

    state.phase = 'aiming';
    state.pointsRemaining = computePointsRemaining(state.balls, state.targetPhase, state.clearanceIndex, false);
    state.lastEvent = {
      type: 'info',
      text: state.mode === 'practice'
        ? `No pot. Break ended. Target: ${getTargetLabel(state)}.`
        : `${shooter.name} ended visit. ${state.players[state.turnIndex].name} to play (${getTargetLabel(state)}).`
    };
    return state;
  }

  // Legal pot scored: tally points, respot colors where required, and advance target phase.
  let scored = 0;
  if (isFreeBallShot) {
    scored = ballOnValue * pottedObjects.length;
    if (firstHit && !firstHit.startsWith('red-')) {
      respotBall(state.balls, firstHit);
    }
  } else if (state.targetPhase === 'red') {
    scored = pottedObjects.length;
  } else if (state.targetPhase === 'color') {
    const colorId = pottedObjects[0];
    scored = getBallValue(colorId);
    respotBall(state.balls, colorId);
  } else {
    scored = getBallValue(pottedObjects[0]);
  }

  state.sides[shooterSideIndex].score += scored;
  state.currentBreak += scored;
  if (state.currentBreak > state.highestBreak.points) {
    state.highestBreak = { points: state.currentBreak, playerName: shooter.name };
  }

  if (wasRespottedBlack) {
    state.phase = 'frame_over';
    state.winnerSideIndex = shooterSideIndex;
    state.sides[shooterSideIndex].framesWon += 1;
    state.pointsRemaining = 0;
    state.lastEvent = {
      type: 'frame_over',
      text: `${shooter.name} potted the Respotted Black! ${state.sides[shooterSideIndex].name} wins the frame.`
    };
    return state;
  }

  if (state.targetPhase === 'red') {
    state.targetPhase = 'color';
  } else if (state.targetPhase === 'color') {
    const redsLeft = countRedsRemaining(state.balls);
    if (redsLeft > 0) {
      state.targetPhase = 'red';
    } else {
      state.targetPhase = 'clearance';
      state.clearanceIndex = findLowestClearanceIndex(state.balls);
    }
  } else {
    const nextColorIdx = findLowestClearanceIndex(state.balls);
    if (nextColorIdx === -1) {
      resolveFrameEndOrTie(state, state.balls);
      return state;
    }
    state.clearanceIndex = nextColorIdx;
  }

  state.phase = 'aiming';
  state.pointsRemaining = computePointsRemaining(state.balls, state.targetPhase, state.clearanceIndex, false);
  const pottedSummary = pottedObjects.length > 1
    ? `${pottedObjects.length} Reds`
    : getBallLabel(pottedObjects[0]);
  state.lastEvent = {
    type: 'score',
    text: `${shooter.name} potted ${pottedSummary} (+${scored}). Break: ${state.currentBreak}. Next: ${getTargetLabel(state)}.`
  };
  return state;
}
