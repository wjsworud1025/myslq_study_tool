import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {mkdirSync} from 'node:fs';
if(process.platform !== 'win32') throw Error('This release verification requires Windows.');
function ps(script,args=[]) {
 const result=spawnSync('powershell.exe',['-NoProfile','-File',resolve(script),...args],{stdio:'inherit'});
 if(result.status!==0) process.exit(result.status || 1);
}
ps('scripts/check-signing-ready.ps1');
const build=spawnSync('cmd.exe',['/d','/c','npm.cmd run build'],{stdio:'inherit'});
if(build.status!==0) process.exit(build.status || 1);
const builder=spawnSync(process.execPath,[resolve('node_modules/electron-builder/cli.js'),'--win','dir'],{stdio:'inherit'});
if(builder.status!==0) process.exit(builder.status || 1);
mkdirSync('artifacts',{recursive:true});
ps('scripts/verify-windows-package.ps1',['-PackagePath',resolve('release/signed/win-unpacked'),'-ReportPath',resolve('artifacts/release-signatures.json')]);
