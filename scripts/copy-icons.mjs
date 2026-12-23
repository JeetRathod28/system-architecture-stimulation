// Copies only the logos the catalogue uses out of the icon packages into public/icons.
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as simpleIcons from "simple-icons";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public/icons");
const catalogue = await readFile(path.join(root, "src/content/services.ts"), "utf8");

const awsFiles = new Set([...catalogue.matchAll(/aws\("[^"]+", "[^"]+", "([^"]+)"\)/g)].map((match) => match[1]));
const openFiles = new Set([...catalogue.matchAll(/open\("[^"]+", "([^"]+)"\)/g)].map((match) => match[1]));

for (const folder of ["aws", "open"]) {
  await rm(path.join(out, folder), { recursive: true, force: true });
  await mkdir(path.join(out, folder), { recursive: true });
}
for (const file of awsFiles) {
  await copyFile(path.join(root, "node_modules/@aws-icons/svg/icons/architecture-service", `${file}.svg`), path.join(out, "aws", `${file}.svg`));
}
const bySlug = new Map(Object.values(simpleIcons).map((icon) => [icon.slug, icon]));
for (const slug of openFiles) {
  const icon = bySlug.get(slug);
  if (!icon) throw new Error(`No logo called "${slug}" in simple-icons`);
  await writeFile(path.join(out, "open", `${slug}.svg`), icon.svg.replace("<svg ", `<svg fill="#${icon.hex}" `));
}
console.log(`Copied ${awsFiles.size} AWS logos and ${openFiles.size} open-source logos.`);
