import test from 'node:test';
import assert from 'node:assert/strict';
import { createSelectData } from '../dist/index.js';
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
test('superseding a query aborts old request and discards late results',async()=>{
 const data=createSelectData(row=>row.id), old=deferred(), recent=deferred();let signal;
 data.reset({active:true,loader:context=>{signal=context.signal;return old.promise}});
 data.reset({active:true,loader:()=>recent.promise});
 assert.equal(signal.aborted,true);
 recent.resolve({data:[{id:2}]});await turn();old.resolve({data:[{id:1}]});await turn();
 assert.deepEqual(data.getSnapshot().items,[{id:2}]);assert.equal(data.getSnapshot().isLoading,false);
 data.destroy();
});
test('debounce invalidation prevents obsolete providers from starting',async()=>{
 const data=createSelectData(x=>x);let calls=0;
 data.reset({active:true,delay:20,loader:async()=>{calls++;return {data:[1]}}});
 data.reset({active:false,items:[2]});
 await new Promise(resolve=>setTimeout(resolve,35));assert.equal(calls,0);assert.deepEqual(data.getSnapshot().items,[2]);data.destroy();
});
test('pagination coalesces requests, retains previous records and retries failed cursor',async()=>{
 const data=createSelectData(row=>row.id);const pending=deferred();let attempts=0;
 const cursor=async()=>{attempts++;if(attempts===1)return pending.promise;return {data:[{id:2},{id:1,label:'updated'}],next:async()=>({data:[]})}};
 data.reset({active:true,loader:async()=>({data:[{id:1}],next:cursor})});await turn();
 const first=data.loadMore();await data.loadMore();assert.equal(attempts,1);
 pending.reject(new Error('offline'));await first;assert.equal(data.getSnapshot().error.message,'offline');assert.deepEqual(data.getSnapshot().items,[{id:1}]);
 await data.retry();assert.deepEqual(data.getSnapshot().items,[{id:1,label:'updated'},{id:2}]);assert.equal(data.getSnapshot().hasMore,true);
 await data.loadMore();assert.equal(data.getSnapshot().hasMore,false);data.destroy();
});
test('destroy aborts requests, releases subscribers and ignores late completion',async()=>{
 const data=createSelectData(x=>x);const pending=deferred();let signal;let notifications=0;
 data.subscribe(()=>notifications++);
 data.reset({active:true,loader:ctx=>{signal=ctx.signal;return pending.promise}});
 data.destroy();assert.ok(signal.aborted);const after=notifications;
 pending.resolve({data:[3]});await turn();assert.equal(notifications,after);assert.deepEqual(data.getSnapshot().items,[]);
 assert.equal(data.getSnapshot().isLoading,false);
});

test('cancel settles a pagination call even if the provider ignores its signal',async()=>{
 const data=createSelectData(x=>x);
 data.reset({active:true,loader:async()=>({data:[1],next:()=>new Promise(()=>{})})});
 await turn();
 const pending=data.loadMore();
 data.reset({active:false,items:[2]});
 await pending;
 assert.deepEqual(data.getSnapshot().items,[2]);
 data.destroy();
});
