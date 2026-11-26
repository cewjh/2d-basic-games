import classic1v1 from '../scenarios/1v1-classic.json';
import { FxSystem } from './render/particles';
import { WeaponBallRenderer } from './render/renderer';
import { WeaponBallEngine, type ScenarioConfig } from './sim';

const canvas = document.getElementById('wb-canvas') as HTMLCanvasElement | null;
const ctx = canvas?.getContext('2d') ?? null;

if (canvas && ctx) {
  const engine = new WeaponBallEngine(classic1v1 as ScenarioConfig);
  const renderer = new WeaponBallRenderer();
  const fx = new FxSystem();
  let lastTime = performance.now();

  const frame = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    engine.update(dt);
    const events = engine.drainEvents();
    const state = engine.getState();
    fx.consumeEvents(events, state);
    fx.update(dt, state);
    renderer.render(ctx, state, fx);
    window.requestAnimationFrame(frame);
  };

  window.requestAnimationFrame(frame);
}
