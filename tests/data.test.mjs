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
 try{
  data.reset({active:true,delay:20,loader:async()=>{calls++;return {data:[1]}}});
  assert.equal(calls,0);assert.equal(data.getSnapshot().isLoading,true);
  data.reset({active:false,items:[2]});
  await new Promise(resolve=>setTimeout(resolve,35));assert.equal(calls,0);assert.deepEqual(data.getSnapshot().items,[2]);
  const entered=deferred(),loaded=deferred();
  data.reset({active:true,delay:20,loader:()=>{calls++;entered.resolve();return loaded.promise}});
  assert.equal(calls,0);
  await entered.promise;
  assert.equal(calls,1);assert.equal(data.getSnapshot().isLoading,true);
  loaded.resolve({data:[3]});await turn();
  assert.deepEqual(data.getSnapshot().items,[3]);assert.equal(data.getSnapshot().isLoading,false);
 }finally{data.destroy();}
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
  assert.ok(notifications>0,'the live request must notify its subscriber');
 data.destroy();assert.ok(signal.aborted);const after=notifications;
 pending.resolve({data:[3]});await turn();assert.equal(notifications,after);assert.deepEqual(data.getSnapshot().items,[]);
 assert.equal(data.getSnapshot().isLoading,false);
});

test('cancel settles a pagination call even if the provider ignores its signal',async()=>{
 const data=createSelectData(x=>x),provider=deferred();let signal,calls=0;
 try{
  data.reset({active:true,loader:async()=>({data:[1],next:context=>{calls++;signal=context.signal;return provider.promise;}})});
  await turn();
  assert.equal(data.getSnapshot().hasMore,true);
  const pending=data.loadMore();
  assert.equal(calls,1);assert.equal(signal.aborted,false);
  assert.equal(data.getSnapshot().isLoadingMore,true);
  data.reset({active:false,items:[2]});
  assert.equal(signal.aborted,true);
  await pending;
  provider.reject(new Error('late obsolete pagination failure'));await turn();
  const state=data.getSnapshot();
  assert.deepEqual(state.items,[2]);assert.equal(state.isLoading,false);assert.equal(state.isLoadingMore,false);
  assert.equal(state.hasMore,false);assert.equal(state.error,null);
  await data.retry();assert.equal(calls,1);
 }finally{data.destroy();}
});

test('synchronous abort observer cannot overwrite a newer reentrant query',async()=>{
 const data=createSelectData(x=>x);let newestCalls=0,staleCalls=0;
 data.reset({active:true,loader:({signal})=>{signal.addEventListener('abort',()=>data.reset({active:true,loader:async()=>{newestCalls++;return {data:[3]}}}));return new Promise(()=>{});}});
 data.reset({active:true,loader:async()=>{staleCalls++;return {data:[2]}}});
 await turn();assert.equal(newestCalls,1);assert.equal(staleCalls,0);assert.deepEqual(data.getSnapshot().items,[3]);assert.equal(data.getSnapshot().isLoading,false);
 data.destroy();
});
test('destroy blocks reentrant reset from abort and terminal state observers',async()=>{
 const data=createSelectData(x=>x);let calls=0,abortAttempts=0,terminalAttempts=0;
 const reset=()=>data.reset({active:true,loader:async()=>{calls++;return {data:[9]}}});
 data.reset({active:true,loader:({signal})=>{signal.addEventListener('abort',()=>{abortAttempts++;reset();});return new Promise(()=>{});}});
 data.subscribe(()=>{if(!data.getSnapshot().isLoading){terminalAttempts++;reset();}});
 data.destroy();await turn();assert.equal(calls,0);assert.equal(data.getSnapshot().isLoading,false);assert.deepEqual(data.getSnapshot().items,[]);
 assert.ok(abortAttempts>0,'the abort observer must attempt a reset');
 assert.ok(terminalAttempts>0,'the terminal state observer must attempt a reset');
});
test('throwing subscribers cannot strand asynchronous loading or retry',async()=>{
 const errors=[],seen=[],failure=new Error('render failed'),data=createSelectData(x=>x,error=>errors.push(error));
 let attempts=0;
 data.subscribe(()=>{throw failure});
 data.subscribe(()=>seen.push(data.getSnapshot()));
 try{
  data.reset({active:true,loader:async()=>({data:[1],next:async()=>{if(++attempts===1)throw Error('offline');return {data:[2]};}})});
  await turn();assert.equal(data.getSnapshot().isLoading,false);assert.deepEqual(data.getSnapshot().items,[1]);
  await data.loadMore();
  assert.equal(attempts,1);assert.equal(data.getSnapshot().error.message,'offline');
  assert.equal(data.getSnapshot().isLoadingMore,false);assert.deepEqual(data.getSnapshot().items,[1]);
  await data.retry();
  assert.equal(attempts,2);assert.deepEqual(data.getSnapshot().items,[1,2]);assert.equal(data.getSnapshot().isLoadingMore,false);
  assert.equal(data.getSnapshot().error,null);
  assert.equal(seen.at(-1),data.getSnapshot());
  assert.ok(seen.some(state=>state.isLoadingMore&&state.items.length===1));
  assert.ok(seen.some(state=>state.error?.message==='offline'));
  assert.ok(errors.length>0);
  for(const error of errors){assert.ok(error instanceof AggregateError);assert.deepEqual(error.errors,[failure]);}
 }finally{data.destroy();}
});

