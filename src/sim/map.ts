import type { Cell, Dir, Sector, SectorOption, ShapeId, TraitId } from './types.ts';
import { Rng } from './rng.ts';

/** Cells along one side of a sector. */
export const SIZE = 7;
const DX = [0, 1, 0, -1] as const;
const DZ = [-1, 0, 1, 0] as const;

type Pt = readonly [number, number];
interface Shape { name: string; exits: { dir: Dir; path: Pt[] }[]; weight: number; from: number }

/** Joins corner points into a full list of cells. */
function trace(...corners: Pt[]): Pt[] {
  const out: Pt[] = [corners[0]!];
  for (let i = 1; i < corners.length; i++) {
    let [x, z] = corners[i - 1]!;
    const [tx, tz] = corners[i]!;
    while (x !== tx || z !== tz) { x += Math.sign(tx - x); z += Math.sign(tz - z); out.push([x, z]); }
  }
  return out;
}

/** Roads are written with the entrance (the side facing the base) at the bottom, cell 3,6. */
export const SHAPES: Record<ShapeId, Shape> = {
  base: { name: 'База', weight: 0, from: 0, exits: [{ dir: 0, path: trace([3, 1], [3, 0]) }] },
  straight: { name: 'Прямая', weight: 5, from: 1, exits: [{ dir: 0, path: trace([3, 6], [3, 0]) }] },
  bend: { name: 'Поворот', weight: 7, from: 1, exits: [{ dir: 3, path: trace([3, 6], [3, 3], [0, 3]) }] },
  detour: { name: 'Обход', weight: 8, from: 1, exits: [{ dir: 0, path: trace([3, 6], [3, 5], [1, 5], [1, 1], [3, 1], [3, 0]) }] },
  snake: { name: 'Змейка', weight: 6, from: 2, exits: [{ dir: 0, path: trace([3, 6], [3, 5], [1, 5], [1, 3], [5, 3], [5, 1], [3, 1], [3, 0]) }] },
  loop: { name: 'Петля', weight: 6, from: 2, exits: [{ dir: 3, path: trace([3, 6], [3, 5], [5, 5], [5, 1], [1, 1], [1, 3], [0, 3]) }] },
  fork: {
    name: 'Развилка', weight: 4, from: 3, exits: [
      { dir: 3, path: trace([3, 6], [3, 3], [0, 3]) },
      { dir: 1, path: trace([3, 6], [3, 3], [6, 3]) }],
  },
  branch: {
    name: 'Ответвление', weight: 4, from: 3, exits: [
      { dir: 0, path: trace([3, 6], [3, 0]) },
      { dir: 3, path: trace([3, 6], [3, 3], [0, 3]) }],
  },
  cross: {
    name: 'Перекрёсток', weight: 2, from: 7, exits: [
      { dir: 0, path: trace([3, 6], [3, 0]) },
      { dir: 3, path: trace([3, 6], [3, 3], [0, 3]) },
      { dir: 1, path: trace([3, 6], [3, 3], [6, 3]) }],
  },
};

export const TRAITS: Record<TraitId, { name: string; desc: string; weight: number }> = {
  plain: { name: 'Равнина', desc: 'Много места под башни', weight: 5 },
  highland: { name: 'Плато', desc: 'Высоты: +12% дальности за уровень', weight: 5 },
  ore: { name: 'Рудная жила', desc: 'Три клетки руды под буровую', weight: 4 },
  wreck: { name: 'Обломки корабля', desc: 'Ещё один приказ сразу, но мало места', weight: 2.5 },
  field: { name: 'Энергополе', desc: 'Башня на узле стреляет на 25% чаще', weight: 4 },
  tar: { name: 'Вязкий грунт', desc: 'Рой идёт здесь на 25% медленнее', weight: 4 },
};

export const cellKey = (x: number, z: number): number => (x + 2048) * 4096 + (z + 2048);
const chunkKey = (cx: number, cz: number): string => `${cx},${cz}`;

export function toWorld(s: Sector, [x, z]: Pt): Pt {
  let lx = s.mirror ? SIZE - 1 - x : x;
  let lz = z;
  for (let i = 0; i < s.dir; i++) [lx, lz] = [SIZE - 1 - lz, lx];
  return [s.cx * SIZE + lx, s.cz * SIZE + lz];
}
function exitDir(s: Sector, dir: Dir): Dir {
  const d = s.mirror && dir % 2 === 1 ? 4 - dir : dir;
  return ((d + s.dir) % 4) as Dir;
}

