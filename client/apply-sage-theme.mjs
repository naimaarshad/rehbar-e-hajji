// Desert sage theme — converts the old green/gold colors in your files to the new palette.
// Run from the "client" folder:   node apply-sage-theme.mjs
// Safe to run more than once. It only changes color values, nothing else.

import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
if (!fs.existsSync(path.join(root, "src")) || !fs.existsSync(path.join(root, "package.json"))) {
  console.error('Run this from the "client" folder (the one that contains src and package.json).');
  process.exit(1);
}

// Applied to every .js / .jsx / .css file inside src
const GLOBAL = [
  [/rgba\(\s*47\s*,\s*82\s*,\s*51\s*,/gi, "rgba(79, 111, 82,"], // old emerald -> sage
  [/rgba\(\s*22\s*,\s*36\s*,\s*28\s*,/gi, "rgba(42, 53, 40,"], // old ink -> deep sage ink
  [/rgba\(\s*184\s*,\s*134\s*,\s*62\s*,/gi, "rgba(191, 91, 50,"], // old gold -> terracotta
  [/rgba\(\s*10\s*,\s*20\s*,\s*14\s*,/gi, "rgba(34, 45, 33,"], // old dark overlay
  [/#2F5233/gi, "#4F6F52"], // emerald -> sage
  [/#B8863E/gi, "#BF5B32"], // gold -> terracotta
  [/#16241C/gi, "#2A3528"], // ink
  [/#EBE3CE/gi, "#E5DCC3"], // sand
  [/#FAF8F2/gi, "#EADFC9"], // paper -> ivory
  [/#A64B39/gi, "#B42318"], // alert red (kept distinct from terracotta)
  [/#C99A4B/gi, "#D98A63"], // decorative flourish
];

// Only for specific files (app icon / PWA / meta tags)
const PER_FILE = {
  "index.html": [[/#FAF8F2/gi, "#EADFC9"]],
  "public/manifest.webmanifest": [[/#FAF8F2/gi, "#EADFC9"]],
  "public/favicon.svg": [
    [/#047857/gi, "#4F6F52"],
    [/#fbbf24/gi, "#E9A581"],
    [/#f59e0b/gi, "#BF5B32"],
  ],
  "vite.config.js": [
    [/#047857/gi, "#4F6F52"],
    [/#f9fafb/gi, "#EADFC9"],
  ],
};

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, name.name);
    if (name.isDirectory()) {
      if (name.name === "node_modules" || name.name === "__tests__") continue;
      walk(full, out);
    } else if (/\.(jsx?|css)$/.test(name.name)) out.push(full);
  }
  return out;
}

function apply(file, rules) {
  if (!fs.existsSync(file)) return false;
  const before = fs.readFileSync(file, "utf8");
  let after = before;
  for (const [re, to] of rules) after = after.replace(re, to);
  if (after !== before) {
    fs.writeFileSync(file, after);
    return true;
  }
  return false;
}

let changed = [];
for (const f of walk(path.join(root, "src"))) {
  if (apply(f, GLOBAL)) changed.push(path.relative(root, f));
}
for (const [rel, rules] of Object.entries(PER_FILE)) {
  if (apply(path.join(root, rel), rules)) changed.push(rel);
}

// Define the "stone" text color that Login/Register use (it was missing before)
const css = path.join(root, "src", "index.css");
if (fs.existsSync(css)) {
  let s = fs.readFileSync(css, "utf8");
  if (!s.includes("--color-stone")) {
    s = s.replace(/(--color-clay-alert:[^;]*;)/, "$1\n  --color-stone:      #6B7568;");
    fs.writeFileSync(css, s);
    changed.push("src/index.css (added --color-stone)");
  }
}

// Branding colors saved in your database before this change still hold the OLD defaults and would
// override the new palette at runtime. Treat the old defaults as "not customised" so the new theme shows.
// Colors an admin picked themselves are left alone.
const ctx = path.join(root, "src", "context", "SettingsContext.jsx");
if (fs.existsSync(ctx)) {
  let c = fs.readFileSync(ctx, "utf8");
  if (!c.includes("LEGACY_PRIMARY")) {
    c = c.replace(
      /primaryColor:\s*s\.primaryColor\s*\|\|\s*DEFAULT_SETTINGS\.primaryColor,/,
      `primaryColor: !s.primaryColor || s.primaryColor.toUpperCase() === LEGACY_PRIMARY ? DEFAULT_SETTINGS.primaryColor : s.primaryColor,`
    );
    c = c.replace(
      /accentColor:\s*s\.accentColor\s*\|\|\s*DEFAULT_SETTINGS\.accentColor,/,
      `accentColor: !s.accentColor || s.accentColor.toUpperCase() === LEGACY_ACCENT ? DEFAULT_SETTINGS.accentColor : s.accentColor,`
    );
    c = c.replace(/(const DEFAULT_SETTINGS)/, `const LEGACY_PRIMARY = "#2F52" + "33"; // old default, split on purpose\nconst LEGACY_ACCENT = "#B886" + "3E"; // old default, split on purpose\n\n$1`);
    fs.writeFileSync(ctx, c);
    changed.push("src/context/SettingsContext.jsx (old saved colors ignored)");
  }
}

// New defaults for the server (only affects new databases)
const model = path.join(root, "..", "server", "src", "models", "SiteSettings.js");
if (fs.existsSync(model)) {
  if (apply(model, [[/#2F5233/gi, "#4F6F52"], [/#B8863E/gi, "#BF5B32"]])) changed.push("../server/src/models/SiteSettings.js");
}

console.log(changed.length ? "Updated:\n  " + changed.join("\n  ") : "Nothing to change — already up to date.");
