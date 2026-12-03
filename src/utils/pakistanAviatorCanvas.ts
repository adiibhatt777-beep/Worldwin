/**
 * Draws a crisp Pakistan Flag background and a Pakistani Air Force fighter jet
 * (JF-17 style) on the Aviator radar canvas while preserving high contrast for live multipliers.
 */

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerRadius: number,
  innerRadius: number,
  rotationRad: number
) {
  let rot = rotationRad;
  const step = Math.PI / spikes;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i += 1) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const x = cx + Math.cos(rot) * r;
    const y = cy + Math.sin(rot) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
    rot += step;
  }
  ctx.closePath();
}

export function drawPakistanFlagBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();

  // Official proportions: 1/4 white hoist band on left, 3/4 deep Pakistan green field on right
  const hoistW = w * 0.24;

  // White hoist strip (slightly softened for dark-salon legibility)
  ctx.fillStyle = 'rgba(241, 245, 249, 0.24)';
  ctx.fillRect(0, 0, hoistW, h);

  // Pakistan Green field
  const greenGrad = ctx.createLinearGradient(hoistW, 0, w, h);
  greenGrad.addColorStop(0, '#025928');
  greenGrad.addColorStop(0.55, '#01411C');
  greenGrad.addColorStop(1, '#012B12');
  ctx.fillStyle = greenGrad;
  ctx.fillRect(hoistW, 0, w - hoistW, h);

  // Subtle flag fabric vertical folds
  const foldGrad = ctx.createLinearGradient(0, 0, w, 0);
  foldGrad.addColorStop(0.0, 'rgba(255,255,255,0.06)');
  foldGrad.addColorStop(0.24, 'rgba(0,0,0,0.14)');
  foldGrad.addColorStop(0.45, 'rgba(255,255,255,0.07)');
  foldGrad.addColorStop(0.68, 'rgba(0,0,0,0.16)');
  foldGrad.addColorStop(0.88, 'rgba(255,255,255,0.05)');
  foldGrad.addColorStop(1.0, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = foldGrad;
  ctx.fillRect(0, 0, w, h);

  // White Crescent & 5-pointed Star centered in the green field
  const fieldCenterX = hoistW + (w - hoistW) * 0.5;
  const fieldCenterY = h * 0.5;
  const baseRadius = Math.min(w - hoistW, h) * 0.28;

  // Crescent: outer white circle minus offset inner circle using an offscreen/even-odd or layered fill
  // Using clean two-arc crescent path (or green inner cutout matching background)
  ctx.save();
  ctx.translate(fieldCenterX, fieldCenterY);

  // Subtle radial glow behind crescent & star
  const emblemGlow = ctx.createRadialGradient(0, 0, baseRadius * 0.2, 0, 0, baseRadius * 1.6);
  emblemGlow.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
  emblemGlow.addColorStop(1, 'rgba(1, 65, 28, 0)');
  ctx.fillStyle = emblemGlow;
  ctx.beginPath();
  ctx.arc(0, 0, baseRadius * 1.6, 0, Math.PI * 2);
  ctx.fill();

  // Outer crescent circle
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.beginPath();
  ctx.arc(-baseRadius * 0.08, baseRadius * 0.06, baseRadius, 0, Math.PI * 2);
  ctx.fill();

  // Inner cutout shifted up-right along ~45 deg to form Pakistan crescent
  ctx.fillStyle = '#01411C';
  ctx.beginPath();
  ctx.arc(baseRadius * 0.22, -baseRadius * 0.2, baseRadius * 0.84, 0, Math.PI * 2);
  ctx.fill();

  // 5-pointed star tucked inside crescent opening
  ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
  drawStar(
    ctx,
    baseRadius * 0.48,
    -baseRadius * 0.42,
    5,
    baseRadius * 0.34,
    baseRadius * 0.14,
    -Math.PI / 2 - 0.3
  );
  ctx.fill();
  ctx.restore();

  // Dark contrast vignette so live multiplier text stays ultra-crisp
  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.15, w * 0.5, h * 0.5, w * 0.72);
  vignette.addColorStop(0, 'rgba(3, 14, 9, 0.42)');
  vignette.addColorStop(1, 'rgba(2, 10, 6, 0.68)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);

  // Subtle radar grid
  ctx.strokeStyle = 'rgba(229, 193, 108, 0.12)';
  ctx.lineWidth = 1;
  const stepX = w > 600 ? 60 : 52;
  const stepY = h > 220 ? 44 : 36;
  for (let x = 40; x < w; x += stepX) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 28; y < h; y += stepY) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawPakistaniJet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 1,
  angle = -0.34
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Supersonic afterburner exhaust flame
  const flameGrad = ctx.createLinearGradient(-40, 2, -16, 2);
  flameGrad.addColorStop(0, 'rgba(251, 191, 36, 0)');
  flameGrad.addColorStop(0.55, 'rgba(249, 115, 22, 0.85)');
  flameGrad.addColorStop(0.85, '#FDE047');
  flameGrad.addColorStop(1, '#FFFFFF');
  ctx.fillStyle = flameGrad;
  ctx.beginPath();
  ctx.moveTo(-17, -1);
  ctx.lineTo(-42, 2);
  ctx.lineTo(-17, 5);
  ctx.closePath();
  ctx.fill();

  // Tall Pakistani Green vertical tail stabilizer with white crescent mark
  ctx.fillStyle = '#015826';
  ctx.strokeStyle = '#E5C16C';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-17, 0);
  ctx.lineTo(-22, -14);
  ctx.lineTo(-12, -14);
  ctx.lineTo(-4, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tiny white crescent dot on vertical tail fin
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-15, -8.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#015826';
  ctx.beginPath();
  ctx.arc(-14.2, -9.2, 1.7, 0, Math.PI * 2);
  ctx.fill();

  // Upper swept delta wing
  ctx.fillStyle = '#01662E';
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-9, -1);
  ctx.lineTo(-14, -10);
  ctx.lineTo(4, -2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Main sleek fighter fuselage (Silver-White PAF livery + Green racing stripe)
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#01411C';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-19, 0); // tail exhaust top
  ctx.lineTo(6, -3.5); // spine
  ctx.lineTo(25, 1.5); // sharp supersonic nose cone
  ctx.lineTo(6, 5.5); // belly
  ctx.lineTo(-19, 4.5); // tail exhaust bottom
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Pakistan Green fuselage stripe
  ctx.fillStyle = '#016B30';
  ctx.beginPath();
  ctx.moveTo(-17, 1.2);
  ctx.lineTo(14, 1.2);
  ctx.lineTo(18, 2.5);
  ctx.lineTo(-17, 3.2);
  ctx.closePath();
  ctx.fill();

  // Lower main delta wing
  ctx.fillStyle = '#E2E8F0';
  ctx.strokeStyle = '#01411C';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-11, 3);
  ctx.lineTo(-16, 15);
  ctx.lineTo(-4, 15);
  ctx.lineTo(9, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // PAF Green/White roundel on main wing
  ctx.fillStyle = '#01662E';
  ctx.beginPath();
  ctx.arc(-4.5, 9.5, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-4.5, 9.5, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // Bubble fighter cockpit canopy
  ctx.fillStyle = '#38BDF8';
  ctx.strokeStyle = '#E0F2FE';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(9, -1.6, 6.2, 2.2, 0.08, Math.PI, 0);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}
