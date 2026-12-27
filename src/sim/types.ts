export type DamageType = 'kinetic' | 'explosive' | 'energy' | 'fire' | 'cold';
export type Dir = 0 | 1 | 2 | 3; // north (-z), east (+x), south (+z), west (-x)
export type Phase = 'order' | 'sector' | 'build' | 'wave' | 'won' | 'lost';
export type TargetMode = 'first' | 'last' | 'strong' | 'near';
export type Spec = 'a' | 'b';

export type TraitId = 'plain' | 'highland' | 'ore' | 'wreck' | 'field' | 'tar';
export type ShapeId = 'base' | 'straight' | 'bend' | 'detour' | 'snake' | 'loop' | 'fork' | 'branch' | 'cross';

export interface Sector {
  cx: number; cz: number;
  dir: Dir; mirror: boolean;
  shape: ShapeId; trait: TraitId; seed: number;
  /** Which exit of which earlier sector this one continues. */
  parent: number; parentExit: number;
}
export interface SectorOption extends Sector { length: number; exits: number; bonus: number }

export interface Cell {
  x: number; z: number; sector: number;
  kind: 'road' | 'build' | 'rock' | 'core';
  h: 0 | 1 | 2;
  ore: boolean; field: boolean; tar: boolean;
}

export interface Tower {
  id: number; type: string; x: number; z: number;
  level: number; specs: Spec[]; mode: TargetMode;
  spent: number; damage: number; kills: number;
}

/** Live part of a tower. Rebuilt every wave and never saved. */
export interface TowerRun {
  t: Tower; cd: number; aim: number; aimPitch: number; jam: number; heat: number; shots: number;
  target: number; boost: number; active: boolean; age: number; drones: Drone[];
}
export interface Drone { x: number; y: number; z: number; vx: number; vy: number; vz: number; cd: number; target: number; phase: number; dive: number }

export interface TowerStats {
  damage: number; rate: number; range: number; minRange: number; splash: number;
  chain: number; count: number; income: number;
}

export interface Enemy {
  id: number; kind: string; elite: boolean; boss: boolean; fly: boolean;
  hp: number; maxHp: number; shield: number; maxShield: number; armor: number;
  speed: number; route: number; s: number; off: number;
  x: number; y: number; z: number; px: number; py: number; pz: number; heading: number;
  chill: number; freeze: number; freezeCd: number; burn: number; burnT: number; shock: number; stun: number;
  reactCd: number; hitBy: number; timer: number; phase: number; hidden: number; rush: number;
  dead: boolean; age: number; bounty: number; leak: number; lastHit: number; pull: number; pullCd: number;
  /** Falls with every push and stun, so nothing can be held in place forever. */
  grip: number;
  drag: number; brittle: boolean; burnSrc: TowerRun | null;
}

export interface Shell {
  id: number; kind: 'shell' | 'bomblet' | 'dive';
  x0: number; y0: number; z0: number; x1: number; z1: number;
  t: number; dur: number; arc: number; damage: number; splash: number; src: TowerRun; heavy: boolean;
}
export interface GroundFire { x: number; z: number; r: number; t: number; dps: number; src: TowerRun }
export interface Strike { x: number; z: number; t: number }
export interface Eruption { x: number; z: number; t: number }

export interface WaveGroup { kind: string; count: number; gap: number; delay: number; breach: number; elite: number }
export interface WavePlan { n: number; groups: WaveGroup[]; boss: string | null; blizzard: boolean }

export interface RunStats { kills: number; reactions: number; leaks: number; earned: number; built: number; time: number; perfect: number; intel: number }

/** Everything that survives a reload. Plain data only. */
export interface RunState {
  version: 1;
  seed: number; rng: number; world: string; commander: string; threat: number;
  wave: number; phase: Phase; endless: boolean;
  credits: number; hp: number; maxHp: number;
  sectors: Sector[]; towers: Tower[]; nextId: number;
  blueprints: string[]; orders: string[]; pool: string[];
  choices: string[]; extraOrders: number; rerolls: number;
  options: SectorOption[]; plan: WavePlan;
  charge: number; charges: number; firstBuilt: boolean;
  stats: RunStats;
  /** Intel already handed out for this run, so nothing is paid twice. */
  paid: number;
}

export type GameEvent =
  | { t: 'shot'; tower: TowerRun; x: number; y: number; z: number; enemy: number; crit?: boolean }
  | { t: 'launch'; tower: TowerRun; shell: Shell }
  | { t: 'nova'; tower: TowerRun; r: number }
  | { t: 'chain'; tower: TowerRun; points: { x: number; y: number; z: number }[]; big: boolean }
  | { t: 'rail'; tower: TowerRun; x: number; z: number; hits: number }
  | { t: 'pull'; tower: TowerRun; r: number }
  | { t: 'drone'; x: number; y: number; z: number; tx: number; ty: number; tz: number }
  | { t: 'boom'; x: number; y: number; z: number; r: number; kind: 'shell' | 'plasma' | 'strike' | 'core' | 'dive' | 'erupt' | 'frost' }
  | { t: 'react'; kind: ReactionId; x: number; y: number; z: number; r: number }
  | { t: 'hit'; enemy: Enemy; amount: number; type: DamageType; shielded: boolean; heavy: boolean }
  | { t: 'death'; enemy: Enemy; type: DamageType }
  | { t: 'spawn'; enemy: Enemy }
  | { t: 'leak'; enemy: Enemy; amount: number }
  | { t: 'jam'; tower: TowerRun; from: { x: number; y: number; z: number } | null }
  | { t: 'shield' | 'heal' | 'burrow' | 'surface' | 'charge' | 'bossphase' | 'thaw' | 'freeze'; enemy: Enemy }
  | { t: 'warn'; x: number; z: number; r: number; time: number; kind: 'strike' | 'erupt' }
  | { t: 'ability'; id: string; x: number; z: number; r: number }
  | { t: 'build' | 'upgrade' | 'spec' | 'sell'; tower: Tower }
  | { t: 'credits'; amount: number; x: number; y: number; z: number }
  | { t: 'sector'; index: number }
  | { t: 'wavestart' | 'waveend' | 'won' | 'lost' | 'boss' | 'dirty' };

export type ReactionId = 'thermal' | 'shatter' | 'plasma' | 'conduct';
