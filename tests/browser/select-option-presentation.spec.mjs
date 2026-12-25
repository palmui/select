import {test,expect} from './coverage-fixture.mjs';

async function compare(page,before,after,threshold){
  return page.evaluate(async({before,after,threshold})=>{
    async function pixels(value){
      const image=await createImageBitmap(await(await fetch('data:image/png;base64,'+value)).blob());
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
      return ctx.getImageData(0,0,image.width,image.height).data;
    }
    const a=await pixels(before),b=await pixels(after);
    if(a.length!==b.length)throw Error('capture dimensions changed');
    function luminance(data,i){return [0,1,2].reduce((sum,j)=>{const v=data[i+j]/255;return sum+(v<=.04045?v/12.92:((v+.055)/1.055)**2.4)*[.2126,.7152,.0722][j]},0)}
    let changed=0,contrasting=0;
    for(let i=0;i<a.length;i+=4){
      if(![0,1,2].some(j=>a[i+j]!==b[i+j]))continue;
      changed++;const l1=luminance(a,i),l2=luminance(b,i);
      if((Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05)>=threshold)contrasting++;
    }
    return {changed,contrasting};
  },{before:before.toString('base64'),after:after.toString('base64'),threshold});
}
async function clipFor(locator){
  const r=await locator.boundingBox();expect(r).not.toBeNull();
  return {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.x+r.width)-Math.floor(r.x),height:Math.ceil(r.y+r.height)-Math.floor(r.y)};
}
async function paint(page,option,selected){
  const result={};
  for(const [part,threshold] of selected?[['.option-label',4.5],['.option-check',3]]:[['.option-label',4.5]]){
    const clip=await clipFor(option.locator(part));
    const actual=await page.screenshot({clip,animations:'disabled',caret:'hide'});
    const hidden=await page.screenshot({clip,animations:'disabled',caret:'hide',style:'.palm-ui-selectbox-option '+part+'{visibility:hidden!important}'});
    result[part]=await compare(page,actual,hidden,threshold);
  }
  return result;
}
async function active(page,option){
  await expect(option).toHaveClass(/is-highlighted/);
  const id=await option.getAttribute('id');
  expect(id).toBeTruthy();
  await expect.poll(()=>page.evaluate(()=>document.activeElement?.getAttribute('aria-activedescendant'))).toBe(id);
}
for(const theme of ['midnight','paper'])for(const forcedColors of ['none','active'])for(const multiple of [false,true]){
 test(`selected label and check remain distinct during keyboard highlight: ${theme}/${forcedColors}/${multiple?'multiple':'single'}`,async({page})=>{
  await page.setViewportSize({width:800,height:700});
  await page.emulateMedia({forcedColors,reducedMotion:'reduce'});
  await page.goto('/tests/browser/select-option-presentation.html?'+new URLSearchParams({theme,...(multiple?{multiple:''}:{})}));
  await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  const trigger=page.getByRole('combobox');
  await page.locator('#before').focus();await page.keyboard.press('Tab');await expect(trigger).toBeFocused();
  await page.keyboard.press('ArrowDown');await expect(page.getByRole('listbox')).toBeVisible();
  const alpha=page.getByRole('option',{name:'Alpha',exact:true}),beta=page.getByRole('option',{name:'Beta',exact:true}),gamma=page.getByRole('option',{name:'Gamma',exact:true});
  await page.keyboard.press('Home');await active(page,alpha);await expect(alpha).toHaveAttribute('aria-selected','true');await expect(beta).toHaveAttribute('aria-selected','false');
  const highlighted=await paint(page,alpha,true);
  const row=await clipFor(alpha);
  const a=await page.screenshot({clip:row,animations:'disabled',caret:'hide'});
  await page.keyboard.press('ArrowDown');await active(page,beta);
  await expect(alpha).toHaveAttribute('aria-selected','true');await expect(beta).toHaveAttribute('aria-selected','false');
  const selected=await paint(page,alpha,true),unselected=await paint(page,beta,false);
  expect(await clipFor(alpha)).toEqual(row);
  const b=await page.screenshot({clip:row,animations:'disabled',caret:'hide'});
  const focus=await compare(page,a,b,3);
  await page.keyboard.press('End');await active(page,gamma);
  expect(await page.evaluate(()=>api.changes)).toEqual([]);
  await page.keyboard.press('ArrowUp');await active(page,beta);
  await page.keyboard.press('Enter');await expect.poll(()=>page.evaluate(()=>api.changes)).toEqual([multiple?['Alpha','Beta']:'Beta']);
  if(multiple){await expect(alpha).toHaveAttribute('aria-selected','true');await expect(beta).toHaveAttribute('aria-selected','true');await page.keyboard.press('Escape');}
  await expect(page.getByRole('listbox')).toHaveCount(0);await expect(trigger).toBeFocused();
  await page.keyboard.press('Tab');await expect(page.locator('#after')).toBeFocused();
  for(const observation of [highlighted,selected,unselected]){
    expect(observation['.option-label'].contrasting,JSON.stringify(observation)).toBeGreaterThan(10);
    if(observation['.option-check'])expect(observation['.option-check'].contrasting,JSON.stringify(observation)).toBeGreaterThan(5);
  }
  if(forcedColors==='active')expect(focus.contrasting,JSON.stringify(focus)).toBeGreaterThanOrEqual(100);
 });
}

