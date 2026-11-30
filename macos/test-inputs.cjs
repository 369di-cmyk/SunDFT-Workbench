'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { build } = require('esbuild');
const { runOrca } = require('../desktop/macos-orca.cjs');

async function main() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ester-writers-'));
  try {
    const bundle = path.join(dir, 'writers.cjs');
    await build({
      stdin: { contents: [
        "export { buildGaussian, defaultSettings } from './src/core/gaussian';",
        "export { buildOrca, createOrcaSettings } from './src/core/orca';",
        "export { parseOrcaInput, parseOrcaOutput } from './src/core/orca-readers';"
      ].join('\n'), resolveDir: path.join(__dirname, '..') },
      bundle: true, platform: 'node', format: 'cjs', outfile: bundle
    });
    const writers = require(bundle);
    const structure = {id:'water', name:'water', format:'xyz', dimension:3, charge:0, multiplicity:1, notes:[],
      atoms:[{id:'O1',element:'O',x:0,y:0,z:0},{id:'H1',element:'H',x:0.97,y:0,z:0},
        {id:'H2',element:'H',x:-0.23,y:0.95,z:0}], bonds:[{a:0,b:1,order:1},{a:0,b:2,order:1}]};
    const job = {structure,charge:0,multiplicity:1,electronicStateConfirmed:true,
      resourcesConfirmed:true,cores:1,memoryGB:2,name:'water',title:'Water molecule'};
    const gaussian = writers.buildGaussian({...job,settings:writers.defaultSettings('sp')});
    assert.match(gaussian,/^#/m);
    assert.match(gaussian,/^0 1\s*$/m);
    assert.equal((gaussian.match(/^\s*[OH]\s+[-.\d]+\s+[-.\d]+\s+[-.\d]+/gm)||[]).length,3);
    const settings = {...writers.createOrcaSettings('sp',structure),method:'b3lyp',basis:'def2-SVP'};
    const orca = writers.buildOrca({...job,settings,assets:[]});
    assert.deepEqual(orca.issues.filter(i=>i.severity==='error'),[]);
    const input = orca.files.find(file=>file.role==='input');
    assert.ok(input);
    assert.equal(writers.parseOrcaInput(input.text,input.name)[0].atoms.length,3);
    console.log('Gaussian and ORCA writers produced neutral singlet H2O input.');
    if (process.argv[2]) {
      const filename = path.join(dir,input.name);
      await fs.writeFile(filename,input.text);
      const run = await runOrca(process.argv[2],filename,dir);
      const output = await fs.readFile(run.output,'utf8');
      const parsed = writers.parseOrcaOutput(output,'water');
      assert.ok(parsed.some(model=>model.atoms.length===3));
      console.log('Generated ORCA input ran normally. Output parser recovered all three atoms.');
    }
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
