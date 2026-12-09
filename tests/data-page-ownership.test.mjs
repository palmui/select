import test from 'node:test';
import assert from 'node:assert/strict';
import { createSelectData } from '../dist/index.js';
const turn=()=>new Promise(resolve=>setImmediate(resolve));

test('a lazy continuation remains usable after the first page is accepted',async()=>{
 const data=createSelectData(x=>x);let cursorCalls=0,available=true;
 const cursor=async()=>{cursorCalls++;return {data:[2]};};
 const page={data:[1],get next(){if(!available)throw new Error('continuation already consumed');available=false;return cursor;}};
 try{
  data.reset({active:true,loader:async()=>page});await turn();
  const first=data.getSnapshot();assert.deepEqual(first.items,[1]);assert.equal(first.error,null);assert.equal(first.hasMore,true);
  await data.loadMore();assert.deepEqual(data.getSnapshot().items,[1,2]);assert.equal(data.getSnapshot().hasMore,false);assert.equal(cursorCalls,1);
 }finally{data.destroy();}
});

for(const stage of ['initial','pagination']){
 for(const field of ['data','next']){
  for(const action of ['reset','destroy']){
   test(stage+' '+field+' accessor retiring its request stops obsolete provider work ('+action+')',async()=>{
    const indexed=[];const data=createSelectData(x=>{indexed.push(x);return x;});
    let retired,continuations=0,staleCursorCalls=0,reads=0,signal;
    const retire=()=>{
     if(retired)return;
     if(action==='reset')data.reset({active:false,items:[9]});else data.destroy();
     retired=data.getSnapshot();
    };
    const obsolete=async()=>{staleCursorCalls++;return {data:[8]};};
    const load=async context=>{signal=context.signal;return {
     get data(){if(field==='data')retire();return [2];},
     get next(){reads++;if(field==='next')retire();return obsolete;},
    };};
    try{
     data.reset({active:true,items:[1],loader:stage==='initial'?load:async()=>({data:[1],next:async context=>{continuations++;return load(context);}})});
     await turn();
     if(stage==='pagination')await data.loadMore();
     await turn();
     assert.ok(retired);assert.equal(signal.aborted,true);
     assert.equal(data.getSnapshot(),retired);
     assert.deepEqual(retired.items,action==='reset'?[9]:[1]);
     assert.equal(retired.error,null);assert.equal(retired.hasMore,false);assert.equal(retired.isLoading,false);assert.equal(retired.isLoadingMore,false);
     assert.equal(reads,field==='data'?0:1);
     assert.ok(!indexed.includes(2),'retired rows must not be indexed');
     await data.loadMore();await data.retry();assert.equal(staleCursorCalls,0);assert.equal(continuations,stage==='pagination'?1:0);
    }finally{data.destroy();}
   });
  }
 }
}
