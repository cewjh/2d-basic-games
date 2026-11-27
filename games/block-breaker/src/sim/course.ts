import type { SeededRng } from '@games/core';
import type {
  BlockEntity,
  CourseConfig,
  LaneBounds,
  LayoutMode,
  RacerConfig,
  RampOrientation
} from './types';

export const VIEWPORT_X = 36;
export const VIEWPORT_Y = 184;
export const VIEWPORT_WIDTH = 1008;
export const VIEWPORT_HEIGHT = 1584;
export const LANE_GAP = 14;

export function resolveEffectiveLayoutMode(
  layoutMode: LayoutMode,
  racerCount: number
): LayoutMode {
  if (layoutMode === 'lanes-stacked' && racerCount !== 2) {
    return 'lanes-vertical';
  }
  return layoutMode;
}

export function computeCourseWorldMetrics(
  course: CourseConfig
): { finishY: number; worldHeight: number } {
  let cursorY = course.spawnZoneHeight;
  for (const layer of course.layers) {
    const rows = Math.max(1, layer.rows);
    cursorY += rows * (course.brickHeight + course.brickGap);
  }
  const finishY = cursorY + 104;
  const worldHeight = finishY + 128;
  return { finishY, worldHeight };
}

export function computeLaneLayouts(
  layoutMode: LayoutMode,
  racers: readonly RacerConfig[],
  course: CourseConfig
): LaneBounds[] {
  const effectiveMode = resolveEffectiveLayoutMode(layoutMode, racers.length);
  const { finishY, worldHeight } = computeCourseWorldMetrics(course);

  if (effectiveMode === 'shared-pit') {
    return [
      {
        laneIndex: 0,
        racerIds: racers.map((r) => r.id),
        viewportX: VIEWPORT_X,
        viewportY: VIEWPORT_Y,
        viewportWidth: VIEWPORT_WIDTH,
        viewportHeight: VIEWPORT_HEIGHT,
        worldWidth: VIEWPORT_WIDTH,
        worldHeight: Math.max(VIEWPORT_HEIGHT, worldHeight),
        finishY
      }
    ];
  }

  if (effectiveMode === 'lanes-stacked') {
    const stackedHeight = Math.floor((VIEWPORT_HEIGHT - LANE_GAP) / 2);
    return racers.slice(0, 2).map((racer, idx) => ({
      laneIndex: idx,
      racerIds: [racer.id],
      viewportX: VIEWPORT_X,
      viewportY: VIEWPORT_Y + idx * (stackedHeight + LANE_GAP),
      viewportWidth: VIEWPORT_WIDTH,
      viewportHeight: stackedHeight,
      worldWidth: VIEWPORT_WIDTH,
      worldHeight: Math.max(stackedHeight, worldHeight),
      finishY
    }));
  }

  // lanes-vertical
  const count = Math.max(1, racers.length);
  const totalGaps = LANE_GAP * (count - 1);
  const laneWidth = (VIEWPORT_WIDTH - totalGaps) / count;

  return racers.map((racer, idx) => ({
    laneIndex: idx,
    racerIds: [racer.id],
    viewportX: VIEWPORT_X + idx * (laneWidth + LANE_GAP),
    viewportY: VIEWPORT_Y,
    viewportWidth: laneWidth,
    viewportHeight: VIEWPORT_HEIGHT,
    worldWidth: laneWidth,
    worldHeight: Math.max(VIEWPORT_HEIGHT, worldHeight),
    finishY
  }));
}

export function generateLaneBlocks(
  laneIndex: number,
  laneWidth: number,
  course: CourseConfig,
  _rng?: SeededRng
): BlockEntity[] {
  const blocks: BlockEntity[] = [];
  const gap = Math.max(2, course.brickGap);
  const sidePad = gap;
  let cursorY = course.spawnZoneHeight;

  course.layers.forEach((layer, layerIndex) => {
    const cols = Math.max(1, layer.columns ?? course.columns);
    const usableWidth = Math.max(40, laneWidth - sidePad * 2 - gap * (cols - 1));
    const brickWidth = usableWidth / cols;
    const rows = Math.max(1, layer.rows);
    const pattern = layer.pattern ?? 'solid';

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        if (pattern === 'checker' && (row + col) % 2 === 1) {
          continue;
        }
        if (pattern === 'bumper-pockets' && row === 0 && col % 2 === 1) {
          continue;
        }
        if (pattern === 'ramp-alternating' && cols >= 4 && (row + col) % 3 === 2) {
          continue;
        }

        let blockKind = layer.kind;
        let blockHp = Math.max(1, Math.round(layer.hp));
        let orientation: RampOrientation | undefined =
          layer.kind === 'ramp' ? (layer.rampOrientation ?? 'left') : undefined;

        if (pattern === 'gate' && row === 0 && cols >= 3) {
          const mid = Math.floor(cols / 2);
          if (col === mid) {
            blockKind = 'normal';
            blockHp = Math.max(1, Math.round(layer.hp * 0.65));
          }
        }

        if (layer.kind === 'ramp') {
          if (pattern === 'ramp-left') {
            orientation = 'left';
          } else if (pattern === 'ramp-right') {
            orientation = 'right';
          } else if (pattern === 'ramp-alternating') {
            orientation = (row + col) % 2 === 0 ? 'left' : 'right';
          }
        }

        const x = sidePad + col * (brickWidth + gap);
        const y = cursorY + row * (course.brickHeight + gap);

        blocks.push({
          id: `b-${laneIndex}-${layerIndex}-${row}-${col}`,
          laneIndex,
          layerIndex,
          x,
          y,
          width: brickWidth,
          height: course.brickHeight,
          hp: blockHp,
          maxHp: blockHp,
          kind: blockKind,
          color: layer.color,
          orientation,
          alive: true
        });
      }
    }

    cursorY += rows * (course.brickHeight + gap);
  });

  return blocks;
}
