import classic1v1 from '../scenarios/1v1-classic.json';
import { FxSystem } from './render/particles';
import { BlockBreakerRenderer } from './render/renderer';
import { BlockBreakerEngine, type ScenarioConfig } from './sim';

function bootstrapMinimal(): void {
  const canvas = document.getElementById('bb-canvas') as HTMLCanvasElement | null;
  const ctx = canvas?.getContext('2d') ?? null;
  if (!canvas || !ctx) {
    return;
  }

  const scenario = classic1v1 as ScenarioConfig;
  const engine = new BlockBreakerEngine(scenario);
  const renderer = new BlockBreakerRenderer();
  const fx = new FxSystem();

  let lastTime = performance.now();
  const loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    engine.step(dt);
    const events = engine.drainEvents();
    const state = engine.getState();
    fx.consumeEvents(events, state);
    fx.update(dt, state);
    renderer.render(ctx, state, fx);
    window.requestAnimationFrame(loop);
  };

  renderer.render(ctx, engine.getState(), fx);
  window.requestAnimationFrame(loop);
}

bootstrapMinimal();
