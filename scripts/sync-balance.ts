import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Godot cannot read files outside its project directory, so the shared
 * balance file is copied into `godot/data/`. This script refreshes the copy;
 * `scripts/acceptance.ts` fails if the two drift apart.
 */

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const source = resolve(root, "shared/balance.json");
const target = resolve(root, "godot/data/balance.json");

const contents = readFileSync(source, "utf8");
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, contents, "utf8");
console.log(`synced ${source} -> ${target}`);
