// Fails if messages/pt.json and messages/en.json don't have the same set of
// keys, or if a shared key's ICU placeholders (e.g. `{count}`) differ between
// the two. The team profile requires every user-facing string in both files;
// this is what actually enforces it (advisory — see docs/team-profile.md).
import { readFileSync } from "node:fs";

const FILES = {
  pt: "messages/pt.json",
  en: "messages/en.json",
};

function flatten(obj, prefix = "", out = {}) {
  for (const key of Object.keys(obj)) {
    const value = obj[key];
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      flatten(value, path, out);
    } else {
      out[path] = value;
    }
  }
  return out;
}

// Named ICU placeholders, e.g. the `count` in `{count}` or in
// `{count, plural, one {...} other {...}}`. Deliberately simple: it only
// needs to catch a placeholder name present on one side and missing on the
// other, not fully parse ICU MessageFormat.
function placeholders(value) {
  if (typeof value !== "string") return [];
  const matches = value.match(/\{[a-zA-Z][a-zA-Z0-9_]*/g) ?? [];
  return [...new Set(matches.map((m) => m.slice(1)))].sort();
}

function loadFlat(file) {
  const raw = readFileSync(file, "utf8");
  return flatten(JSON.parse(raw));
}

const flat = {};
for (const [locale, file] of Object.entries(FILES)) {
  try {
    flat[locale] = loadFlat(file);
  } catch (err) {
    console.log(`Failed to read/parse ${file}: ${err.message}`);
    process.exit(1);
  }
}

const [localeA, localeB] = Object.keys(FILES);
const keysA = new Set(Object.keys(flat[localeA]));
const keysB = new Set(Object.keys(flat[localeB]));

const missingInB = [...keysA].filter((k) => !keysB.has(k)).sort();
const missingInA = [...keysB].filter((k) => !keysA.has(k)).sort();

const placeholderMismatches = [];
for (const key of keysA) {
  if (!keysB.has(key)) continue;
  const a = placeholders(flat[localeA][key]);
  const b = placeholders(flat[localeB][key]);
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    placeholderMismatches.push({ key, [localeA]: a, [localeB]: b });
  }
}

let ok = true;

if (missingInB.length > 0) {
  ok = false;
  console.log(
    `\n${missingInB.length} key(s) in ${FILES[localeA]} missing from ${FILES[localeB]}:`,
  );
  for (const key of missingInB) console.log(`  - ${key}`);
}

if (missingInA.length > 0) {
  ok = false;
  console.log(
    `\n${missingInA.length} key(s) in ${FILES[localeB]} missing from ${FILES[localeA]}:`,
  );
  for (const key of missingInA) console.log(`  - ${key}`);
}

if (placeholderMismatches.length > 0) {
  ok = false;
  console.log(
    `\n${placeholderMismatches.length} key(s) with mismatched ICU placeholders:`,
  );
  for (const { key, ...byLocale } of placeholderMismatches) {
    const parts = Object.entries(byLocale)
      .map(([locale, names]) => `${locale}: [${names.join(", ")}]`)
      .join(", ");
    console.log(`  - ${key} — ${parts}`);
  }
}

if (!ok) {
  console.log(
    `\ni18n parity failed. Every user-facing string must exist in both ${FILES[localeA]} and ${FILES[localeB]} with the same placeholders (see .claude/team-profile.md).`,
  );
  process.exit(1);
}

console.log(
  `i18n parity OK: ${keysA.size} keys, present in both ${FILES[localeA]} and ${FILES[localeB]} with matching placeholders.`,
);
