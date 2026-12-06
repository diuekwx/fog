import {readFile,writeFile,readdir} from 'node:fs/promises';
const assets=await readdir(new URL('../dist/assets/',import.meta.url));
let js=await readFile(new URL('../dist/assets/'+assets.find(f=>f.endsWith('.js')),import.meta.url),'utf8');
let css=await readFile(new URL('../dist/assets/'+assets.find(f=>f.endsWith('.css')),import.meta.url),'utf8');
// Vite serves images as files during development and normal production hosting.
// Embed only in this standalone export, so direct file opening stays supported.
const imageTypes={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',svg:'image/svg+xml'};
for(const name of assets) {
  const type=imageTypes[name.split('.').pop()];if(!type)continue;
  const data=await readFile(new URL('../dist/assets/'+name,import.meta.url));
  const url=`data:${type};base64,${data.toString('base64')}`;
  js=js.split(`/assets/${name}`).join(url);css=css.split(`/assets/${name}`).join(url);
}
const html=`<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fog of War Lab — Rift views</title><style>${css.replace(/<\/style/gi,'<\\/style')}</style></head><body><div id="root"></div><script type="module">${js.replace(/<\/script/gi,'<\\/script')}</script></body></html>`;
await writeFile(new URL('../dist/standalone.html',import.meta.url),html);
console.log('Created dist/standalone.html — opens directly without a dev server.');
