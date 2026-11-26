// Default photos for rituals, duas and landing sections.
// Photos live in client/public/images/.
// If an admin picks an image from the Media Library, that image is used;
// otherwise these defaults are shown, so nothing looks empty.

const IMG = (name) => `/images/${name}`;

// Each rule lists several photos, best match first.
// Order matters: more specific rules come first.
const RULES = [
  [/qudum|arrival/,                      ["kaaba-tawaf.jpg", "hero-kaaba.jpg"]],
  [/ifadah/,                             ["tawaf-crowd.jpg", "makkah-aerial.jpg"]],
  [/wada|farewell/,                      ["kaaba-arch.jpg", "kaaba-door.jpg"]],
  [/maqam|rak'?ah|zamzam/,               ["dua-hands.jpg", "haram-courtyard.jpg"]],
  [/tawaf|kaaba|kabah|haram/,            ["tawaf-crowd.jpg", "hero-kaaba.jpg", "makkah-aerial.jpg", "kaaba-skyline.jpg"]],
  [/sa'?i|safa|marwa/,                   ["haram-interior.jpg", "haram-courtyard.jpg"]],
  [/arafat|arafah|wuquf|rahmah/,         ["arafat-jabal-rahmah.jpg", "arafat-rocks.jpg"]],
  [/muzdalifah/,                         ["pilgrims-walking.jpg", "madinah-night.jpg"]],
  [/jamarat|rami|stoning|pebble/,        ["jamarat.jpg", "pilgrims-crowd.jpg"]],
  [/qurbani|sacrifice|hady/,             ["pilgrims-crowd.jpg", "haram-night.jpg"]],
  [/halq|taqsir|shav|trim/,              ["ihram-prayer.jpg", "dua-hands.jpg"]],
  [/mina/,                               ["pilgrims-crowd.jpg", "pilgrims-walking.jpg"]],
  [/ihram|miqat|niyyah|talbiyah/,        ["ihram-walking.jpg", "ihram-prayer.jpg"]],
  [/madinah|medina|nabawi/,              ["green-dome.jpg", "nabawi-facade.jpg", "madinah-umbrellas.jpg"]],
];

// Spare photos used when a step's own photos are already taken (so nothing repeats).
// haram-courtyard-2.jpg is a duplicate of haram-courtyard.jpg, so it is left out.
// arafat-sunset.jpg and makkah-clock-tower.jpg are the Hajj/Umrah page backgrounds.
const FALLBACK_POOL = [
  // Makkah / pilgrims first
  "haram-courtyard.jpg", "pilgrims-walking.jpg", "haram-night.jpg", "makkah-aerial.jpg",
  "hero-kaaba.jpg", "kaaba-skyline.jpg", "kaaba-door.jpg", "kaaba-arch.jpg", "dua-hands.jpg",
  // Madinah last
  "green-dome.jpg", "nabawi-facade.jpg", "nabawi-door.jpg", "madinah-umbrellas.jpg",
  "madinah-night.jpg", "madinah-moon.jpg", "nabawi-umbrellas.jpg",
];

/**
 * Returns the default image for a single ritual step / dua location.
 * @param {...string} texts  step name, location, etc.
 */
export function getRitualImage(...texts) {
  const hay = texts.filter(Boolean).join(" ").toLowerCase();
  for (const [re, files] of RULES) {
    if (re.test(hay)) return IMG(files[0]);
  }
  return IMG("haram-courtyard.jpg");
}

/**
 * Picks one image per step for a whole guide, with NO repeats.
 * - An image chosen by the admin (step.mediaUrls.image) always wins.
 * - Otherwise the best unused photo for that step is chosen, then spares.
 * @param {Array} steps  [{ name, location, mediaUrls }]
 * @returns {string[]}   image URLs, same order as steps
 */
export function assignRitualImages(steps = []) {
  const used = new Set();
  steps.forEach((s) => { if (s?.mediaUrls?.image) used.add(s.mediaUrls.image); });

  return steps.map((s) => {
    if (s?.mediaUrls?.image) return s.mediaUrls.image;

    const hay = [s?.name, s?.location].filter(Boolean).join(" ").toLowerCase();
    const candidates = [];
    for (const [re, files] of RULES) {
      if (re.test(hay)) candidates.push(...files);
    }
    candidates.push(...FALLBACK_POOL);

    const pick = candidates.find((f) => !used.has(IMG(f))) || candidates[0];
    used.add(IMG(pick));
    return IMG(pick);
  });
}

// For duas: match by step/location, else show the "dua hands" photo.
export function getDuaImage(...texts) {
  const hay = texts.filter(Boolean).join(" ").toLowerCase();
  if (!hay.trim()) return IMG("dua-hands.jpg");
  for (const [re, files] of RULES) {
    if (re.test(hay)) return IMG(files[0]);
  }
  return IMG("dua-hands.jpg");
}

// Landing page "4 stages" photos
export const STAGE_IMAGES = {
  prepare: IMG("makkah-clock-tower.jpg"),
  ihram: IMG("ihram-walking.jpg"),
  rituals: IMG("tawaf-crowd.jpg"),
  return: IMG("green-dome.jpg"),
};

// Login / register / verify side panel
export const AUTH_IMAGES = {
  login: IMG("makkah-clock-tower.jpg"),
  register: IMG("kaaba-tawaf.jpg"),
  verify: IMG("kaaba-door.jpg"),
};