for(const forcedColors of ['none','active'])test('borderless Typeahead preserves the selected option while focused: '+forcedColors,async({page})=>{
  await page.setViewportSize({width:800,height:700});
  await page.emulateMedia({forcedColors,reducedMotion:'reduce'});
  await page.goto('/tests/browser/select-option-presentation.html?theme=midnight&typeahead');
  await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  const trigger=page.getByRole('combobox');
  await page.locator('#before').focus();await page.keyboard.press('Tab');await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');await expect(page.getByRole('listbox')).toBeVisible();
  const alpha=page.getByRole('option',{name:'Alpha',exact:true}),beta=page.getByRole('option',{name:'Beta',exact:true});
  await page.keyboard.press('Home');
  await expect(alpha).toHaveClass(/is-highlighted/);
  await expect.poll(()=>alpha.evaluate(el=>document.activeElement===el||document.activeElement?.getAttribute('aria-activedescendant')===el.id)).toBe(true);
  await expect(alpha).toHaveAttribute('aria-selected','true');
  const highlighted=await paint(page,alpha,true);
  const clip=await clipFor(alpha);
  const a=await page.screenshot({clip,animations:'disabled',caret:'hide'});
  await page.keyboard.press('ArrowDown');await expect(beta).toHaveClass(/is-highlighted/);
  await expect.poll(()=>beta.evaluate(el=>document.activeElement===el||document.activeElement?.getAttribute('aria-activedescendant')===el.id)).toBe(true);
  await expect(alpha).toHaveAttribute('aria-selected','true');
  const selected=await paint(page,alpha,true);const b=await page.screenshot({clip,animations:'disabled',caret:'hide'});
  const focus=await compare(page,a,b,3);
  expect(await page.evaluate(()=>api.changes)).toEqual([]);
  await page.keyboard.press('Enter');await expect.poll(()=>page.evaluate(()=>api.changes)).toEqual(['Beta']);
  await expect(page.getByRole('listbox')).toHaveCount(0);await expect(trigger).toBeFocused();
  for(const obs of [highlighted,selected]){
    expect(obs['.option-label'].contrasting,JSON.stringify(obs)).toBeGreaterThan(10);
    expect(obs['.option-check'].contrasting,JSON.stringify(obs)).toBeGreaterThan(5);
  }
  if(forcedColors==='active')expect(focus.contrasting,JSON.stringify(focus)).toBeGreaterThanOrEqual(100);
});
