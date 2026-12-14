import test from 'node:test'
import assert from 'node:assert/strict'
import {records,keepRecords} from './records.js'

test('record persistence only restores valid high scores',()=>{
  let raw
  const storage={getItem:()=>raw,setItem:(k,v)=>raw=v}
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage})
  try{
    keepRecords({...records(),score:400,wave:3})
    keepRecords({...records(),score:100,wave:1})
    assert.deepEqual(records(),{bestScore:400,bestWave:3})
    raw='{"bestScore":-1,"bestWave":2}'
    assert.deepEqual(records(),{bestScore:0,bestWave:0})
    raw='invalid'
    assert.deepEqual(records(),{bestScore:0,bestWave:0})
  }finally{
    if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor)
    else delete globalThis.localStorage
  }
})
