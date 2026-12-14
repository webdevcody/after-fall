// Package the static site as ordinary ZIP entries at the archive root. Three
// already ships fflate with its loaders, so packaging needs no OS-specific CLI.
import { zipSync } from 'three/addons/libs/fflate.module.js'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const files=Object.create(null)
function collect(dir=''){
  for(const entry of readdirSync(resolve(root,'dist',dir),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
    if(entry.name==='.DS_Store')continue
    const name=dir+entry.name
    if(entry.name.startsWith('.')||entry.isSymbolicLink())throw Error('Unexpected site path '+name)
    if(entry.isDirectory()){
      if(!/^(assets|interface|town|creatures)$/.test(name))throw Error('Unexpected site directory '+name)
      collect(name+'/')
      continue
    }
    if(!entry.isFile()||!(/^(?:index\.html|assets\/[\w.-]+\.(?:js|css|mp3)|creatures\/[\w-]+\.glb|interface\/[\w.-]+\.(?:svg|txt|woff2)|(?:town\/)?[\w-]+\.(?:jpg|png)|THIRD-PARTY\.txt)$/.test(name))){
      throw Error('Unexpected site file '+name)
    }
    const bytes=readFileSync(resolve(root,'dist',name))
    files[name]=[bytes,{level:/\.(jpg|mp3|png|woff2)$/.test(name)?0:4}]
  }
}
collect()
for(const required of ['index.html','THIRD-PARTY.txt','creatures/walker.glb','creatures/mutant.glb']){
  if(!files[required])throw Error('Missing site file '+required)
}
const bytes=zipSync(files,{mtime:new Date(2000,0,1)})
const digest=createHash('sha256').update(bytes).digest('hex')
const output=resolve(root,process.argv[2]||'../afterfall-web-'+digest.slice(0,12)+'.zip')
try{writeFileSync(output,bytes,{flag:'wx'})}
catch(error){
  if(error.code!=='EEXIST'||!readFileSync(output).equals(bytes))throw error
}
console.log('Packaged',Object.keys(files).length,'web files in',output)
console.log('SHA-256',digest)
