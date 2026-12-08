import {test,expect} from '@playwright/test';

test('repeated open and destroy release native select viewport and document listeners',async({page})=>{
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
   const options=Array.from({length:1000},(_,i)=>({value:i,label:'Choice '+i}));
   let opened=0;
   try{
     for(let i=0;i<cycles;i++){
       const binding=mountSelect(host,{options,virtual:true,modelValue:500,searchable:false});
       try{
         binding.show();
         if(binding.controller.getSnapshot().open)opened++;
         await new Promise(done=>requestAnimationFrame(done));
       }finally{binding.destroy();binding.destroy();}
       if(host.children.length!==1||host.firstElementChild!==keep)throw Error('Owned select DOM was not released');
     }
   }finally{host.remove();}
   await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
   return opened;
 },cycles);
 try{
   // Warm up module initialization before taking the baseline.
   expect(await run(1)).toBe(1);
   await session.send('HeapProfiler.collectGarbage');
   const before=await listenerCounts();
   const initial={dom:await session.send('Memory.getDOMCounters'),heap:await session.send('Runtime.getHeapUsage')};
   expect(await run(50)).toBe(50);
   await session.send('HeapProfiler.collectGarbage');
   const after=await listenerCounts();
   const final={dom:await session.send('Memory.getDOMCounters'),heap:await session.send('Runtime.getHeapUsage')};
   expect(after).toEqual(before);
   console.log('SELECT_LIFECYCLE '+JSON.stringify({cycles:50,options:1000,initial,final,listeners:after}));
 }finally{await session.detach();}
});
