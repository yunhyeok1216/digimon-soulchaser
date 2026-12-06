import {validateGrowth,validateStandards} from '../public/js/future-engine.js';
import {cp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {validateData} from '../public/js/data.js';

const data = {};
for (const key of ['species','effects','combat']) data[key]=JSON.parse(await readFile(`public/data/${key}.json`));
validateData(data);
const growth=validateGrowth(JSON.parse(await readFile('public/data/growth.json')));
validateStandards(JSON.parse(await readFile('public/data/standard-attack.json')),data.species,growth);

async function list(dir, prefix='') {
  const entries=await readdir(dir,{withFileTypes:true});
  const paths=await Promise.all(entries.map(entry=>entry.isDirectory()
    ? list(`${dir}/${entry.name}`,`${prefix}${entry.name}/`) : `${prefix}${entry.name}`));
  return paths.flat();
}

const files=(await list('public')).sort();
const hash=createHash('sha256');
for (const file of files) hash.update(file).update(await readFile(`public/${file}`));
const template=await readFile('tools/sw.template.js','utf8');
hash.update(template);
const release=hash.digest('hex').slice(0,16);
await rm('dist',{recursive:true,force:true});
await cp('public','dist',{recursive:true});
await writeFile('dist/.nojekyll','');
const sw=template
  .replace('__RELEASE__',release).replace('__FILE_LIST__',JSON.stringify(files));
await writeFile('dist/sw.js',sw);
console.log(`Pages build ${release} · ${data.species.length} species · ${data.effects.length} effects`);
