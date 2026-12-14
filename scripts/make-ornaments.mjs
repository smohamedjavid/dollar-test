// Writes the static ornament files in public/img from public/js/ornament.js.
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { bandSvg, ruleSvg, hatchSvg, faviconSvg } from '../public/js/ornament.js';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'img');
await mkdir(out, { recursive: true });
await writeFile(path.join(out, 'band.svg'), bandSvg());
await writeFile(path.join(out, 'rule.svg'), ruleSvg());
await writeFile(path.join(out, 'hatch.svg'), hatchSvg());
await writeFile(path.join(out, 'favicon.svg'), faviconSvg());
console.log('wrote public/img/{band,rule,hatch,favicon}.svg');
