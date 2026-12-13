// The fish of Lantern Lake: eight original species, shallow to legendary.
// weight in kg, value in coins per kg, fight = how hard it pulls on the line.
const SPECIES = [
  { id: 'minnow',  name: 'Lantern Minnow',   body: '#f2c14e', belly: '#ffe9a8', fin: '#d98a2b', minKg: 0.1, maxKg: 0.6,  perKg: 14, fight: 0.35, depth: 0.25, rarity: 30, blurb: 'Glows faintly at dawn.' },
  { id: 'perch',   name: 'Reed Perch',       body: '#7fb069', belly: '#e9f5c9', fin: '#4c7a3f', minKg: 0.3, maxKg: 1.4,  perKg: 18, fight: 0.5,  depth: 0.4,  rarity: 24, blurb: 'Striped like wet reeds.' },
  { id: 'trout',   name: 'Ember Trout',      body: '#e07a5f', belly: '#ffd9c2', fin: '#b64a32', minKg: 0.5, maxKg: 2.6,  perKg: 26, fight: 0.7,  depth: 0.5,  rarity: 17, blurb: 'Speckled with coal-fire dots.' },
  { id: 'carp',    name: 'Moon Carp',        body: '#c9ada7', belly: '#f2e9e4', fin: '#9a7b8f', minKg: 1.0, maxKg: 5.0,  perKg: 22, fight: 0.85, depth: 0.65, rarity: 12, blurb: 'Slow, round, unbothered.' },
  { id: 'pike',    name: 'Glass Pike',       body: '#5aa9a3', belly: '#d7f0ec', fin: '#2f6f6a', minKg: 1.2, maxKg: 6.5,  perKg: 34, fight: 1.05, depth: 0.55, rarity: 8,  blurb: 'A shard of lake ice with teeth.' },
  { id: 'catfish', name: 'Bell Catfish',     body: '#6d6875', belly: '#cfc4d6', fin: '#463f52', minKg: 2.0, maxKg: 11.0, perKg: 30, fight: 1.2,  depth: 0.85, rarity: 5,  blurb: 'Its whiskers ring when it turns.' },
  { id: 'koi',     name: 'Paper Koi',        body: '#f4f1de', belly: '#ffffff', fin: '#e07a5f', minKg: 0.8, maxKg: 3.2,  perKg: 70, fight: 0.9,  depth: 0.35, rarity: 3,  blurb: 'White as a folded letter, one red seal.' },
  { id: 'king',    name: 'Lantern King',     body: '#3d348b', belly: '#f7c548', fin: '#19143f', minKg: 4.0, maxKg: 16.0, perKg: 110, fight: 1.55, depth: 0.8, rarity: 1,  blurb: 'The lake lights its lamps for him.' },
];

function pickSpecies(rand, lureLevel) {
  // Better lures tilt the table toward rarer fish.
  const weights = SPECIES.map((s, i) => s.rarity * (1 + lureLevel * 0.22 * i));
  let total = 0;
  for (const w of weights) total += w;
  let roll = rand() * total;
  for (let i = 0; i < SPECIES.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return SPECIES[i];
  }
  return SPECIES[0];
}

function rollWeight(rand, species) {
  const t = Math.pow(rand(), 1.6); // most fish modest, a few are trophies
  return Math.round((species.minKg + t * (species.maxKg - species.minKg)) * 10) / 10;
}

function fishValue(species, kg) {
  return Math.max(2, Math.round(kg * species.perKg));
}
