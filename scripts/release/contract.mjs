// Public source/self-build metadata. No private receipt is an input.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {packageLayout} from '../portable-package-layout.mjs';
export const ROOT=resolve(fileURLToPath(new URL('../..',import.meta.url)));
export function productVersionMetadata(pkg){
  const match=/^(\d+)\.(\d+)\.(\d+)(?:-dev(?:\.([1-9]\d*)|([1-9]\d*)))?$/.exec(pkg.version??'');
  assert(match,'Invalid product machine version');
  const [, , , , legacyRound, betaRound]=match;
  assert((pkg.releaseChannel==='development')===Boolean(legacyRound),'Legacy dotted development versions require the development channel');
  if(betaRound)assert.equal(pkg.releaseChannel,'beta','DevN engineering versions require the beta channel');
  const developmentOnly=Boolean(legacyRound||betaRound);
  const components=match.slice(1,4).map(Number),round=Number(legacyRound??betaRound??0);
  assert([...components,round].every(value=>Number.isSafeInteger(value)&&value>=0&&value<=65535),'PE version component exceeds its real 16-bit format');
  const releaseLabel = ['release','beta'].includes(pkg.releaseChannel) && pkg.displayVersion === pkg.version + '-' + pkg.releaseChannel;
  const displayVersion=legacyRound?components.join('.')+'.dev'+round:releaseLabel&&!betaRound?pkg.displayVersion:pkg.version;
  assert(pkg.displayVersion===undefined&&!developmentOnly||pkg.displayVersion===displayVersion,'Visible and machine product versions differ');
  return {version:pkg.version,displayVersion,releaseChannel:pkg.releaseChannel??'release',peVersion:[...components,round].join('.'),developmentOnly,...(developmentOnly?{buildPurpose:'internal-development'}:{})};
}
export function assertProductLicense(license,version){
  const lines=license.replace(/^\uFEFF/,'').split(/\r?\n/);
  assert(lines.includes('协议版本：1.0'),'Approved product license version is required');
  const base=/^\d+\.\d+\.\d+/.exec(version)?.[0];
  assert(base,'Product license requires a product version');
  const applicable=lines.filter(line=>line.startsWith('适用软件版本：'));
  assert.equal(applicable.length,1,'Product license must identify the applicable version');
  if(applicable[0]==='适用软件版本：Ester Studio（ES）'+base){
    assert(lines.includes('构建标识：'+base),'Single-version product license build identity differs');
    return;
  }
  const crossVersion=/^适用软件版本：Ester Studio（ES）(\d+\.\d+\.\d+) 及后续随附本许可的官方发行版本$/.exec(applicable[0]);
  assert(crossVersion,'Product license applicability differs');
  const current=base.split('.').map(Number),first=crossVersion[1].split('.').map(Number);
  const differing=current.findIndex((value,index)=>value!==first[index]);
  assert(differing===-1||current[differing]>first[differing],'Product version predates the approved cross-version license');
}
function assertLocalModuleClosure(root,files){
  // The assembler synthesizes package.json and explicitly copies the other
  // members. Resolve quoted relative requires without loading any module.
  const collected=new Set(['package.json',...files]);
  for(const member of files){
    if(!member.endsWith('.cjs'))continue;
    const path=join(root,member);
    const localRequire=createRequire(path);
    const source=readFileSync(path,'utf8');
    for(const [, ,request] of source.matchAll(/\brequire\(\s*(['"])(\.[^'"\r\n]+)\1\s*\)/g)){
      const target=relative(root,localRequire.resolve(request)).replaceAll('\\','/');
      assert(collected.has(target),`Application manifest is missing ${target}, required by ${member}`);
    }
  }
}
export function createPortableContract({root=ROOT}={}){
  root=resolve(root);const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
  const metadata=productVersionMetadata(pkg);
  const applicationFiles=JSON.parse(readFileSync(join(root,'scripts/release/application-files.json'),'utf8'));
  assert(Array.isArray(applicationFiles)&&applicationFiles.includes('desktop/main.cjs')&&applicationFiles.includes('dist'));
  assertLocalModuleClosure(root,applicationFiles);
  return Object.freeze({root,...metadata,applicationFiles,names:{executableName:'Ester-Studio.exe'},layout:packageLayout(2,pkg.version)});
}
export function runId(value){assert(typeof value==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(value),'Fresh ASCII run ID required');return value;}
export function assertCurrentRoot(root,path,family){const rel=relative(resolve(root,family),resolve(path));assert(rel&&rel!=='..'&&!rel.startsWith('..\\')&&!rel.startsWith('../')&&!isAbsolute(rel),'Input outside declared build family');}
export function validateReleaseDate(value){assert(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value,'Explicit real publication date required');return value;}
export function releaseState({legalReview,windows11='pending',windows10='pending'}={}){
  assert(legalReview&&['blocked','pending','passed'].includes(legalReview.status)&&Array.isArray(legalReview.issues),'Explicit external legal review state required');
  return {publicDistributionApproved:false,legalReview,windows11,windows10,status:legalReview.status==='passed'&&windows11==='passed'?'awaiting-user-publication-decision':'blocked',uploadPerformed:false};
}
