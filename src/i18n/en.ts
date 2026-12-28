/** English, the default language. The type of this object is what every other language has to fill in. */
export interface Named { name: string; desc: string }
export interface TowerText extends Named { role: string; specs: [Named, Named] }
export interface CommanderText { name: string; role: string; passive: string; ability: Named }
export interface WorldText { name: string; ruleName: string; rule: string }
type Words<T> = Record<string, T>;

const n = (k: number, one: string, many: string): string => `${k} ${k === 1 ? one : many}`;

export const en = {
  code: 'en', self: 'English', point: '.',

  towers: {
    gun: { name: 'Autocannon', role: 'Single target, ground and air', desc: 'Spins up its barrels: the longer it fires without a pause, the faster it gets.',
      specs: [{ name: 'Vulcan', desc: 'Fire rate climbs twice as far' }, { name: 'Armor piercer', desc: 'Hits strip armor from the target for good' }] },
    mortar: { name: 'Mortar', role: 'Blast on the ground', desc: 'Lobs shells ahead of the target. A heavy hit shatters frozen enemies.',
      specs: [{ name: 'Cluster', desc: 'The shell splits into five bombs' }, { name: 'Siege', desc: 'Double damage and a 0.7 s stun' }] },
    cryo: { name: 'Cryo emitter', role: 'Slows an area', desc: 'Waves of cold build up chill. At 100% the enemy freezes.',
      specs: [{ name: 'Permafrost', desc: 'Freezing lasts twice as long and spreads to neighbours' }, { name: 'Brittle', desc: 'Slowed enemies take 30% more damage' }] },
    tesla: { name: 'Arc coil', role: 'Chains through a group', desc: 'Lightning jumps between enemies and shocks them. Shields take double damage.',
      specs: [{ name: 'Storm front', desc: '5 more jumps with no loss of power' }, { name: 'Overload', desc: 'Every fourth bolt hits four times harder and stuns' }] },
    flamer: { name: 'Flamethrower', role: 'Burns up close', desc: 'A jet of fire hits everyone in the cone. Burning ignores armor.',
      specs: [{ name: 'Napalm', desc: 'Leaves burning pools on the road' }, { name: 'Blue flame', desc: 'Range +45%, burning is twice as strong' }] },
    laser: { name: 'Laser', role: 'Big targets', desc: 'A steady beam. Damage to one target grows up to four times.',
      specs: [{ name: 'Prism', desc: 'The beam splits to two more targets' }, { name: 'Burner', desc: 'Damage grows up to eight times, half of the heat stays when the target changes' }] },
    rail: { name: 'Railgun', role: 'Pierces a line', desc: 'The shot goes through everyone in line. A heavy hit.',
      specs: [{ name: 'Overpenetration', desc: 'Every enemy pierced makes the shot 25% stronger' }, { name: 'Hunter', desc: 'Triple damage to targets above 70% health' }] },
    hive: { name: 'Hangar', role: 'Drones, long range', desc: 'Three drones seek targets all around the tower on their own.',
      specs: [{ name: 'Squadron', desc: 'Six drones instead of three' }, { name: 'Kamikaze', desc: 'Drones dive and explode, the hangar builds new ones' }] },
    well: { name: 'Gravity well', role: 'Throws enemies back', desc: 'Every few seconds pulls enemies together and drags them back along the road.',
      specs: [{ name: 'Singularity', desc: 'The pull takes 7% of health (1.5% from bosses)' }, { name: 'Event horizon', desc: 'Enemies nearby are always 30% slower' }] },
    post: { name: 'Command post', role: 'Boosts neighbours', desc: 'Towers on the cells next to it deal more damage. Does not shoot.',
      specs: [{ name: 'Targeting', desc: 'Neighbours reach 25% further' }, { name: 'Ammo supply', desc: 'Neighbours fire 25% faster' }] },
    drill: { name: 'Drill rig', role: 'Credits every wave', desc: 'Stands only on ore. Brings credits after every wave.',
      specs: [{ name: 'Deep seam', desc: 'Income is 60% higher' }, { name: 'Export', desc: 'Every drill rig gives 1 intel per wave' }] },
  } as Words<TowerText>,

  enemies: {
    scarab: { name: 'Scarab', desc: 'Swarm infantry' }, mite: { name: 'Mite', desc: 'Small, comes in crowds' }, hound: { name: 'Hound', desc: 'Breaks into a sprint' },
    shell: { name: 'Shellback', desc: 'Armor soaks up weak hits' }, wasp: { name: 'Wasp', desc: 'Flies straight to the base' }, mender: { name: 'Mender', desc: 'Repairs its neighbours' },
    bulwark: { name: 'Bulwark', desc: 'Covers its neighbours with a shield' }, jammer: { name: 'Jammer', desc: 'Switches off the nearest tower' }, brood: { name: 'Broodmother', desc: 'Releases mites when it dies' },
    ram: { name: 'Ram', desc: 'Charges once half of its health is gone' }, colossus: { name: 'Colossus', desc: 'Raises a shield twice and jams the towers around it' },
    weaver: { name: 'Burrower', desc: 'Goes underground and leaves a brood behind' }, carrier: { name: 'Carrier', desc: 'Flies above the road and launches wasps' },
  } as Words<Named>,

  orders: {
    supply: { name: 'Supply line', desc: 'Every tenth enemy killed brings 12 more credits' },
    fieldkit: { name: 'Field assembly', desc: 'The first tower before every wave costs half' },
    medal: { name: 'Clear skies', desc: 'A wave without losses repairs the base by 1' },
    salvage: { name: 'Requisition', desc: 'Selling a tower returns its full price' },
    warmup: { name: 'Combat ready', desc: 'Towers fire 50% faster for the first 12 seconds of a wave' },
    lastline: { name: 'Last line', desc: 'Enemies within 10 cells of the base take 40% more damage' },
    forward: { name: 'Front line', desc: 'Enemies on the first 12 cells of the road take 40% more damage' },
    grant: { name: 'Emergency loan', desc: '150 credits right now' },
    repair: { name: 'Base repair', desc: 'Repairs the base by 6 right now' },
    crossfire: { name: 'Crossfire', desc: 'An enemy hit by three different kinds of towers takes 25% more damage' },
    loner: { name: 'Lone post', desc: 'A tower with no neighbours deals 40% more damage' },
    phalanx: { name: 'Close ranks', desc: 'Every neighbour of another kind speeds up firing by 7%' },
    heights: { name: 'High ground', desc: 'Every level of height also gives 18% damage' },
    wildfire: { name: 'Wildfire', desc: 'A burning enemy sets its neighbours on fire when it dies' },
    icebreak: { name: 'Ice shrapnel', desc: 'A frozen enemy explodes for 20% of its health when it dies' },
    arclight: { name: 'Arc light', desc: 'Lightning loses no power on chilled enemies' },
    momentum: { name: 'Hot barrels', desc: 'Autocannons keep their spin between targets' },
    bigshell: { name: 'Heavy shell', desc: 'Tower blasts reach 30% further' },
    execute: { name: 'Finishing blow', desc: 'An ordinary enemy below 10% health dies at once' },
    chainreact: { name: 'Chain reaction', desc: 'Reactions trigger three times as often and are 40% stronger' },
    doubletap: { name: 'Double tap', desc: 'Every fourth shot of a tower repeats' },
    resonance: { name: 'Direct line', desc: 'The commander ability charges 40% faster' },
    redbutton: { name: 'Red button', desc: 'A breach at the base blows up every enemy within 6 cells. Once per wave' },
    dualspec: { name: 'Dual clearance', desc: 'A tower can take both specialisations' },
    battery: { name: 'Orbital reserve', desc: 'The commander ability holds two charges' },
  } as Words<Named>,
  rarity: { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', legendary: 'Legendary' },

  worlds: {
    moon: { name: 'Hades-3', ruleName: 'Low gravity', rule: 'Blasts throw enemies back along the road' },
    ice: { name: 'Kryos', ruleName: 'Blizzard', rule: 'Every third wave brings a blizzard: towers reach 15% less, but enemies arrive chilled' },
    lava: { name: 'Forge', ruleName: 'Eruptions', rule: 'Geysers strike the road during a wave: they burn the Swarm and jam towers right next to them' },
  } as Words<WorldText>,

  commanders: {
    gunner: { name: 'Grom', role: 'Gunner', passive: 'Blasts reach 20% further', ability: { name: 'Orbital strike', desc: 'A heavy strike from orbit on the spot you choose' } },
    engineer: { name: 'Bolt', role: 'Engineer', passive: 'Tower upgrades cost 25% less', ability: { name: 'Overdrive', desc: 'Towers in the circle fire twice as fast for 8 seconds' } },
    physicist: { name: 'Volt', role: 'Physicist', passive: 'Reactions deal 40% more damage', ability: { name: 'Stasis', desc: 'Enemies in the circle freeze in place for 4 seconds and get shocked' } },
  } as Words<CommanderText>,

  traits: {
    plain: { name: 'Plain', desc: 'Plenty of room for towers' }, highland: { name: 'Highland', desc: 'High ground: +12% range per level' }, ore: { name: 'Ore vein', desc: 'Three ore cells for drill rigs' },
    wreck: { name: 'Shipwreck', desc: 'One more order at once, but little room' }, field: { name: 'Energy field', desc: 'A tower on a node fires 25% faster' }, tar: { name: 'Tar ground', desc: 'The Swarm walks 25% slower here' },
  } as Words<Named>,

  threats: ['Normal conditions', 'Elite enemies appear in waves', 'A quarter fewer starting credits', 'The Swarm is 20% tougher', 'Bosses bring guards', 'The base has half the health'],

  reactions: {
    thermal: { name: 'Heat shock', desc: 'Fire hits a chilled enemy harder' }, shatter: { name: 'Shatter', desc: 'A heavy hit breaks a frozen enemy' },
    plasma: { name: 'Plasma', desc: 'Lightning on a burning enemy explodes over an area' }, conduct: { name: 'Superconductor', desc: 'Lightning on a chilled enemy jumps to its neighbours at once' },
  } as Words<Named>,

  title: { tag: 'Land on a planet, extend the road towards the Swarm and build a defence that holds for 20 waves.', resume: 'Continue', at: (wave: number, world: string) => `wave ${wave}, ${world}`, noSave: 'The browser does not let the game save progress' },
  common: { back: 'Back', done: 'Done', gotIt: 'Got it', newRun: 'New expedition', arsenal: 'Arsenal', how: 'How to play', settings: 'Settings', again: 'Try again', toMenu: 'Main menu', wave: 'Wave', yes: 'Yes', no: 'No' },
  setup: {
    first: 'Choose your commander', commander: 'Commander', planet: 'Planet', threat: 'Threat', threatN: (i: number) => `Threat ${i}`, passive: 'Always on', ability: 'Ability', towers: 'Starts with',
    lockedCommander: 'Opens after your first victory', lockedPlanet: (name: string) => `Win on ${name}`, best: (k: number) => `Best: ${n(k, 'wave', 'waves')}`,
    nextThreat: 'A victory opens the next one.', old: (wave: number) => `The current expedition (wave ${wave}) will end and pay its intel`, go: 'Land',
  },
  arsenal: { intro: 'Every expedition brings intel, even a lost one. Blueprints bought here can appear among the orders.', have: 'Open' },
  order: { head: 'Choose an order', sub: 'It stays until the end of the expedition', blueprint: 'Blueprint', reroll: (c: number) => `Other orders: ${c}`, skip: (c: number) => `Skip: +${c}`, map: 'Map', back: 'To the orders' },
  sector: { head: 'Where does the road go next?', cells: (k: number) => `<b>+${k}</b> ${k === 1 ? 'cell' : 'cells'}`, breaches: (k: number) => `${k} more ${k === 1 ? 'breach' : 'breaches'}`, take: 'Take the sector' },
  menu: { head: 'Menu', at: (world: string, wave: number, threat: number) => `${world}, wave ${wave}, threat ${threat}`, restart: ', the wave will restart', end: 'End the expedition', sure: 'Really end it? Press again' },
  settings: {
    language: 'Language', sfx: 'Sounds', music: 'Music', shake: 'Camera shake', flash: 'Red flash on damage', full: 'Full', soft: 'Soft', text: 'Text size', small: 'Small', normal: 'Normal', large: 'Large',
    quality: 'Graphics', low: 'Low', medium: 'Medium', high: 'High', fullscreen: 'Full screen', stats: 'Statistics', what: 'what is this', keep: 'Settings will stay', erase: 'Erase progress', sure: 'Erase for good? Press again',
  },
  how: {
    list: [
      ['shield', 'Goal', 'Keep the Swarm away from the base for 20 waves. Every enemy that gets through damages it'], ['road', 'The road grows', 'After a wave you decide where it goes. A longer road keeps the Swarm under fire for longer'],
      ['peak', 'High ground', 'Towers on a plateau reach further: +12% per level'], ['up', 'Specialisation', 'After the third level a tower chooses one of two paths'],
      ['fire', 'Heat shock', 'Chill and fire: a strong hit on the target'], ['ice', 'Shatter', 'Freeze an enemy and hit it with a mortar or a railgun'],
      ['bolt', 'Plasma', 'Burning and lightning: a blast over an area'], ['chain', 'Superconductor', 'Chill and lightning: a discharge through all neighbours'],
      ['air', 'Wasps', 'Fly in a straight line, and mortars and flamethrowers cannot hit them'], ['credits', 'Credits', 'For enemies, waves and drill rigs on ore. A fork in the road pays at once'],
    ],
    keys: 'Space: start the wave and pause. You can build and upgrade while paused. Esc: menu. 1–9: towers. F: commander ability. U: upgrade. X: sell. Tab: speed. H: to the base. The right mouse button turns the map and cancels.',
  },
  result: {
    won: 'The base holds', quit: 'Expedition ended', lost: 'The base is lost', rank: (r: string) => `Rank ${r}`, waves: (k: number): string => (k === 1 ? 'wave held' : 'waves held'), kills: 'enemies killed', reactions: (k: number): string => (k === 1 ? 'reaction' : 'reactions'), time: 'battle time',
    share: 'share of damage', record: 'A new record on this planet', endless: 'Keep holding', threat: (i: number) => `Threat ${i} is open`, planet: (name: string) => `The planet ${name} is open`, commander: (name: string) => `New commander: ${name}`, quitTip: 'The intel for the waves you held is yours.',
    none: 'The Swarm got through.', air: 'Wasps did the most damage. The autocannon, arc coil, cryo emitter, laser and railgun can hit the air: put them closer to the base.', boss: (name: string) => `${name} reached the base. The laser, the siege mortar and Plasma work well on bosses.`,
    armor: (name: string) => `${name} did the most damage. Armor soaks up weak hits, and fire ignores it.`, crowd: 'Crowds of mites broke the base. The mortar, flamethrower and arc coil clear them.', other: (name: string) => `${name} did the most damage. Put a cryo emitter at a bend, where the road stays in range for longer.`,
  },
  error: { head: 'Something broke', text: 'The game ran into an error. The expedition is saved at the start of the last wave.', load: 'Load the save', copy: 'Copy the error details', copied: 'Copied' },
  hud: {
    hp: 'Base health', credits: 'Credits', speed: (k: number) => `Speed ${k}`, menu: 'Menu', pause: 'Pause', paused: 'Paused', resume: 'Continue', start: 'Start the wave', space: 'Space', wave: (k: number) => `Wave ${k}`, waveOf: (k: number, all: number) => `Wave ${k} of ${all}`,
    next: 'Next wave', fresh: 'new', boss: 'boss', blizzard: 'Blizzard: towers reach 15% less', breach: (k: number) => `Breach ${k}`,
    first: 'First', last: 'Last', strong: 'Toughest', near: 'Nearest', target: 'Target', damage: 'Damage', rate: 'Fire rate', range: 'Range', perSec: '/s', hitsAir: 'hits air', income: (k: number) => `+${k} per wave`, short: (k: number) => `${n(k, 'credit', 'credits')} short`, elite: (name: string) => `${name}, elite`,
    boost: 'Neighbour boost', perWave: 'Credits per wave', shots: 'Shots per second', pull: 'Pull', every: (s: string) => `every ${s} s`, splash: 'Blast radius', chain: 'Targets in chain', drones: 'Drones', dealt: 'Damage dealt',
    taken: 'taken', level: (k: number) => `Level ${k} of 4`, upgrade: (c: number) => `Upgrade: ${c}`, pickSpec: 'Choose a specialisation', spec: 'Specialisation', sell: (c: number) => `Sell: +${c}`,
    frozen: 'frozen', chill: (k: number) => `chill ${k}%`, burning: 'burning', shocked: 'shocked', shield: (k: number) => `shield ${k}`, armor: (k: number) => `armor ${k}`, commander: (name: string) => `Commander ${name}`,
  },
  banner: { wave: (k: number) => `Wave ${k}`, blizzard: 'Blizzard', boss: 'A boss is with the Swarm', held: 'Wave held', clean: 'No losses', needTower: 'You need a tower', needTowerSub: 'Put at least one by the road', needOre: 'The drill rig needs ore', needOreSub: 'The highlighted cells with crystals' },
  hint: {
    build: 'Pick the <b>autocannon</b> below and put it on a cell by the road', buildTouch: 'Drag the <b>autocannon</b> from below onto a cell by the road', start: 'Add one more tower or start the wave: <b>space</b>', startTouch: 'Add one more tower or press <b>Start the wave</b>',
    cam: 'Move the map with the <b>mouse or WASD</b>, turn it with <b>Q and E</b>, zoom with the <b>wheel</b>', camTouch: 'Move the map with <b>one finger</b>, zoom and turn it with <b>two</b>', up: 'You can afford an upgrade: <b>press a tower</b>',
    ability: (name: string) => `<b>${name}</b> is ready: press <b>F</b>, then a spot on the map`, abilityTouch: (name: string) => `<b>${name}</b> is ready: press the round button, then a spot on the map`, aim: 'Press the spot to hit',
  },
};
export type Texts = typeof en;
