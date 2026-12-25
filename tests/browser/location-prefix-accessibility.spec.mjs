import {test,expect} from './coverage-fixture.mjs';

// The select-only combobox has an AX value distinct from its accessible name.
// A DOM text assertion cannot tell whether its visible prefix is excluded.
async function axValue(session){
  const {root}=await session.send('DOM.getDocument');
  const {nodeId}=await session.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#host button[role=combobox]'});
  expect(nodeId).not.toBe(0);
  const {node}=await session.send('DOM.describeNode',{nodeId});
  const {nodes}=await session.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
  const ax=nodes.find(x=>x.backendDOMNodeId===node.backendNodeId);
  expect(ax?.ignored).toBe(false);expect(ax?.role.value).toBe('combobox');expect(ax?.name.value).toBe('Location');
  return String(ax?.value?.value??'').trim().split(/\s+/).filter(Boolean).sort();
}
const expected=(kind,locale,prefix,show,second=false)=>{
  const ru=locale==='ru';
  if(kind==='country') return [second?(ru?'Франция':'France'):(ru?'Испания':'Spain'),...(show||prefix==='code'?[second?'FR':'ES']:[]),...(show||prefix==='calling-code'?[second?'+33':'+34']:[])].sort();
  return [second?(ru?'Лондон':'London'):(ru?'Париж':'Paris'),...(show||prefix==='offset'?[second?'UTC+01:00':'UTC+02:00']:[])].sort();
};
for(const kind of ['country','zone'])for(const prefix of kind==='country'?['code','calling-code','flag','icon','none']:['offset','icon','none'])for(const locale of ['en','ru'])for(const disabled of [false,true])for(const show of [true,false]){
  test(`${kind} ${prefix} ${locale} ${disabled?'disabled':'enabled'} ${show?'shown':'hidden'} metadata is exposed exactly once`,async({page,browserName})=>{
    test.skip(browserName!=='chromium','Computed AX value is tested through Chromium CDP');
    await page.setViewportSize({width:420,height:720});await page.emulateMedia({reducedMotion:'reduce'});
    const query=new URLSearchParams({kind,prefix,locale});if(disabled)query.set('disabled','');if(!show)query.set('hideMetadata','');
    await page.goto('/tests/browser/location-prefix-accessibility.html?'+query);await expect(page.locator('body')).toHaveAttribute('data-ready','true');
    const session=await page.context().newCDPSession(page);
    try{
      const trigger=page.getByRole('combobox',{name:'Location',exact:true});
      const value=()=>axValue(session);
      await expect.poll(value).toEqual(expected(kind,locale,prefix,show));
      const prefixNode=trigger.locator('.palm-ui-selectbox-prefix');
      if(['code','calling-code','offset'].includes(prefix)){
        await expect(prefixNode).toHaveText(prefix==='code'?'ES':prefix==='calling-code'?'+34':'UTC+02:00');
        await expect(prefixNode).toBeVisible();
      }
      else if(prefix!=='none')await expect(prefixNode).toHaveAttribute('aria-hidden','true');
      await page.locator('#before').focus();await page.keyboard.press('Tab');
      if(disabled){await expect(trigger).toBeDisabled();await expect(page.locator('#after')).toBeFocused();await page.keyboard.press('Enter');await expect(trigger).toHaveAttribute('aria-expanded','false');expect(await page.evaluate(()=>api.changes)).toEqual([]);return;}
      await expect(trigger).toBeFocused();await page.keyboard.press('Enter');
      const search=page.locator('.dropdown-search input');await expect(search).toBeFocused();
      await search.fill(kind==='country'?'FR':'London');
      const option=page.getByRole('option',{name:kind==='country'?/France|Франция/:/London|Лондон/});await expect(option).toHaveCount(1);await option.click();
      await expect(trigger).toBeFocused();await expect.poll(value).toEqual(expected(kind,locale,prefix,show,true));
      const chosen=kind==='country'?'FR':'Europe/London',initial=kind==='country'?'ES':'Europe/Paris';
      expect(await page.evaluate(()=>({model:api.binding.controller.getSnapshot().selected[0],form:new FormData(document.querySelector('form')).get('location'),changes:api.changes}))).toEqual({model:chosen,form:chosen,changes:[chosen]});
      await page.evaluate(initial=>api.binding.setValue(initial),initial);await expect.poll(value).toEqual(expected(kind,locale,prefix,show));
      expect(await page.evaluate(()=>api.changes)).toEqual([chosen]);
      // Clearing selection must not expose the fallback prefix glyph or stale text.
      await page.evaluate(()=>api.binding.setValue(null));
      await expect.poll(value).toEqual((locale==='ru'?(kind==='country'?'Выберите страну':'Выберите часовой пояс'):(kind==='country'?'Select country':'Select time zone')).split(' ').sort());
      expect(await page.evaluate(()=>api.changes)).toEqual([chosen]);
      if(prefix!=='none')await expect(prefixNode.locator('svg')).toHaveAttribute('aria-hidden','true');
    }finally{await session.detach();}
  });
}
test('generic custom prefix is decorative by default and supports explicit opt-in and removal',async({page,browserName})=>{
  test.skip(browserName!=='chromium','Computed AX value is tested through Chromium CDP');
  await page.goto('/tests/browser/location-prefix-accessibility.html?kind=generic');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  const session=await page.context().newCDPSession(page);
  try{
    const value=()=>axValue(session),prefix=page.locator('.palm-ui-selectbox-prefix');
    await expect.poll(value).toEqual(['Value']);await expect(prefix).toHaveAttribute('aria-hidden','true');
    await page.evaluate(()=>api.binding.update({prefixAriaHidden:false}));
    await expect.poll(value).toEqual(['Decorative','Value']);await expect(prefix).toHaveAttribute('aria-hidden','false');
    await page.evaluate(()=>api.binding.update({variant:'typeahead'}));
    await expect.poll(value).toEqual(['Value']);await expect(prefix).toBeHidden();
    await page.evaluate(()=>api.binding.update({variant:'default',prefixAriaHidden:undefined}));
    await expect.poll(value).toEqual(['Value']);await expect(prefix).toHaveAttribute('aria-hidden','true');
  }finally{await session.detach();}
});
