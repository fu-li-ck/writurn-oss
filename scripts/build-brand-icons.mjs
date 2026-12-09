// Optional authoring helper; @resvg/resvg-js is not an application dependency.
// Pass its module file as the first argument when installed outside this checkout.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BRAND_PATHS, brandIconSvg } from '../public/brand.js';

const { Resvg } = await import(process.argv[2] ? pathToFileURL(resolve(process.argv[2])).href : '@resvg/resvg-js');
const assets = new URL('../public/assets/', import.meta.url);
const svg = brandIconSvg();
writeFileSync(new URL('huiwrite-icon.svg', assets), svg);
writeFileSync(new URL('huiwrite-mark.svg', assets), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="#292d27">${BRAND_PATHS}</svg>`);
for (const size of [32, 180, 192, 512]) {
  writeFileSync(new URL(`huiwrite-icon-${size}.png`, assets), new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng());
}
writeFileSync(new URL('huiwrite-icon-maskable.png', assets), new Resvg(brandIconSvg({ maskable: true })).render().asPng());
