// The moving backdrop of the empty chat: a leopard's coat whose rosettes light up in a slow wave.
// Rosettes are split into layers by their place in the wave, so only layer opacity and position animate.
"use client";

import { useEffect, useRef } from "react";

const WIDTH = 1600;
const HEIGHT = 1000;
const LAYERS = 6;
const WAVE_SECONDS = 9;
const ROSETTE_SPACING = 74;
const SPOT_SPACING = 40;
const TRIES = 2600;

type Point = { x: number; y: number };

function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

function closedCurve(points: Point[]): string {
  const middle = (a: Point, b: Point) => `${((a.x + b.x) / 2).toFixed(1)} ${((a.y + b.y) / 2).toFixed(1)}`;
  const last = points[points.length - 1];
  const curves = points.map((p, i) => `Q${p.x.toFixed(1)} ${p.y.toFixed(1)} ${middle(p, points[(i + 1) % points.length])}`);
  return `M${middle(last, points[0])}${curves.join("")}Z`;
}

function placer(centre: Point, tilt: number, squash: number) {
  return (angle: number, radius: number): Point => {
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius * squash;
    return {
      x: centre.x + x * Math.cos(tilt) - y * Math.sin(tilt),
      y: centre.y + x * Math.sin(tilt) + y * Math.cos(tilt),
    };
  };
}

function blob(centre: Point, radius: number, random: () => number): string {
  const place = placer(centre, random() * Math.PI, 0.6 + random() * 0.25);
  return closedCurve(
    Array.from({ length: 6 }, (_, i) => place((i / 6) * Math.PI * 2, radius * (0.75 + random() * 0.5))),
  );
}

function rosette(centre: Point, random: () => number) {
  const radius = 21 + random() * 11;
  const place = placer(centre, random() * Math.PI, 0.72 + random() * 0.2);
  const pieces = 3 + Math.floor(random() * 2.4);
  let angle = random() * Math.PI * 2;
  let marks = "";
  for (let i = 0; i < pieces; i++) {
    const span = ((Math.PI * 2) / pieces) * (0.62 + random() * 0.22);
    const steps = 4;
    const outer: Point[] = [];
    const inner: Point[] = [];
    for (let k = 0; k <= steps; k++) {
      const thickness = radius * (0.16 + 0.3 * Math.sin((Math.PI * (k + 0.5)) / (steps + 1)) * (0.7 + random() * 0.6));
      const ring = radius * (0.9 + random() * 0.14);
      const at = angle + (span * k) / steps;
      outer.push(place(at, ring + thickness * 0.5));
      inner.unshift(place(at, ring - thickness * 0.7));
    }
    marks += closedCurve([...outer, ...inner]);
    angle += (Math.PI * 2) / pieces;
  }
  return { marks, centre: blob(centre, radius * 0.72, random) };
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

type Mark = { marks: string; centre?: string; strength: number };

function drawCoat(): Mark[][] {
  const random = seededRandom(20261222);
  const scatter = (fits: (spot: Point, placed: Point[]) => boolean) => {
    const placed: Point[] = [];
    for (let i = 0; i < TRIES; i++) {
      const spot = { x: random() * WIDTH, y: random() * HEIGHT };
      if (fits(spot, placed)) placed.push(spot);
    }
    return placed;
  };
  const clear = (spot: Point, others: Point[], gap: number) => others.every((o) => distance(o, spot) > gap);
  const rosettes = scatter((spot, placed) => clear(spot, placed, ROSETTE_SPACING));
  const small = scatter((spot, placed) => clear(spot, placed, SPOT_SPACING) && clear(spot, rosettes, 47));

  const layers: Mark[][] = Array.from({ length: LAYERS }, () => []);
  const add = (spot: Point, shape: Omit<Mark, "strength">) => {
    const wave = (spot.x * 0.75 + spot.y) / 900 + Math.sin(spot.x / 210) * 0.09;
    const fromCentre = Math.hypot((spot.x - WIDTH / 2) / (WIDTH / 2), (spot.y - HEIGHT / 2) / (HEIGHT / 2));
    layers[Math.floor((((wave % 1) + 1) % 1) * LAYERS)].push({
      ...shape,
      strength: Math.min(1, Math.max(0.07, (fromCentre - 0.32) * 1.2)),
    });
  };
  rosettes.forEach((spot) => add(spot, rosette(spot, random)));
  small.forEach((spot) => add(spot, { marks: blob(spot, 5 + random() * 4, random) }));
  return layers;
}

const COAT = drawCoat();

export function CoatBackdrop() {
  const coat = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const follow = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !coat.current) return;
      const x = (0.5 - e.clientX / window.innerWidth) * 28;
      const y = (0.5 - e.clientY / window.innerHeight) * 28;
      coat.current.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    };
    window.addEventListener("pointermove", follow, { passive: true });
    return () => window.removeEventListener("pointermove", follow);
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div ref={coat} className="absolute -inset-6 transition-transform duration-1000 ease-out motion-reduce:transform-none!">
        {COAT.map((rosettes, layer) => (
          <svg
            key={layer}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="xMidYMid slice"
            className="coat-layer absolute inset-0 size-full fill-primary"
            style={{ animationDelay: `${((layer / LAYERS - 1) * WAVE_SECONDS).toFixed(2)}s` }}
          >
            {rosettes.map((r) => (
              <g key={r.marks} opacity={r.strength}>
                {r.centre && <path d={r.centre} opacity={0.16} />}
                <path d={r.marks} />
              </g>
            ))}
          </svg>
        ))}
      </div>
    </div>
  );
}
