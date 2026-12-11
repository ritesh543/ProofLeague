import {build} from 'esbuild'
import {mkdir,rm,writeFile} from 'node:fs/promises'
import {dirname} from 'node:path'

const out=await build({
  entryPoints:['src/app.js'],bundle:true,splitting:true,minify:true,format:'esm',
  platform:'browser',target:'es2022',outdir:'dist',
  chunkNames:'wallet-assets/[name]-[hash]',assetNames:'wallet-assets/[name]-[hash]',write:false
})
await rm('dist/wallet-assets',{recursive:true,force:true})
for(const f of out.outputFiles){
  await mkdir(dirname(f.path),{recursive:true})
  await writeFile(f.path,f.contents)
}
console.log('Bundled ProofLeague: '+out.outputFiles.length+' files (wallet SDK loads on demand).')
