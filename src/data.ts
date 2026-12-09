import { createStore, type ReadableStore } from '@palmui/core';
import { mergeOptions, type SelectValue } from './model.js';
export interface SelectLoadContext { signal: AbortSignal }
export interface AsyncResult<T> { data: T[] | null; next?: AsyncOptionsFn<T> | null | undefined }
export type AsyncOptionsFn<T> = (context?: SelectLoadContext) => Promise<AsyncResult<T>>;
export interface DataSource<T> {
  active: boolean;
  items?: readonly T[] | undefined;
  loader?: AsyncOptionsFn<T> | undefined;
  delay?: number | undefined;
}
export interface SelectDataState<T> {
  readonly items: readonly T[];
  readonly isLoading: boolean;
  readonly isLoadingMore: boolean;
  readonly error: Error | null;
  readonly hasMore: boolean;
  readonly revision: number;
}
export interface SelectDataController<T> extends ReadableStore<SelectDataState<T>> {
  reset(source: DataSource<T>): void;
  loadMore(): Promise<void>;
  retry(): Promise<void>;
  destroy(): void;
}
const immutable = <T>(items: readonly T[]): readonly T[] => Object.freeze([...items]);
/** A single query owns its request, cursor, debounce and retry. No rendering, selection or framework state. */
export function createSelectData<T>(valueOf: (item:T)=>SelectValue, onObserverError?: (error:unknown)=>void): SelectDataController<T> {
  const store=createStore<SelectDataState<T>>(Object.freeze({items:immutable<T>([]),isLoading:false,isLoadingMore:false,error:null,hasMore:false,revision:0}));
  let controller:AbortController|undefined, timer:ReturnType<typeof setTimeout>|undefined;
  let next:AsyncOptionsFn<T>|null=null;
  let failed:{loader:AsyncOptionsFn<T>;append:boolean}|undefined;
  let revision=0, active=false, disposed=false;
  function publish(patch:Partial<SelectDataState<T>>) {
    if(!disposed) notify(patch);
  }
  function notify(patch:Partial<SelectDataState<T>>) {
    try{store.setSnapshot(Object.freeze({...store.getSnapshot(),...patch}));}
    catch(error){try{onObserverError?.(error);}catch{/* Observers do not own request lifetime. */}}
  }
  function cancel() {
    const version=++revision,previous=controller;
    if(timer!==undefined) clearTimeout(timer);
    // Detach all obsolete state before invoking synchronous abort listeners.
    timer=undefined;controller=undefined;next=null;failed=undefined;
    previous?.abort();
    return version;
  }
  async function request(loader:AsyncOptionsFn<T>,append:boolean,version=revision):Promise<void> {
    if(disposed||!active||version!==revision||controller) return;
    const token=new AbortController(); controller=token;
    const current=()=>!disposed&&active&&revision===version&&controller===token&&!token.signal.aborted;
    failed=undefined;publish({isLoading:!append,isLoadingMore:append,error:null});
    try {
      if(!current())return;
      let stop: () => void = () => {};
      const aborted = Symbol('aborted');
      const cancellation = new Promise<typeof aborted>(resolve => {
        const cancel = () => resolve(aborted);
        token.signal.addEventListener('abort',cancel,{once:true});
        stop = () => token.signal.removeEventListener('abort',cancel);
        if(token.signal.aborted) cancel();
      });
      let result: AsyncResult<T> | typeof aborted;
      try { result = await Promise.race([loader({signal:token.signal}),cancellation]); } finally { stop(); }
      if(result===aborted || !current())return;
      const incoming=result.data??[];
      if(!current())return;
      const cursor=result.next??null;
      if(!current())return;
      if(!Array.isArray(incoming)||(cursor!==null&&typeof cursor!=='function')) throw new TypeError('Invalid select page');
      const items=mergeOptions(append?store.getSnapshot().items:[],incoming,valueOf);
      if(!current())return;
      next=cursor;
      publish({items:immutable(items),hasMore:next!==null});
    } catch(cause) {
      if(!current())return;
      let error:Error;
      try{error=cause instanceof Error?cause:new Error(String(cause));}
      catch{error=new Error('Select request failed',{cause});}
      // Error conversion can execute provider code and retire this request.
      if(!current())return;
      failed={loader,append};
      publish({error});
    } finally {
      if(current()) { controller=undefined;publish({isLoading:false,isLoadingMore:false}); }
    }
  }
  function reset(source:DataSource<T>) {
    if(disposed)return;
    // Prepare the new source before retiring the old one. Caller-provided
    // value accessors may throw or synchronously reset/destroy the controller.
    const previous=revision;
    const {active:nextActive,loader,items:seed,delay:rawDelay}=source;
    const items=immutable(mergeOptions([],seed??[],valueOf));
    const delay=Number.isFinite(rawDelay)&&rawDelay!>0?Math.min(2_147_483_647,rawDelay!):0;
    if(disposed||previous!==revision)return;
    const version=cancel();
    if(disposed||version!==revision)return;
    active=nextActive;
    const loading=active&&!!loader;
    publish({items,isLoading:loading,isLoadingMore:false,error:null,hasMore:false,revision});
    if(!loading||!loader||disposed||version!==revision)return;
    if(delay) timer=setTimeout(()=>{timer=undefined;void request(loader,false,version);},delay);
    else void request(loader,false,version);
  }
  return {
    getSnapshot:store.getSnapshot,subscribe:store.subscribe,reset,
    loadMore() {
      const state=store.getSnapshot();
      return next&&!state.error&&!state.isLoading&&!state.isLoadingMore?request(next,true):Promise.resolve();
    },
    retry() {
      const state=store.getSnapshot();
      return failed&&!state.isLoading&&!state.isLoadingMore?request(failed.loader,failed.append):Promise.resolve();
    },
    destroy(){if(!disposed){disposed=true;active=false;try{cancel();notify({isLoading:false,isLoadingMore:false,hasMore:false,error:null});}finally{store.destroy();}}},
  };
}
