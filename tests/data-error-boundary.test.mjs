import test from 'node:test';
import assert from 'node:assert/strict';
import { createSelectData } from '../dist/index.js';
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const rejectReasons=[
 ['null-prototype object',()=>Object.create(null)],
 ['throwing conversion',()=>({[Symbol.toPrimitive](){throw new Error('conversion failed')}})],
 ['throwing prototype lookup',()=>new Proxy({}, {getPrototypeOf(){throw new Error('prototype lookup failed')}})],
];
for(const [name,reason] of rejectReasons){
 test('pagination reports '+name+' as an error and retries the same cursor',async()=>{
  const data=createSelectData(x=>x);let attempts=0;
  const next=async()=>{if(++attempts===1)throw reason();return {data:[2]};};
  try{
   data.reset({active:true,loader:async()=>({data:[1],next})});await turn();
   await data.loadMore();
   const failed=data.getSnapshot();
   assert.deepEqual(failed.items,[1]);assert.ok(failed.error instanceof Error);assert.ok(failed.error.message.length>0);
   assert.equal(failed.hasMore,true);assert.equal(failed.isLoading,false);assert.equal(failed.isLoadingMore,false);
   await data.loadMore();assert.equal(attempts,1);
   await data.retry();assert.equal(attempts,2);assert.deepEqual(data.getSnapshot().items,[1,2]);
   assert.equal(data.getSnapshot().hasMore,false);assert.equal(data.getSnapshot().error,null);assert.equal(data.getSnapshot().isLoadingMore,false);
  }finally{data.destroy();}
 });
}
for(const mode of ['initial','pagination']){
 for(const outcome of ['new source','destroyed']){
  test(mode+' failure conversion cannot overwrite a '+outcome,async()=>{
   const data=createSelectData(x=>x);let attempts=0;
   const reason={ [Symbol.toPrimitive](){
    if(outcome==='destroyed')data.destroy();else data.reset({active:true,items:[3],loader:async()=>({data:[4]})});
    return 'obsolete failure';
   }};
   const fail=async()=>{attempts++;throw reason;};
   try{
    data.reset({active:true,items:[1],loader:mode==='initial'?fail:async()=>({data:[1],next:fail})});
    await turn();
    if(mode==='pagination')await data.loadMore();
    await turn();
    const state=data.getSnapshot();assert.deepEqual(state.items,outcome==='destroyed'?[1]:[4]);
    assert.equal(state.error,null);assert.equal(state.isLoading,false);assert.equal(state.isLoadingMore,false);assert.equal(state.hasMore,false);
    await data.retry();assert.equal(attempts,1);
   }finally{data.destroy();}
  });
 }
}
for(const reason of [new Error('offline'),'offline',null,42]){
 test('initial failure preserves the ordinary error contract for '+String(reason),async()=>{
  const data=createSelectData(x=>x);let attempts=0;
  try{
   data.reset({active:true,loader:async()=>{if(++attempts===1)throw reason;return {data:[7]};}});
   await turn();const state=data.getSnapshot();assert.ok(state.error instanceof Error);
   if(reason instanceof Error)assert.equal(state.error,reason);else assert.equal(state.error.message,String(reason));
   assert.equal(state.isLoading,false);await data.retry();assert.deepEqual(data.getSnapshot().items,[7]);assert.equal(data.getSnapshot().error,null);
  }finally{data.destroy();}
 });
}
for(const [name,reason] of rejectReasons){
 test('initial load publishes '+name+' as a recoverable error',async()=>{
  const data=createSelectData(x=>x);let attempts=0;
  try{
   data.reset({active:true,loader:async()=>{if(++attempts===1)throw reason;return {data:[7]};}});
   await turn();const state=data.getSnapshot();assert.ok(state.error instanceof Error);assert.ok(state.error.message.length>0);
   assert.equal(state.isLoading,false);assert.equal(state.isLoadingMore,false);
   await data.retry();assert.equal(attempts,2);assert.deepEqual(data.getSnapshot().items,[7]);assert.equal(data.getSnapshot().error,null);
  }finally{data.destroy();}
 });
}
