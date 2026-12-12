import {test,expect} from '@playwright/test';

test('first and repeated native select teardown release listeners and do not retain DOM wrappers',{tag:'@chromium-cdp'},async({page})=>{
 test.setTimeout(30000);
 await page.goto('/tests/browser/fixture.html');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
 const session=await page.context().newCDPSession(page);
 const listenerCounts=async()=>{
   const result={};
   for(const expression of ['window','document','window.visualViewport']){
     const {result:target}=await session.send('Runtime.evaluate',{expression,objectGroup:'palmui-lifecycle'});
     if(!target.objectId)continue;
     try{
       const {listeners}=await session.send('DOMDebugger.getEventListeners',{objectId:target.objectId});
       for(const listener of listeners){
         if(!['pointerdown','focusin','resize','scroll'].includes(listener.type))continue;
         const key=expression+':'+listener.type+':'+listener.useCapture;
         result[key]=(result[key]??0)+1;
       }
     }finally{await session.send('Runtime.releaseObjectGroup',{objectGroup:'palmui-lifecycle'});}
   }
   return result;
 };
 const run=cycles=>page.evaluate(async cycles=>{
   const {mountSelect}=await import('/dist/index.js');
   const host=document.createElement('div');
   host.style.cssText='position:fixed;top:10px;left:10px;width:240px';
   const keep=document.createElement('span');keep.textContent='Caller content';
   host.append(keep);document.body.append(host);
   const refs=window.__palmSelectAuditRefs??=[];
   refs.push(new WeakRef(host));
   const options=Array.from({length:1000},(_,i)=>({value:i,label:'Choice '+i}));
   let opened=0;
   try{
     for(let i=0;i<cycles;i++){
       const binding=mountSelect(host,{options,virtual:true,modelValue:500,searchable:false});
       let trigger,list,listId;
       try{
         for(const child of host.children)if(child!==keep)refs.push(new WeakRef(child));
         trigger=host.querySelector('button[role="combobox"]');
         listId=trigger?.getAttribute('aria-controls');
         list=listId?document.getElementById(listId):null;
         if(!trigger||!list||list.getAttribute('role')!=='listbox')throw Error('Missing accessible combobox/listbox connection');
         refs.push(new WeakRef(list));
         binding.show();
         await new Promise(done=>requestAnimationFrame(done));
         const rect=list.getBoundingClientRect();
         const option=list.querySelector('[role="option"]');
         if(!binding.controller.getSnapshot().open||trigger.getAttribute('aria-expanded')!=='true'||!list.isConnected||getComputedStyle(list).visibility!=='visible'||rect.width<=0||rect.height<=0||!option||!option.getClientRects().length)throw Error('Select did not render an open listbox with options');
         opened++;
       }finally{binding.destroy();binding.destroy();}
       if(host.children.length!==1||host.firstElementChild!==keep||trigger?.isConnected||list?.isConnected||(listId&&document.getElementById(listId)))throw Error('Owned select DOM was not released');
     }
   }finally{host.remove();}
   await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
   return opened;
 },cycles);
 const sample=async()=>{
   await session.send('HeapProfiler.collectGarbage');
   await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   await session.send('HeapProfiler.collectGarbage');
   return {
     listeners:await listenerCounts(),
     dom:await session.send('Memory.getDOMCounters'),
     heap:await session.send('Runtime.getHeapUsage'),
     retainedWrappers:await page.evaluate(()=>(window.__palmSelectAuditRefs??[]).reduce((count,ref)=>count+(ref.deref()?.isConnected===false?1:0),0)),
   };
 };
 try{
   // Warm only the import, not a component lifecycle: a first-mount leak
   // must not be hidden in the baseline.
   await page.evaluate(()=>import('/dist/index.js').then(()=>undefined));
   const cold=await sample();
   // Positive control: prove that the CDP listener census detects a real
   // additional listener instead of silently reporting an empty result.
   await page.evaluate(()=>{window.__palmAuditListener=()=>{};window.addEventListener('resize',window.__palmAuditListener);});
   try{
     const control=await listenerCounts();
     expect(control['window:resize:false']??0).toBe((cold.listeners['window:resize:false']??0)+1);
   }finally{
     await page.evaluate(()=>{window.removeEventListener('resize',window.__palmAuditListener);delete window.__palmAuditListener;});
   }
   expect(await listenerCounts()).toEqual(cold.listeners);
   expect(await run(1)).toBe(1);
   const initial=await sample();
   expect(initial.listeners,'first teardown').toEqual(cold.listeners);
   const rounds=[];
   for(let round=0;round<5;round++){
     expect(await run(10)).toBe(10);
     const current=await sample();
     expect.soft(current.listeners,'teardown round '+round).toEqual(cold.listeners);
     rounds.push(current);
   }
   // Text-only options have no external image-document cache. Compare
   // multiple post-GC samples, not noisy single heap-byte readings.
   const early=[initial,...rounds.slice(0,2)],late=rounds.slice(-3);
   for(const key of ['documents','nodes','jsEventListeners']){
     expect.soft(Math.min(...late.map(row=>row.dom[key])),key+' persistent growth').toBeLessThanOrEqual(Math.max(...early.map(row=>row.dom[key])));
   }
   expect.soft(Math.min(...late.map(row=>row.retainedWrappers)),'persistent detached wrapper growth').toBeLessThanOrEqual(Math.max(...early.map(row=>row.retainedWrappers)));
   console.log('SELECT_LIFECYCLE '+JSON.stringify({cycles:51,options:1000,cold,initial,rounds}));
 }finally{
   try{await page.evaluate(()=>{delete window.__palmSelectAuditRefs;});}
   finally{await session.detach();}
 }
});