/** The way from a breach to the base. `s` counts cells walked from the breach. */
export class Route {
  cells: Pt[]; length: number; air: { x: number; z: number; dx: number; dz: number; length: number };
  entry: Pt; dir: Dir; sector: number; blocked: boolean; id: string;

  constructor(cells: Pt[], entry: Pt, dir: Dir, sector: number, blocked: boolean, id: string) {
    this.cells = cells; this.length = cells.length; this.entry = entry;
    this.dir = dir; this.sector = sector; this.blocked = blocked; this.id = id;
    const d = Math.hypot(entry[0] - 3, entry[1] - 3);
    this.air = { x: entry[0], z: entry[1], dx: (3 - entry[0]) / d, dz: (3 - entry[1]) / d, length: Math.max(1, d - 1.5) };
  }

  /** Road position: each cell is a curve from edge to edge through its centre. */
  at(s: number, off: number, out: { x: number; z: number; heading: number }): void {
    const c = Math.max(0, Math.min(this.length - 1e-4, s));
    const i = Math.floor(c);
    const t = c - i;
    const cell = this.cells[i]!;
    const prev = i > 0 ? this.cells[i - 1]! : this.entry;
    const next = i < this.length - 1 ? this.cells[i + 1]! : ([3, 2] as Pt);
    const ax = (prev[0] + cell[0]) / 2, az = (prev[1] + cell[1]) / 2;
    const bx = (next[0] + cell[0]) / 2, bz = (next[1] + cell[1]) / 2;
    const u = 1 - t;
    const tx = 2 * u * (cell[0] - ax) + 2 * t * (bx - cell[0]);
    const tz = 2 * u * (cell[1] - az) + 2 * t * (bz - cell[1]);
    const len = Math.hypot(tx, tz) || 1;
    out.x = u * u * ax + 2 * u * t * cell[0] + t * t * bx - (tz / len) * off;
    out.z = u * u * az + 2 * u * t * cell[1] + t * t * bz + (tx / len) * off;
    out.heading = Math.atan2(tx, tz);
  }
}

/** Everything derived from the list of sectors. */
export class GameMap {
  cells = new Map<number, Cell>();
  routes: Route[] = [];
  chunks = new Map<string, number>();
  sectors: Sector[];

  constructor(sectors: Sector[]) {
    this.sectors = sectors;
    sectors.forEach((s, i) => { this.chunks.set(chunkKey(s.cx, s.cz), i); this.fill(s, i); });
    this.findRoutes();
  }

  get(x: number, z: number): Cell | undefined { return this.cells.get(cellKey(x, z)); }
  hasChunk(cx: number, cz: number): boolean { return this.chunks.has(chunkKey(cx, cz)); }

  add(s: Sector): void {
    this.sectors.push(s);
    this.chunks.set(chunkKey(s.cx, s.cz), this.sectors.length - 1);
    this.fill(s, this.sectors.length - 1);
    this.findRoutes();
  }

  private fill(s: Sector, index: number): void {
    const rng = new Rng(s.seed);
    const road = new Set<number>();
    for (const e of SHAPES[s.shape].exits) for (const p of e.path) { const [x, z] = toWorld(s, p); road.add(cellKey(x, z)); }

    const hills: { x: number; z: number; r: number }[] = [];
    const hillCount = s.trait === 'highland' ? 4 : s.shape === 'base' ? 1 : 2;
    for (let i = 0; i < hillCount; i++) hills.push({ x: rng.range(0, 7), z: rng.range(0, 7), r: s.trait === 'highland' ? rng.range(1.6, 2.6) : rng.range(0.9, 1.7) });
    const rockChance = s.trait === 'wreck' ? 0.45 : s.trait === 'plain' ? 0.05 : 0.14;

    const free: Cell[] = [];
    for (let lz = 0; lz < SIZE; lz++) for (let lx = 0; lx < SIZE; lx++) {
      const x = s.cx * SIZE + lx, z = s.cz * SIZE + lz;
      const cell: Cell = { x, z, sector: index, kind: 'build', h: 0, ore: false, field: false, tar: false };
      const roll = rng.next();
      if (road.has(cellKey(x, z))) { cell.kind = 'road'; cell.tar = s.trait === 'tar'; }
      else if (s.shape === 'base' && lx >= 2 && lx <= 4 && lz >= 2 && lz <= 4) cell.kind = 'core';
      else {
        let h = 0;
        for (const hill of hills) if (Math.hypot(lx - hill.x, lz - hill.z) < hill.r) h++;
        cell.h = Math.min(2, h) as 0 | 1 | 2;
        if (roll < rockChance && s.shape !== 'base') cell.kind = 'rock';
        else free.push(cell);
      }
      this.cells.set(cellKey(x, z), cell);
    }

    const nearRoad = (c: Cell): boolean => {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (road.has(cellKey(c.x + dx, c.z + dz))) return true;
      return false;
    };
    rng.shuffle(free);
    const ore = s.trait === 'ore' ? 3 : s.shape === 'base' ? 1 : s.trait === 'plain' && rng.chance(0.4) ? 1 : 0;
    // Ore sits away from the road when it can, so a drill does not take a firing position.
    const far = free.filter((c) => !nearRoad(c));
    for (const c of [...far, ...free.filter(nearRoad)].slice(0, ore)) c.ore = true;
    if (s.trait === 'field') for (const c of free.filter((f) => nearRoad(f) && !f.ore).slice(0, 3)) c.field = true;
  }