test('failed reset preserves an active request and its snapshot',async()=>{
 const failure=Error('invalid key'),data=createSelectData(x=>{if(x==='bad')throw failure;return x;}),task=deferred();let signal;
 data.reset({active:true,items:[1],loader:ctx=>{signal=ctx.signal;return task.promise}});
 const before=data.getSnapshot();
 assert.throws(()=>data.reset({active:false,items:['bad']}),error=>error===failure&&/invalid key/.test(error.message));
 assert.equal(data.getSnapshot(),before);assert.equal(signal.aborted,false);
 task.resolve({data:[2]});await turn();assert.deepEqual(data.getSnapshot().items,[2]);assert.equal(data.getSnapshot().isLoading,false);
 data.destroy();
});
test('failed reset retains a failed pagination cursor for retry',async()=>{
 let attempts=0;const failure=Error('invalid key'),data=createSelectData(x=>{if(x==='bad')throw failure;return x;});
 const next=async()=>{if(++attempts===1)throw Error('offline');return {data:[2]};};
 data.reset({active:true,loader:async()=>({data:[1],next})});await turn();await data.loadMore();
 const before=data.getSnapshot();assert.equal(before.error.message,'offline');
 assert.throws(()=>data.reset({active:false,items:['bad']}),error=>error===failure&&/invalid key/.test(error.message));assert.equal(data.getSnapshot(),before);
 await data.retry();assert.deepEqual(data.getSnapshot().items,[1,2]);assert.equal(data.getSnapshot().error,null);assert.equal(attempts,2);data.destroy();
});
test('a reentrant reset during seed indexing takes precedence',()=>{
 const data=createSelectData(x=>{if(x==='outer')data.reset({active:false,items:['inner']});return x;});
 data.reset({active:false,items:['outer']});assert.deepEqual(data.getSnapshot().items,['inner']);data.destroy();
});

test('empty initial and pagination pages with a continuation remain loadable',async()=>{
 const data=createSelectData(row=>row.id);const calls=[];
 try{
  const tail=async()=>{calls.push('tail');return {data:[{id:2,label:'second'}]};};
  const empty=async()=>{calls.push('empty');return {data:[],next:tail};};
  data.reset({active:true,loader:async()=>{calls.push('initial');return {data:null,next:empty};}});
  await turn();
  assert.deepEqual(data.getSnapshot().items,[]);assert.equal(data.getSnapshot().hasMore,true);
  await data.loadMore();
  assert.deepEqual(data.getSnapshot().items,[]);assert.equal(data.getSnapshot().hasMore,true);
  await data.loadMore();
  assert.deepEqual(data.getSnapshot().items,[{id:2,label:'second'}]);assert.equal(data.getSnapshot().hasMore,false);
  await data.loadMore();
  assert.deepEqual(calls,['initial','empty','tail']);
 }finally{data.destroy();}
});
