import { test, expect } from './coverage-fixture.mjs';

async function suffixState(option,suffix){
  return option.evaluate((el,suffix)=>{
    const label=el.querySelector('.option-label'),text=label.firstChild;
    const range=document.createRange();range.setStart(text,text.textContent.length-suffix.length);range.setEnd(text,text.textContent.length);
    const list=el.closest('[role=listbox]'),clip=list.getBoundingClientRect(),box=label.getBoundingClientRect();
    const left=clip.left+list.clientLeft,right=left+list.clientWidth,top=clip.top+list.clientTop,bottom=top+list.clientHeight;
    const fragments=[...range.getClientRects()];
    return {visible:fragments.length>0&&fragments.every(f=>f.x>=Math.max(left,box.left)-1&&f.right<=Math.min(right,box.right)+1&&f.y>=Math.max(top,box.top)-1&&f.bottom<=Math.min(bottom,box.bottom)+1),
      width:label.clientWidth,scrollWidth:label.scrollWidth,viewportWidth:list.clientWidth,viewportScrollWidth:list.scrollWidth,scrollLeft:list.scrollLeft,rowHeight:el.getBoundingClientRect().height};
  },suffix);
}
async function verifySuffixPaint(page,option,suffix){
  const clips=await option.evaluate((el,suffix)=>{
    const label=el.querySelector('.option-label'),text=label.firstChild,range=document.createRange();
    range.setStart(text,text.textContent.length-suffix.length);range.setEnd(text,text.textContent.length);
    return [...range.getClientRects()].map(r=>({x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.right)-Math.floor(r.x),height:Math.ceil(r.bottom)-Math.floor(r.y)}));
  },suffix);
  let changed=0;
  for(const clip of clips){
    const visible=await page.screenshot({clip,animations:'disabled',caret:'hide'});
    const hidden=await page.screenshot({clip,animations:'disabled',caret:'hide',style:'.palm-ui-selectbox-option .option-label{visibility:hidden!important}'});
    changed+=await page.evaluate(async({visible,hidden})=>{
      async function pixels(value){
        const bitmap=await createImageBitmap(await(await fetch('data:image/png;base64,'+value)).blob());
        const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
        const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);
        return ctx.getImageData(0,0,bitmap.width,bitmap.height).data;
      }
      const a=await pixels(visible),b=await pixels(hidden);let count=0;
      for(let i=0;i<a.length;i+=4) if(Math.max(...[0,1,2].map(j=>Math.abs(a[i+j]-b[i+j])))>=40)count++;
      return count;
    },{visible:visible.toString('base64'),hidden:hidden.toString('base64')});
  }
  expect(changed).toBeGreaterThan(10);
}
async function waitHighlight(page,option){
  await expect(option).toHaveClass(/is-highlighted/);
  await expect.poll(()=>option.evaluate(el=>document.activeElement===el||document.activeElement?.getAttribute('aria-activedescendant')===el.id)).toBe(true);
}
for(const typeahead of [false,true])for(const virtual of [false,true])for(const wide of [false,true]){
 test(`full option suffix is available without changing selection: ${typeahead?'typeahead':'default'}/${virtual?'virtual':'regular'}/${wide?'wide':'narrow'}`,async({page})=>{
  await page.setViewportSize({width:wide?840:320,height:700});
  await page.emulateMedia({reducedMotion:'reduce'});
  const args=new URLSearchParams({...typeahead?{typeahead:''}:{},...virtual?{virtual:''}:{},...wide?{wide:''}:{}});
  await page.goto('/tests/browser/select-long-labels.html?'+args);
  await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  const labels=await page.evaluate(()=>api.entries.slice(0,2).map(x=>x.label));
  const trigger=page.getByRole('combobox'),list=page.getByRole('listbox');
  await page.locator('#before').focus();await page.keyboard.press('Tab');await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');await expect(list).toBeVisible();
  const a=page.getByRole('option',{name:labels[0],exact:true}),b=page.getByRole('option',{name:labels[1],exact:true});
  await page.keyboard.press('Home');await waitHighlight(page,a);await expect(a).toHaveAttribute('aria-selected','true');
  if(virtual)await expect(list).toHaveClass(/is-virtual/);
  const initialA=await suffixState(a,'Alpha'),initialB=await suffixState(b,'Beta');
  if(virtual&&!wide){
    const before=await list.evaluate(el=>el.scrollTop);
    for(let i=0;i<8;i++)await page.keyboard.press('ArrowRight');
    await expect.poll(async()=> (await suffixState(a,'Alpha')).visible).toBe(true);
    await expect.poll(async()=> (await suffixState(b,'Beta')).visible).toBe(true);
    await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBe(before);
  }else{
    expect(initialA.visible,JSON.stringify(initialA)).toBe(true);
    expect(initialB.visible,JSON.stringify(initialB)).toBe(true);
  }
  await verifySuffixPaint(page,a,'Alpha');await verifySuffixPaint(page,b,'Beta');
  expect(await page.evaluate(()=>api.changes)).toEqual([]);
  await page.keyboard.press('ArrowDown');await waitHighlight(page,b);
  if(virtual){
    expect((await suffixState(a,'Alpha')).rowHeight).toBe(initialA.rowHeight);
    expect((await suffixState(b,'Beta')).rowHeight).toBe(initialB.rowHeight);
    await page.keyboard.press('End');
    const end=page.getByRole('option',{name:'Short 37',exact:true});await waitHighlight(page,end);
    await page.keyboard.press('Home');await waitHighlight(page,a);
    await page.keyboard.press('ArrowDown');await waitHighlight(page,b);
  }
  await page.keyboard.press('Enter');await expect.poll(()=>page.evaluate(()=>api.changes)).toEqual(['b']);
  await expect(list).toHaveCount(0);await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');await expect(list).toBeVisible();await expect(b).toHaveAttribute('aria-selected','true');
  await page.keyboard.press('Escape');await expect(list).toHaveCount(0);await expect(trigger).toBeFocused();
  await page.keyboard.press('Tab');await expect(page.locator('#after')).toBeFocused();
  expect(await page.evaluate(()=>api.changes)).toEqual(['b']);
 });
}