  /** Cells of a sector from the base side to one exit, in world space. */
  private legs(s: Sector, exit: number): Pt[] { return SHAPES[s.shape].exits[exit]!.path.map((p) => toWorld(s, p)); }

  private findRoutes(): void {
    const taken = new Set(this.sectors.map((s) => `${s.parent}:${s.parentExit}`));
    this.routes = [];
    this.sectors.forEach((s, index) => SHAPES[s.shape].exits.forEach((e, exit) => {
      if (taken.has(`${index}:${exit}`)) return;
      let cells: Pt[] = [];
      let i = index, x = exit;
      while (i >= 0) {
        const cur = this.sectors[i]!;
        cells = [...this.legs(cur, x), ...cells];
        x = cur.parentExit; i = cur.parent;
      }
      cells.reverse();
      const dir = exitDir(s, e.dir);
      const first = cells[0]!;
      const blocked = this.hasChunk(s.cx + DX[dir], s.cz + DZ[dir]);
      this.routes.push(new Route(cells, [first[0] + DX[dir], first[1] + DZ[dir]], dir, index, blocked, `${index}:${exit}`));
    }));
  }

  /** Up to three different ways to grow the map. Every option leaves its own exits free. */
  options(rng: Rng, wave: number, maxBreaches: number): SectorOption[] {
    const open = this.routes.filter((r) => !r.blocked);
    const claimed = new Map<string, string>();
    for (const r of open) { const s = this.sectors[r.sector]!; claimed.set(chunkKey(s.cx + DX[r.dir], s.cz + DZ[r.dir]), r.id); }

    const all: SectorOption[] = [];
    for (const r of open) {
      const from = this.sectors[r.sector]!;
      const cx = from.cx + DX[r.dir], cz = from.cz + DZ[r.dir];
      for (const id of Object.keys(SHAPES) as ShapeId[]) {
        const shape = SHAPES[id];
        if (!shape.weight || wave < shape.from) continue;
        if (this.routes.length + shape.exits.length - 1 > maxBreaches) continue;
        for (const mirror of [false, true]) {
          const s: Sector = { cx, cz, dir: r.dir, mirror, shape: id, trait: 'plain', seed: 0, parent: r.sector, parentExit: Number(r.id.split(':')[1]) };
          const clear = shape.exits.every((e) => {
            const d = exitDir(s, e.dir);
            const key = chunkKey(cx + DX[d], cz + DZ[d]);
            return !this.chunks.has(key) && (!claimed.has(key) || claimed.get(key) === r.id);
          });
          if (!clear) continue;
          const length = Math.round(shape.exits.reduce((n, e) => n + e.path.length, 0) / shape.exits.length);
          const extra = shape.exits.length - 1;
          all.push({ ...s, length, exits: shape.exits.length, bonus: extra ? extra * (50 + wave * 9) : 0 });
        }
      }
    }
    const out: SectorOption[] = [];
    const traits = Object.keys(TRAITS) as TraitId[];
    while (out.length < 3 && all.length) {
      const o = rng.weighted(all, (c) => SHAPES[c.shape].weight);
      o.trait = rng.weighted(traits.filter((t) => !out.some((p) => p.trait === t)), (t) => TRAITS[t].weight);
      o.seed = Math.floor(rng.next() * 2 ** 31);
      out.push(o);
      for (let i = all.length - 1; i >= 0; i--) if (all[i]!.shape === o.shape) all.splice(i, 1);
    }
    return out;
  }
}
