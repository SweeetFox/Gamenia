import { useEffect, useReducer, useRef } from 'react';

/**
 * requestAnimationFrame loop. `step(dt)` receives seconds since the last frame (clamped so a
 * backgrounded app doesn't explode the simulation). Return value of the hook forces a re-render
 * each frame for games that keep their world in a ref.
 */
export function useGameLoop(step: (dt: number) => void, running: boolean) {
  const stepRef = useRef(step);
  stepRef.current = step;
  const [, force] = useReducer((x: number) => (x + 1) % 1_000_000, 0);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 1 / 60;
      last = t;
      stepRef.current(dt);
      force();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running]);
}

export { rng, shuffle } from './random';
