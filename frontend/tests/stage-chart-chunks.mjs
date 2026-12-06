// Copy only generated chart chunks; never copy build metadata or node_modules.
import {cp,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
export async function stageChartChunks(root){
  const target=resolve(root,'apps/web-php/public/assets/chart-chunks');
  await rm(target,{recursive:true,force:true});
  await cp(resolve(root,'frontend/dist/chart-chunks'),target,{recursive:true});
}
export async function removeChartChunks(root){
  await rm(resolve(root,'apps/web-php/public/assets/chart-chunks'),{recursive:true,force:true});
}
