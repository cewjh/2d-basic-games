import { resolveHpDisplayMode } from '@games/core';
import {
  getShieldOrbitRadius,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH
} from '../sim/physics';
import { isTeamBattle, resolveTeamColorMap } from '../sim/scenario';
import type { ArenaPickup, FighterState, ProjectileState, SimState, WeaponId } from '../sim/types';
import {
  ARMED_WEAPON_IDS,
  getEffectiveArcWidth,
  getEffectiveBlastRadius,
  getEffectiveDamage,
  getEffectiveReach,
  getEffectiveSpinSpeed,
  getEffectiveVolleyCount,
  WEAPON_SPECS
} from '../sim/weapons';
import { AvatarCache } from './assets';
import type { FxSystem } from './particles';

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export class WeaponBallRenderer {
  private readonly avatarCache = new AvatarCache();

  preloadAvatars(fighters: readonly { avatarUrl?: string }[]): void {
    for (const f of fighters) {
      if (f.avatarUrl) {
        this.avatarCache.preload(f.avatarUrl);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, state: SimState, fx: FxSystem): void {
    const teamBattle = isTeamBattle(state.fighters);
    const teamColors = teamBattle ? resolveTeamColorMap(state.fighters) : new Map<string, string>();

    ctx.save();
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // 1. Broadcast Carbon Backdrop
    ctx.fillStyle = '#0D0E11';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    this.drawStageGrid(ctx);

    // 2. Top Broadcast Header (y = 24..340)
    this.drawTopHud(ctx, state, teamBattle, teamColors);

    // 3. Arena + Entities (with camera shake)
    const shake = fx.getShakeOffset();
    ctx.save();
    ctx.translate(shake.x, shake.y);

    this.drawArena(ctx, state);
    this.drawPickups(ctx, state.pickups, state.elapsedSec);
    fx.renderUnderFighters(ctx, state);

    for (const fighter of state.fighters) {
      if (!fighter.alive) {
        continue;
      }
      this.drawWeapon(ctx, fighter, fx.getSwingTrail(fighter.id));
    }

    for (const fighter of state.fighters) {
      if (!fighter.alive) {
        continue;
      }
      this.drawFighterBall(ctx, fighter, teamBattle, teamColors);
    }

    for (const proj of state.projectiles) {
      this.drawProjectile(ctx, proj);
    }

    fx.renderOverFighters(ctx);

    if (state.phase === 'intro_wheel' && state.introWheel) {
      this.drawIntroWheelOverlay(ctx, state);
    } else if (state.phase === 'countdown') {
      this.drawCountdownOverlay(ctx, state);
    } else if (state.phase === 'finished') {
      this.drawMatchResultOverlay(ctx, state);
    }

    ctx.restore();

    // 4. Bottom Fighter Stats Grid (y = 1335..1745) — leaves 1760..1920 clear for dock
    this.drawBottomStats(ctx, state, teamBattle, teamColors);

    ctx.restore();
  }

  private drawStageGrid(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(243, 244, 246, 0.05)';
    for (let x = 36; x < LOGICAL_WIDTH; x += 36) {
      for (let y = 36; y < LOGICAL_HEIGHT; y += 36) {
        ctx.fillRect(x, y, 2, 2);
      }
    }
    ctx.restore();
  }

  private drawTopHud(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    teamBattle: boolean,
    teamColors: ReadonlyMap<string, string>
  ): void {
    const padX = 44;
    const cardW = LOGICAL_WIDTH - padX * 2;
    drawRoundedRect(ctx, padX, 34, cardW, 298, 22);
    ctx.fillStyle = '#14161B';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2E3342';
    ctx.stroke();

    // Scenario Title & Badges
    ctx.fillStyle = '#F3F4F6';
    ctx.font = "700 44px 'Chakra Petch', sans-serif";
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(state.scenario.name.toUpperCase(), padX + 28, 60, cardW - 250);

    // Timer (right aligned, tabular)
    ctx.textAlign = 'right';
    ctx.font = "700 46px 'JetBrains Mono', monospace";
    ctx.fillStyle = state.phase === 'finished' ? '#10B981' : '#F3F4F6';
    ctx.fillText(formatTimer(state.fightElapsedSec), padX + cardW - 28, 56);

    // Pills row
    const pills: Array<{ text: string; bg: string; border: string; fg: string }> = [
      {
        text: state.scenario.weaponMode === 'pickup' ? 'PICKUP MODE' : 'FIXED LOADOUT',
        bg: 'rgba(245, 158, 11, 0.14)',
        border: '#F59E0B',
        fg: '#F59E0B'
      }
    ];
    if (state.scenario.mode === 'custom') {
      pills.push({
        text: 'CUSTOM',
        bg: 'rgba(6, 182, 212, 0.14)',
        border: '#06B6D4',
        fg: '#06B6D4'
      });
    }
    if (state.scenario.introWheel) {
      pills.push({
        text: 'INTRO WHEEL',
        bg: 'rgba(255, 77, 46, 0.14)',
        border: '#FF4D2E',
        fg: '#FF4D2E'
      });
    }
    if (state.arena.shrinkArena) {
      pills.push({
        text: `ARENA ${Math.round(state.arena.size)}px`,
        bg: 'rgba(16, 185, 129, 0.14)',
        border: '#10B981',
        fg: '#10B981'
      });
    }

    let pillX = padX + 28;
    const pillY = 122;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = "700 20px 'JetBrains Mono', monospace";
    for (const pill of pills) {
      const textW = ctx.measureText(pill.text).width;
      const pw = textW + 26;
      drawRoundedRect(ctx, pillX, pillY, pw, 36, 10);
      ctx.fillStyle = pill.bg;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = pill.border;
      ctx.stroke();
      ctx.fillStyle = pill.fg;
      ctx.fillText(pill.text, pillX + 13, pillY + 19);
      pillX += pw + 10;
    }

    // Alive counter & Seed
    const aliveCount = state.fighters.filter((f) => f.alive).length;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#A4ACB9';
    ctx.font = "600 22px 'JetBrains Mono', monospace";
    ctx.fillText(
      `ALIVE ${aliveCount}/${state.fighters.length}  ·  SEED #${state.scenario.seed}`,
      padX + cardW - 28,
      140
    );

    // Combined HP balance bar across teams/fighters
    const barX = padX + 28;
    const barY = 192;
    const barW = cardW - 56;
    const barH = 34;

    drawRoundedRect(ctx, barX, barY, barW, barH, 10);
    ctx.fillStyle = '#1B1E26';
    ctx.fill();

    const totalAliveHp = state.fighters.reduce((sum, f) => sum + Math.max(0, f.hp), 0);
    if (totalAliveHp > 0) {
      ctx.save();
      drawRoundedRect(ctx, barX, barY, barW, barH, 10);
      ctx.clip();

      if (teamBattle) {
        const teamHp = new Map<string, number>();
        for (const f of state.fighters) {
          if (f.hp <= 0) {
            continue;
          }
          teamHp.set(f.team, (teamHp.get(f.team) ?? 0) + f.hp);
        }
        const teamEntries = [...teamHp.entries()];
        let cursorX = barX;
        for (let i = 0; i < teamEntries.length; i += 1) {
          const [team, hpSum] = teamEntries[i]!;
          const segW = (hpSum / totalAliveHp) * barW;
          const teamColor = teamColors.get(team) ?? '#FF4D2E';
          ctx.fillStyle = teamColor;
          ctx.fillRect(cursorX, barY, segW + 1, barH);

          if (i > 0) {
            ctx.fillStyle = '#0D0E11';
            ctx.fillRect(cursorX - 1, barY, 2, barH);
          }

          if (teamEntries.length <= 4 && segW >= 110) {
            const label = `${team} ${Math.ceil(hpSum)}`;
            ctx.font = "700 16px 'JetBrains Mono', monospace";
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineWidth = 4;
            ctx.strokeStyle = 'rgba(13, 14, 17, 0.85)';
            ctx.strokeText(label, cursorX + segW * 0.5, barY + barH * 0.5 + 1, segW - 14);
            ctx.fillStyle = '#F3F4F6';
            ctx.fillText(label, cursorX + segW * 0.5, barY + barH * 0.5 + 1, segW - 14);
          }

          cursorX += segW;
        }
      } else {
        let cursorX = barX;
        for (const f of state.fighters) {
          if (f.hp <= 0) {
            continue;
          }
          const segW = (f.hp / totalAliveHp) * barW;
          ctx.fillStyle = f.color;
          ctx.fillRect(cursorX, barY, segW + 1, barH);
          cursorX += segW;
        }
      }

      ctx.restore();
    }

    drawRoundedRect(ctx, barX, barY, barW, barH, 10);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2E3342';
    ctx.stroke();

    // Sub-status line
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = "600 24px 'Plus Jakarta Sans', sans-serif";
    ctx.fillStyle = '#A4ACB9';
    const phaseLabel =
      state.phase === 'intro_wheel'
        ? 'Silah çarkı dönüyor...'
        : state.phase === 'countdown'
          ? 'Dövüş başlamak üzere'
          : state.phase === 'fighting'
            ? `${state.scenario.arena.gravityEnabled ? 'Gravity ON' : 'Zero-G Arena'} · Lead Changes: ${state.leadChanges}`
            : `Kazanan: ${state.summary?.winnerLabel ?? 'Berabere'}`;
    ctx.fillText(phaseLabel, barX, 278);

    ctx.textAlign = 'right';
    ctx.font = "600 22px 'JetBrains Mono', monospace";
    ctx.fillStyle = '#7A8294';
    ctx.fillText('120 Hz DETERMINISTIC', padX + cardW - 28, 278);
  }

  private drawArena(ctx: CanvasRenderingContext2D, state: SimState): void {
    const a = state.arena;
    const initHalf = a.initialSize * 0.5;
    const initLeft = a.centerX - initHalf;
    const initTop = a.centerY - initHalf;

    // Outer initial boundary & danger zone when shrunk
    if (a.size < a.initialSize - 1) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 77, 46, 0.08)';
      ctx.fillRect(initLeft, initTop, a.initialSize, a.initialSize);
      ctx.strokeStyle = 'rgba(255, 77, 46, 0.35)';
      ctx.setLineDash([12, 10]);
      ctx.lineWidth = 2;
      ctx.strokeRect(initLeft, initTop, a.initialSize, a.initialSize);
      ctx.restore();
    }

    // Active Arena Floor
    ctx.save();
    ctx.fillStyle = '#14161B';
    ctx.fillRect(a.left, a.top, a.size, a.size);

    // Subtle Arena Grid
    ctx.strokeStyle = 'rgba(243, 244, 246, 0.04)';
    ctx.lineWidth = 1.5;
    const step = 80;
    for (let x = a.left + step; x < a.right; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, a.top);
      ctx.lineTo(x, a.bottom);
      ctx.stroke();
    }
    for (let y = a.top + step; y < a.bottom; y += step) {
      ctx.beginPath();
      ctx.moveTo(a.left, y);
      ctx.lineTo(a.right, y);
      ctx.stroke();
    }

    // Arena Perimeter
    ctx.strokeStyle = a.shrinkArena ? '#FF4D2E' : '#3C4254';
    ctx.lineWidth = 5;
    ctx.strokeRect(a.left, a.top, a.size, a.size);
    ctx.restore();
  }

  private drawPickups(ctx: CanvasRenderingContext2D, pickups: readonly ArenaPickup[], timeSec: number): void {
    for (const p of pickups) {
      const spec = WEAPON_SPECS[p.weaponId];
      const pulse = 1 + Math.sin(timeSec * 6) * 0.08;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(pulse, pulse);

      ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 10, 0, Math.PI * 2);
      ctx.fill();

      drawRoundedRect(ctx, -p.radius, -p.radius, p.radius * 2, p.radius * 2, 10);
      ctx.fillStyle = '#1B1E26';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = spec.color;
      ctx.stroke();

      ctx.fillStyle = spec.color;
      ctx.font = "700 16px 'Chakra Petch', sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.name.slice(0, 3).toUpperCase(), 0, 1);
      ctx.restore();
    }
  }

  private drawWeapon(
    ctx: CanvasRenderingContext2D,
    fighter: FighterState,
    swingTrail: readonly number[]
  ): void {
    const spec = WEAPON_SPECS[fighter.weaponId];

    if (fighter.weaponId === 'unarmed') {
      const speed = Math.hypot(fighter.vx, fighter.vy);
      if (speed > 380) {
        ctx.save();
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 10]);
        ctx.beginPath();
        ctx.arc(fighter.x, fighter.y, fighter.radius + 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      return;
    }

    if (fighter.weaponId === 'shield') {
      const orbitR = getShieldOrbitRadius(fighter);
      const halfArc = getEffectiveArcWidth(fighter) * 0.5;
      const start = fighter.weaponAngle - halfArc;
      const end = fighter.weaponAngle + halfArc;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.28)';
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.arc(fighter.x, fighter.y, orbitR, start, end);
      ctx.stroke();

      ctx.strokeStyle = spec.color;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(fighter.x, fighter.y, orbitR, start, end);
      ctx.stroke();

      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(fighter.x, fighter.y, orbitR + 3, start + 0.08, end - 0.08);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const reach = getEffectiveReach(fighter);
    const totalR = fighter.radius + reach;

    // Motion blur trail for fast melee
    if (swingTrail.length > 1 && (fighter.weaponId === 'dagger' || fighter.weaponId === 'sword' || fighter.weaponId === 'scythe')) {
      for (let i = 0; i < swingTrail.length - 1; i += 1) {
        const ang = swingTrail[i]!;
        const alpha = ((i + 1) / swingTrail.length) * 0.22;
        ctx.save();
        ctx.translate(fighter.x, fighter.y);
        ctx.rotate(ang);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = spec.color;
        ctx.lineWidth = spec.bladeWidth * 0.7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(fighter.radius * 0.75, 0);
        ctx.lineTo(totalR, 0);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.save();
    ctx.translate(fighter.x, fighter.y);
    ctx.rotate(fighter.weaponAngle);

    switch (fighter.weaponId) {
      case 'sword': {
        const aura = Math.min(1, fighter.scaling.damageBonus / 6);
        if (aura > 0) {
          ctx.shadowColor = '#FF4D2E';
          ctx.shadowBlur = 10 + aura * 18;
        }
        // Crossguard
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(fighter.radius - 2, -16, 8, 32);
        // Tapered Blade
        ctx.fillStyle = spec.color;
        ctx.beginPath();
        ctx.moveTo(fighter.radius + 5, -9);
        ctx.lineTo(totalR - 14, -6);
        ctx.lineTo(totalR, 0);
        ctx.lineTo(totalR - 14, 6);
        ctx.lineTo(fighter.radius + 5, 9);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#FFE4E6';
        ctx.lineWidth = 2;
        ctx.stroke();
        break;
      }
      case 'dagger': {
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(fighter.radius - 2, -10, 6, 20);
        ctx.fillStyle = spec.color;
        ctx.beginPath();
        ctx.moveTo(fighter.radius + 4, -6);
        ctx.lineTo(totalR, 0);
        ctx.lineTo(fighter.radius + 4, 6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#DCFCE7';
        ctx.lineWidth = 2;
        ctx.stroke();
        break;
      }
      case 'spear': {
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(fighter.radius * 0.7, 0);
        ctx.lineTo(totalR - 22, 0);
        ctx.stroke();

        ctx.fillStyle = spec.color;
        ctx.beginPath();
        ctx.moveTo(totalR - 24, -10);
        ctx.lineTo(totalR + 4, 0);
        ctx.lineTo(totalR - 24, 10);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#CFFAFE';
        ctx.lineWidth = 2;
        ctx.stroke();
        break;
      }
      case 'scythe': {
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(fighter.radius * 0.75, 0);
        ctx.lineTo(totalR - 10, 0);
        ctx.stroke();

        ctx.fillStyle = spec.color;
        ctx.beginPath();
        ctx.moveTo(totalR - 12, -4);
        ctx.quadraticCurveTo(totalR + 12, 18, totalR - 26, 38);
        ctx.quadraticCurveTo(totalR - 4, 14, totalR - 18, 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#F3E8FF';
        ctx.lineWidth = 2;
        ctx.stroke();
        break;
      }
      case 'bow': {
        const bx = fighter.radius + 10;
        ctx.strokeStyle = spec.color;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(bx - 12, 0, 28, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();

        // Bowstring
        ctx.strokeStyle = '#F3F4F6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx - 5, -26);
        ctx.lineTo(bx - 12, 0);
        ctx.lineTo(bx - 5, 26);
        ctx.stroke();

        // Nocked Arrow
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(bx - 12, 0);
        ctx.lineTo(bx + 22, 0);
        ctx.stroke();
        break;
      }
      case 'staff': {
        const orbR = 11 + Math.min(8, fighter.scaling.blastRadiusBonus * 0.08);
        ctx.strokeStyle = '#78716C';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(fighter.radius * 0.75, 0);
        ctx.lineTo(totalR - 10, 0);
        ctx.stroke();

        ctx.shadowColor = spec.color;
        ctx.shadowBlur = 16;
        ctx.fillStyle = spec.color;
        ctx.beginPath();
        ctx.arc(totalR - 4, 0, orbR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#EFF6FF';
        ctx.beginPath();
        ctx.arc(totalR - 6, -2, orbR * 0.4, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }

    ctx.restore();
  }

  private drawFighterBall(
    ctx: CanvasRenderingContext2D,
    fighter: FighterState,
    teamBattle: boolean,
    teamColors: ReadonlyMap<string, string>
  ): void {
    const { x, y, radius } = fighter;
    const avatarImg = this.avatarCache.get(fighter.avatarUrl);
    const hpMode = resolveHpDisplayMode({
      avatarUrl: avatarImg ? fighter.avatarUrl : undefined,
      hpDisplay: fighter.hpDisplay
    });

    ctx.save();

    // Outer team/accent ring
    const ringColor = fighter.accentColor ?? (teamBattle ? teamColors.get(fighter.team) : undefined);
    if (ringColor) {
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x, y, radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ball Body or Clipped Avatar
    if (avatarImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.clip();

      const imgAspect = avatarImg.naturalWidth / Math.max(1, avatarImg.naturalHeight);
      const boxSize = radius * 2;
      let drawW = boxSize;
      let drawH = boxSize;
      if (imgAspect > 1) {
        drawW = boxSize * imgAspect;
      } else {
        drawH = boxSize / Math.max(0.1, imgAspect);
      }
      ctx.drawImage(avatarImg, x - drawW * 0.5, y - drawH * 0.5, drawW, drawH);
      ctx.restore();
    } else {
      const grad = ctx.createRadialGradient(
        x - radius * 0.3,
        y - radius * 0.3,
        radius * 0.15,
        x,
        y,
        radius
      );
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.22, fighter.color);
      grad.addColorStop(1, fighter.color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rim stroke
    ctx.strokeStyle = '#0D0E11';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = fighter.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, radius - 1.5, 0, Math.PI * 2);
    ctx.stroke();

    // Hit Flash
    if (fighter.hitFlashSec > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.85, fighter.hitFlashSec * 7)})`;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // HP Ring around outside if hpMode === 'ring'
    if (hpMode === 'ring') {
      const hpRatio = Math.max(0, Math.min(1, fighter.hp / Math.max(1, fighter.maxHp)));
      const ringR = radius + 8;
      ctx.strokeStyle = 'rgba(13, 14, 17, 0.85)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(x, y, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = hpRatio > 0.35 ? '#10B981' : '#FF4D2E';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(x, y, ringR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * hpRatio);
      ctx.stroke();
    }

    // HP Text Display
    const hpText = String(Math.ceil(fighter.hp));
    if (hpMode === 'center') {
      ctx.font = `700 ${Math.round(radius * 0.7)}px 'JetBrains Mono', monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(13, 14, 17, 0.92)';
      ctx.strokeText(hpText, x, y + 2);
      ctx.fillStyle = '#F3F4F6';
      ctx.fillText(hpText, x, y + 2);
    } else {
      // 'badge' or 'ring' compact bottom pill
      ctx.font = "700 22px 'JetBrains Mono', monospace";
      const tw = ctx.measureText(hpText).width;
      const pw = Math.max(46, tw + 18);
      const ph = 26;
      const py = y + radius - 6;
      drawRoundedRect(ctx, x - pw * 0.5, py, pw, ph, 999);
      ctx.fillStyle = '#0D0E11';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = fighter.color;
      ctx.stroke();
      ctx.fillStyle = '#F3F4F6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hpText, x, py + ph * 0.5 + 1);
    }

    // Poison stack badge
    if (fighter.poisonStacks > 0) {
      const badgeText = `PSN x${fighter.poisonStacks}`;
      ctx.font = "700 16px 'JetBrains Mono', monospace";
      const bw = ctx.measureText(badgeText).width + 14;
      const by = y - radius - 22;
      drawRoundedRect(ctx, x - bw * 0.5, by, bw, 22, 6);
      ctx.fillStyle = '#1B1E26';
      ctx.fill();
      ctx.strokeStyle = '#A855F7';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#E9D5FF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, x, by + 11);
    }

    ctx.restore();
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, proj: ProjectileState): void {
    ctx.save();
    if (proj.kind === 'arrow') {
      const angle = Math.atan2(proj.vy, proj.vx);
      ctx.translate(proj.x, proj.y);
      ctx.rotate(angle);
      ctx.strokeStyle = proj.color;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-18, 0);
      ctx.lineTo(12, 0);
      ctx.stroke();

      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(6, -6);
      ctx.lineTo(6, 6);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.shadowColor = proj.color;
      ctx.shadowBlur = 18;
      ctx.fillStyle = proj.color;
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFF7ED';
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, proj.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawIntroWheelOverlay(ctx: CanvasRenderingContext2D, state: SimState): void {
    const wheel = state.introWheel;
    if (!wheel) {
      return;
    }

    const cx = state.arena.centerX;
    const cy = state.arena.centerY - 40;
    const wheelR = 230;
    const slices = ARMED_WEAPON_IDS;
    const sliceAngle = (Math.PI * 2) / slices.length;

    ctx.save();
    ctx.fillStyle = 'rgba(13, 14, 17, 0.72)';
    ctx.fillRect(state.arena.left, state.arena.top, state.arena.size, state.arena.size);

    // Wheel Disc
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(wheel.wheelAngle);
    for (let i = 0; i < slices.length; i += 1) {
      const weaponId = slices[i]!;
      const spec = WEAPON_SPECS[weaponId];
      const a0 = i * sliceAngle;
      const a1 = a0 + sliceAngle;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, wheelR, a0, a1);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? '#1B1E26' : '#232732';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = spec.color;
      ctx.stroke();

      ctx.save();
      ctx.rotate(a0 + sliceAngle * 0.5);
      ctx.fillStyle = spec.color;
      ctx.font = "700 22px 'Chakra Petch', sans-serif";
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.name.toUpperCase(), wheelR - 22, 0);
      ctx.restore();
    }
    ctx.restore();

    // Outer Wheel Ring & Center Cap
    ctx.strokeStyle = '#F3F4F6';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, wheelR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#0D0E11';
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FF4D2E';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Top Pointer Needle
    ctx.fillStyle = '#FF4D2E';
    ctx.beginPath();
    ctx.moveTo(cx, cy - wheelR + 14);
    ctx.lineTo(cx - 18, cy - wheelR - 22);
    ctx.lineTo(cx + 18, cy - wheelR - 22);
    ctx.closePath();
    ctx.fill();

    // Reveal Strip below wheel
    const cols = Math.min(4, wheel.entries.length);
    const chipW = 200;
    const chipH = 54;
    const gap = 12;
    const rows = Math.ceil(wheel.entries.length / cols);
    const startY = cy + wheelR + 34;

    for (let i = 0; i < wheel.entries.length; i += 1) {
      const entry = wheel.entries[i]!;
      const row = Math.floor(i / cols);
      const col = i % cols;
      const itemsInRow = row === rows - 1 ? wheel.entries.length - row * cols : cols;
      const rowW = itemsInRow * chipW + (itemsInRow - 1) * gap;
      const x = cx - rowW * 0.5 + col * (chipW + gap);
      const y = startY + row * (chipH + 10);

      const weaponSpec = entry.revealed ? WEAPON_SPECS[entry.targetWeaponId] : null;
      drawRoundedRect(ctx, x, y, chipW, chipH, 10);
      ctx.fillStyle = '#14161B';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = weaponSpec ? weaponSpec.color : '#2E3342';
      ctx.stroke();

      ctx.fillStyle = '#A4ACB9';
      ctx.font = "600 15px 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(entry.fighterLabel, x + chipW * 0.5, y + 8);

      ctx.fillStyle = weaponSpec ? weaponSpec.color : '#7A8294';
      ctx.font = "700 18px 'Chakra Petch', sans-serif";
      ctx.fillText(weaponSpec ? weaponSpec.name.toUpperCase() : '???', x + chipW * 0.5, y + 28);
    }

    ctx.restore();
  }

  private drawCountdownOverlay(ctx: CanvasRenderingContext2D, state: SimState): void {
    const cx = state.arena.centerX;
    const cy = state.arena.centerY;
    const label = state.countdownRemainingSec > 0.25 ? 'HAZIR' : 'BAŞLA!';

    ctx.save();
    drawRoundedRect(ctx, cx - 140, cy - 48, 280, 96, 18);
    ctx.fillStyle = 'rgba(13, 14, 17, 0.85)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FF4D2E';
    ctx.stroke();

    ctx.fillStyle = '#F3F4F6';
    ctx.font = "700 44px 'Chakra Petch', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 2);
    ctx.restore();
  }

  private drawMatchResultOverlay(ctx: CanvasRenderingContext2D, state: SimState): void {
    const summary = state.summary;
    if (!summary) {
      return;
    }
    const cx = state.arena.centerX;
    const cy = state.arena.centerY;
    const winner = summary.winnerId
      ? state.fighters.find((f) => f.id === summary.winnerId)
      : undefined;
    const accent = winner?.color ?? '#10B981';

    ctx.save();
    drawRoundedRect(ctx, cx - 260, cy - 125, 520, 250, 22);
    ctx.fillStyle = 'rgba(13, 14, 17, 0.92)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = accent;
    ctx.stroke();

    ctx.fillStyle = '#10B981';
    ctx.font = "700 22px 'JetBrains Mono', monospace";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('MATCH COMPLETE', cx, cy - 96);

    ctx.fillStyle = '#F3F4F6';
    ctx.font = "700 48px 'Chakra Petch', sans-serif";
    ctx.fillText(summary.winnerLabel.toUpperCase(), cx, cy - 52);

    ctx.fillStyle = '#A4ACB9';
    ctx.font = "600 24px 'JetBrains Mono', monospace";
    ctx.fillText(
      `SÜRE ${summary.durationSec.toFixed(1)}s  ·  LEAD CHANGES ${summary.leadChanges}`,
      cx,
      cy + 20
    );

    const topDealer = Object.values(summary.statsPerFighter).sort(
      (a, b) => b.damageDealt - a.damageDealt
    )[0];
    if (topDealer) {
      ctx.fillStyle = '#F59E0B';
      ctx.font = "600 22px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(
        `En Yüksek Hasar: ${topDealer.label} (${topDealer.damageDealt} DMG · ${topDealer.parries} Parry)`,
        cx,
        cy + 66
      );
    }

    ctx.restore();
  }

  private drawBottomStats(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    teamBattle: boolean,
    teamColors: ReadonlyMap<string, string>
  ): void {
    const fighters = state.fighters;
    const count = fighters.length;
    const padX = 44;
    const totalW = LOGICAL_WIDTH - padX * 2;
    const topY = 1335;
    const maxH = 408;

    const cols = count > 8 ? 3 : 2;
    const rows = Math.max(1, Math.ceil(count / cols));
    const gapX = cols === 3 ? 10 : 14;
    const gapY = rows >= 4 ? 10 : 14;
    const cardW = (totalW - gapX * (cols - 1)) / cols;
    const cardH = Math.min(180, (maxH - gapY * (rows - 1)) / rows);

    const isThreeCol = cols === 3;
    const nameFontSize = isThreeCol ? 18 : rows >= 4 ? 22 : 26;
    const detailFontSize = isThreeCol ? 14 : rows >= 4 ? 17 : 20;
    const hpFontSize = isThreeCol ? 18 : rows >= 4 ? 22 : 26;
    const swatchRadius = isThreeCol ? 8 : 11;
    const swatchOffsetX = isThreeCol ? 22 : 26;
    const textStartX = isThreeCol ? 38 : 46;

    for (let i = 0; i < count; i += 1) {
      const f = fighters[i]!;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padX + col * (cardW + gapX);
      const y = topY + row * (cardH + gapY);
      const teamColor = teamBattle ? (teamColors.get(f.team) ?? f.accentColor ?? f.color) : f.color;

      ctx.save();
      drawRoundedRect(ctx, x, y, cardW, cardH, 14);
      ctx.fillStyle = f.alive ? '#14161B' : 'rgba(20, 22, 27, 0.55)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = f.alive ? f.color : '#2E3342';
      ctx.stroke();

      if (!f.alive) {
        ctx.globalAlpha = 0.52;
      }

      if (teamBattle) {
        ctx.save();
        drawRoundedRect(ctx, x, y, cardW, cardH, 14);
        ctx.clip();
        ctx.fillStyle = teamColor;
        ctx.fillRect(x, y, 6, cardH);
        ctx.restore();
      }

      // Color swatch
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.arc(x + swatchOffsetX, y + cardH * 0.34, swatchRadius, 0, Math.PI * 2);
      ctx.fill();

      // HP numeric (measure first to bound label width cleanly)
      const hpLabel = `${Math.ceil(f.hp)}/${f.maxHp}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#F3F4F6';
      ctx.font = `700 ${hpFontSize}px 'JetBrains Mono', monospace`;
      const hpWidth = ctx.measureText(hpLabel).width;
      ctx.fillText(hpLabel, x + cardW - 14, y + cardH * 0.34);

      // Name
      const maxLabelW = Math.max(40, cardW - textStartX - hpWidth - 22);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#F3F4F6';
      ctx.font = `700 ${nameFontSize}px 'Plus Jakarta Sans', sans-serif`;
      ctx.fillText(f.label, x + textStartX, y + cardH * 0.32, maxLabelW);

      // Weapon + Scaling (+ Team tag on right when teamBattle)
      const weaponSpec = WEAPON_SPECS[f.weaponId];
      const scaleDetail = this.formatScalingMetric(f);
      let teamTagW = 0;
      if (teamBattle) {
        ctx.font = `700 ${Math.max(12, detailFontSize - 2)}px 'JetBrains Mono', monospace`;
        teamTagW = Math.min(isThreeCol ? 72 : 110, ctx.measureText(f.team).width);
        ctx.textAlign = 'right';
        ctx.fillStyle = teamColor;
        ctx.fillText(f.team, x + cardW - 14, y + cardH * 0.62, isThreeCol ? 72 : 110);
      }

      const maxDetailW = Math.max(40, cardW - textStartX - (teamBattle ? teamTagW + 24 : 18));
      ctx.textAlign = 'left';
      ctx.fillStyle = weaponSpec.color;
      ctx.font = `600 ${detailFontSize}px 'JetBrains Mono', monospace`;
      ctx.fillText(`${weaponSpec.name} · ${scaleDetail}`, x + textStartX, y + cardH * 0.62, maxDetailW);

      // Mini HP bar
      const barX = x + 16;
      const barW = cardW - 32;
      const barY = y + cardH - 16;
      const ratio = Math.max(0, Math.min(1, f.hp / Math.max(1, f.maxHp)));
      drawRoundedRect(ctx, barX, barY, barW, 8, 4);
      ctx.fillStyle = '#232732';
      ctx.fill();
      if (ratio > 0) {
        drawRoundedRect(ctx, barX, barY, Math.max(8, barW * ratio), 8, 4);
        ctx.fillStyle = f.color;
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private formatScalingMetric(fighter: FighterState): string {
    const id: WeaponId = fighter.weaponId;
    switch (id) {
      case 'sword':
        return `${getEffectiveDamage(fighter).toFixed(0)} DMG`;
      case 'dagger':
        return `${getEffectiveSpinSpeed(fighter).toFixed(1)} r/s`;
      case 'spear':
        return `${Math.round(getEffectiveReach(fighter))}px`;
      case 'shield':
        return `${Math.round((getEffectiveArcWidth(fighter) * 180) / Math.PI)}°`;
      case 'scythe':
        return `+${fighter.scaling.poisonStackBonus} PSN`;
      case 'bow':
        return `${getEffectiveVolleyCount(fighter)}x ARW`;
      case 'staff':
        return `${Math.round(getEffectiveBlastRadius(fighter))}px AoE`;
      case 'unarmed':
        return `+${Math.round(fighter.scaling.maxSpeedBonus)} SPD`;
    }
  }
}
