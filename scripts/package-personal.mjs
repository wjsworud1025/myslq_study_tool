import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
for (const [command,args] of [
  ['cmd.exe',['/d','/c','npm.cmd run build']],
  [process.execPath,[resolve('node_modules/electron-builder/cli.js'),'--config','build/personal.cjs','--win','nsis','--x64']],
]) {
  const result=spawnSync(command,args,{stdio:'inherit',env:{...process.env,CSC_IDENTITY_AUTO_DISCOVERY:'false'}});
  if(result.status!==0) process.exit(result.status || 1);
}