test('unbroken text wraps inside a narrow regular popup',async({page})=>{
  await page.setViewportSize({width:320,height:700});await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/tests/browser/select-long-labels.html?unbroken');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  await page.locator('#before').focus();await page.keyboard.press('Tab');await page.keyboard.press('Enter');
  const list=page.getByRole('listbox'),labels=await page.evaluate(()=>api.entries.slice(0,2).map(x=>x.label));
  await expect(list).toBeVisible();
  for(const [i,suffix] of ['Alpha','Beta'].entries()){
    const option=page.getByRole('option',{name:labels[i],exact:true});expect((await suffixState(option,suffix)).visible).toBe(true);
    await verifySuffixPaint(page,option,suffix);
  }
  expect(await list.evaluate(el=>el.scrollWidth)).toBe(await list.evaluate(el=>el.clientWidth));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
});

test('virtual horizontal scroll also works through pointer wheel and preserves the search caret',async({page})=>{
  await page.setViewportSize({width:320,height:700});await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/tests/browser/select-long-labels.html?virtual&search');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  await page.locator('#before').focus();await page.keyboard.press('Tab');await page.keyboard.press('Enter');
  const list=page.getByRole('listbox'),search=page.locator('.dropdown-search input');
  await expect(search).toBeFocused();await expect(list).toHaveClass(/is-virtual/);
  const a=page.getByRole('option',{name:(await page.evaluate(()=>api.entries[0].label)),exact:true});
  await list.hover();await page.mouse.wheel(750,0);
  await expect.poll(async()=> (await suffixState(a,'Alpha')).visible).toBe(true);
  await verifySuffixPaint(page,a,'Alpha');
  await page.keyboard.press('ArrowLeft');await expect.poll(()=>list.evaluate(el=>el.scrollLeft)).toBeLessThan(150);
  await search.fill('o');await expect(list).toHaveClass(/is-virtual/);await expect(a).toBeVisible();
  await page.keyboard.press('End');
  const before=await list.evaluate(el=>el.scrollLeft);
  await page.keyboard.press('ArrowLeft');expect(await search.evaluate(el=>el.selectionStart)).toBe(0);
  expect(await list.evaluate(el=>el.scrollLeft)).toBe(before);
  await page.keyboard.press('ArrowRight');expect(await search.evaluate(el=>el.selectionStart)).toBe(1);
  expect(await list.evaluate(el=>el.scrollLeft)).toBe(before);
  for(let i=0;i<8;i++)await page.keyboard.press('ArrowRight');
  await expect.poll(async()=> (await suffixState(a,'Alpha')).visible).toBe(true);
  expect(await search.inputValue()).toBe('o');expect(await page.evaluate(()=>api.changes)).toEqual([]);
  await page.keyboard.press('Escape');await expect(page.getByRole('combobox')).toBeFocused();
});
