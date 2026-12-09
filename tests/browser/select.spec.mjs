import {test,expect} from './coverage-fixture.mjs';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('native combobox skips disabled rows and retains form semantics',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});await combo.click();
 const search=page.getByRole('combobox',{name:'Поиск',exact:true});await expect(search).toBeFocused();
 const disabled=page.getByRole('option',{name:'Disabled',exact:true});
 await expect(disabled).toHaveAttribute('aria-disabled','true');
 await disabled.evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true})));
 expect(await page.evaluate(()=>({selected:window.binding.controller.getSnapshot().selected,open:window.binding.controller.getSnapshot().open}))).toEqual({selected:[1],open:true});
 await page.keyboard.press('ArrowDown');
 await expect(search).toHaveAttribute('aria-activedescendant',await page.getByRole('option',{name:'One',exact:true}).getAttribute('id'));
 await page.keyboard.press('ArrowDown');
 await expect(search).toHaveAttribute('aria-activedescendant',await page.getByRole('option',{name:'Three',exact:true}).getAttribute('id'));
 await page.keyboard.press('Enter');
 await expect(combo).toContainText('Three');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('choice'))).toBe('3');
 await page.getByRole('button',{name:'Reset'}).click();await expect(combo).toContainText('One');
 expect(await page.evaluate(()=>({selected:window.binding.controller.getSnapshot().selected,form:new FormData(document.getElementById('form')).get('choice')}))).toEqual({selected:[1],form:'1'});
 await combo.click();await search.fill('Disabled');await expect(page.getByRole('option',{name:'Disabled'})).toHaveAttribute('aria-disabled','true');
 await page.keyboard.press('Escape');await expect(combo).toBeFocused();
});
test('remote search and pagination share independent data and retain selection',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Remote',exact:true});await combo.click();
 await page.getByRole('combobox',{name:'Поиск',exact:true}).fill('Query');
 await page.getByRole('option',{name:'Query',exact:true}).click();
 await page.getByRole('button',{name:'Загрузить ещё'}).click();
 await page.getByRole('option',{name:'More',exact:true}).click();
 await page.keyboard.press('Escape');await expect(combo).toContainText('Query, More');
 expect(await page.evaluate(()=>window.remote.controller.getSnapshot().selected)).toEqual(['Query','more']);
});
test('cascade drill-down selects leaf and disposal preserves caller host',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Cascade',exact:true});await combo.click();
 await page.getByRole('option',{name:'Parent',exact:false}).click();await page.getByRole('option',{name:'Leaf',exact:true}).click();
 await expect(combo).toContainText('Parent → Leaf');
 await page.evaluate(()=>{window.cascade.destroy();window.cascade.destroy();});
 await expect(page.locator('#cascade')).toBeAttached();await expect(page.locator('#cascade .palm-ui-selectbox')).toHaveCount(0);
});

test('native controls respect clearability, nullable policy and select-all of enabled rows',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});
 await page.evaluate(()=>window.binding.update({clearable:true,nullable:false}));
 await expect(page.getByRole('button',{name:'Очистить выбор'})).toHaveCount(0);
 await combo.click();await page.getByRole('option',{name:'One',exact:true}).click();
 await expect(combo).toContainText('One');
 await page.evaluate(()=>window.binding.update({clearable:true,nullable:true}));
 await page.getByRole('button',{name:'Очистить выбор'}).click();await expect(combo).toContainText('Выберите опцию');
 expect(await page.evaluate(()=>document.querySelector('#form').checkValidity())).toBe(false);
 await page.evaluate(()=>window.binding.update({multiple:true,showSelectAll:true,required:false}));
 await combo.click();await page.getByRole('button',{name:'Выбрать все'}).click();
 await expect(combo).toContainText('One, Three');
 await page.getByRole('button',{name:'Снять выбор'}).click();await expect(combo).toContainText('Выберите опцию');
});
test('cascade parent selection and localized labels work without Vue',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Cascade',exact:true});
 await page.evaluate(()=>window.cascade.update({selectAnyLevel:true,labels:{selectCurrent:'Choose parent',back:'Back'}}));
 await combo.click();await page.getByRole('option',{name:'Parent',exact:false}).click();
 await expect(page.getByRole('button',{name:'Back'})).toBeVisible();
 await page.getByRole('button',{name:'Choose parent'}).click();await expect(combo).toContainText('Parent');
});

test('native custom option content is text-safe and preserves accessible labels',async({page})=>{
 await page.evaluate(()=>window.binding.update({
   renderOption:(option,{document})=>{const strong=document.createElement('strong');strong.textContent='Custom '+option.label;return strong;},
   renderSelection:()=>'<img src=x onerror=alert(1)>'
 }));
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});await expect(combo).toContainText('<img');
 await combo.click();const row=page.getByRole('option',{name:'Three',exact:true});await expect(row.locator('strong')).toHaveText('Custom Three');
 await row.click();await expect(combo.locator('img')).toHaveCount(0);
 expect(await page.evaluate(()=>window.binding.controller.getSnapshot().selected)).toEqual([3]);
});
test('typeahead mode uses selected-row alignment without covering viewport edges',async({page})=>{
 await page.evaluate(()=>window.binding.update({variant:'typeahead',modelValue:3,alignItemWithTrigger:true}));
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});await combo.click();
 const row=page.getByRole('option',{name:'Three',exact:true});await expect(row).toBeVisible();
 const popup=page.locator('#host .palm-ui-typeahead-select-content');
 await expect(popup).toBeVisible();
 await expect(row).toHaveAttribute('aria-selected','true');
 const a=await combo.boundingBox(),b=await row.boundingBox();
 expect(Math.abs(a.y+a.height/2-b.y-b.height/2)).toBeLessThan(3);
 const geometry=await popup.evaluate(el=>{
  const p=el.getBoundingClientRect(),v=window.visualViewport;
  const x=v?.offsetLeft??0,y=v?.offsetTop??0,w=v?.width??innerWidth,h=v?.height??innerHeight;
  const margin=12,epsilon=1;
  return {visible:el.matches(':popover-open')&&p.width>0&&p.height>0,
   inside:p.left>=x+margin-epsilon&&p.top>=y+margin-epsilon&&p.right<=x+w-margin+epsilon&&p.bottom<=y+h-margin+epsilon};
 });
 expect(geometry).toEqual({visible:true,inside:true});
 expect(await page.evaluate(()=>({selected:window.binding.controller.getSnapshot().selected,value:new FormData(document.getElementById('form')).get('choice')}))).toEqual({selected:[3],value:'3'});
 await page.keyboard.press('Escape');await expect(combo).toBeFocused();
});

test('native synchronous search supports aliases and ranking without injecting foreign rows',async({page})=>{
 await page.evaluate(()=>window.binding.update({
   options:[{value:'CA',label:'Канада'},{value:'US',label:'США'},{value:'GB',label:'Великобритания'}],
   modelValue:null,
   search:(query,rows)=>query==='1'?[rows[1],rows[0],rows[1],{value:'foreign',label:'Foreign'}]:rows.filter(row=>row.value.toLowerCase()===query.toLowerCase())
 }));
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});await combo.click();
 const input=page.getByRole('combobox',{name:'Поиск',exact:true});
 await input.fill('1');
 await expect(page.getByRole('option')).toHaveText(['США','Канада']);
 await expect(page.getByRole('option',{name:'Foreign'})).toHaveCount(0);
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 await expect(combo).toContainText('США');
 expect(await page.evaluate(()=>new FormData(document.getElementById('form')).get('choice'))).toBe('US');
 await combo.click();await input.fill('gb');await expect(page.getByRole('option')).toHaveText(['Великобритания']);
 await page.evaluate(()=>window.binding.update({search:(_,rows)=>rows.slice(0,1)}));
 await expect(page.getByRole('option')).toHaveText(['Канада']);
});

test('native location selectors reuse canonical search and preserve form IDs',async({page})=>{
 const country=page.getByRole('combobox',{name:'Country',exact:true});await country.click();
 await page.getByRole('combobox',{name:'Search countries'}).fill('+44');
 await page.getByRole('option',{name:/United Kingdom/}).click();
 await expect(country).toContainText('United Kingdom');
 expect(await page.evaluate(()=>new FormData(document.getElementById('form')).get('country'))).toBe('GB');
 const zone=page.getByRole('combobox',{name:'Time zone',exact:true});await expect(zone).toContainText('UTC+05:30');
 await zone.click();await page.getByRole('combobox',{name:'Search time zones'}).fill('Asia/Kolkata');
 await expect(page.getByRole('option')).toHaveCount(1);await page.getByRole('option').click();
 expect(await page.evaluate(()=>new FormData(document.getElementById('form')).get('zone'))).toBe('Asia/Calcutta');
 await zone.click();await page.getByRole('combobox',{name:'Search time zones'}).fill('+05:45');
 await page.getByRole('option',{name:/Kathmandu/}).click();
 await expect(zone).toContainText('UTC+05:45');
 expect(await page.evaluate(()=>new FormData(document.getElementById('form')).get('zone'))).toBe('Asia/Kathmandu');
 await page.getByRole('button',{name:'Reset'}).click();await expect(zone).toContainText('UTC+05:30');await expect(country).toContainText('United States');
 await page.evaluate(()=>{window.zone.destroy();window.country.destroy();window.zone.destroy();});
 await expect(page.locator('#zone .palm-ui-selectbox')).toHaveCount(0);await expect(page.locator('#country .palm-ui-selectbox')).toHaveCount(0);
});

test('native explicit field sizes match shared height tokens and clear precedes chevron',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});
 await page.evaluate(()=>{document.documentElement.dataset.palmDensity='compact';window.binding.update({size:'md',clearable:true,nullable:true});});
 const root=page.locator('#host .palm-ui-selectbox');
 await expect(root).toHaveClass(/palm-ui-field-size--md/);
 const measure=token=>combo.evaluate((el,token)=>{
  const probe=document.createElement('span');
  probe.style.cssText='position:absolute;visibility:hidden;display:block;padding:0;border:0;height:var('+token+');width:1px';
  el.parentElement.append(probe);
  try{return {height:el.getBoundingClientRect().height,minimum:parseFloat(getComputedStyle(el).minHeight),expected:probe.getBoundingClientRect().height};}
  finally{probe.remove();}
 },token);
 const check=sample=>{
  expect(sample.expected).toBeGreaterThan(0);
  expect(sample.minimum).toBeCloseTo(sample.expected,2);
  expect(sample.height).toBeGreaterThanOrEqual(sample.expected-.02);
 };
 const medium=await measure('--palm-field-height-md');check(medium);
 const icon=combo.locator('.chevron-icon svg'),clear=page.getByRole('button',{name:'Очистить выбор'});
 await expect(icon).toBeVisible();await expect(clear.locator('svg')).toBeVisible();
 const a=await clear.boundingBox(),b=await icon.boundingBox();
 expect(a.x+a.width).toBeLessThanOrEqual(b.x+1);
 await page.evaluate(()=>window.binding.update({size:'sm'}));
 await expect(root).toHaveClass(/palm-ui-field-size--sm/);
 await expect(root).not.toHaveClass(/palm-ui-field-size--md/);
 const small=await measure('--palm-field-height-sm');check(small);
 expect(small.minimum).toBeLessThan(medium.minimum);
 await page.evaluate(()=>window.binding.update({size:'lg'}));
 await expect(root).toHaveClass(/palm-ui-field-size--lg/);
 const large=await measure('--palm-field-height-lg');check(large);
 expect(large.minimum).toBeGreaterThan(medium.minimum);
 await page.evaluate(()=>window.binding.update({size:undefined}));
 await expect(root).not.toHaveClass(/palm-ui-field-size--/);
 check(await measure('--palm-control-height'));
 await combo.click();await expect(page.locator('#host .dropdown-search .search-icon')).toBeVisible();
});

test('native selector glyphs use matching outline paths and clip flags',async({page})=>{
  const country=page.getByRole('combobox',{name:'Country',exact:true});
  await expect(country.locator('.chevron-icon svg path')).toHaveAttribute('d','M6 9l6 6l6 -6');
  const flag=country.locator('.palm-ui-location-select__flag--native');
  await expect(flag).toHaveCSS('overflow','hidden');
  await expect(flag).toHaveAttribute('aria-hidden','true');
  await page.evaluate(()=>window.binding.update({clearable:true,nullable:true}));
  const clear=page.getByRole('button',{name:'Очистить выбор'});
  await expect(clear.locator('svg path')).toHaveCount(2);
  await expect(clear.locator('svg path').first()).toHaveAttribute('d','M18 6l-12 12');
  await country.click();
  const search=page.locator('.palm-ui-selectbox-dropdown:visible .search-icon');
  await expect(search.locator('path')).toHaveCount(2);
});

test('native location prefixes remain visible when the selection is cleared',async({page})=>{
  const country=page.getByRole('combobox',{name:'Country',exact:true})
  const countryPrefix=country.locator('.palm-ui-selectbox-prefix')
  await expect(countryPrefix.locator('.palm-ui-location-select__flag')).toBeVisible()
  await page.evaluate(()=>window.country.setValue(null))
  await expect(countryPrefix.locator('svg')).toBeVisible()
  await expect(country).toContainText('Select country')
  await page.evaluate(()=>window.country.setValue('GB'))
  await expect(countryPrefix.locator('.palm-ui-location-select__flag')).toBeVisible()
  const zone=page.getByRole('combobox',{name:'Time zone',exact:true})
  await expect(zone.locator('.palm-ui-selectbox-prefix svg')).toBeVisible()
  await page.evaluate(()=>window.zone.setValue(null))
  await expect(zone.locator('.palm-ui-selectbox-prefix svg')).toBeVisible()
  await expect(zone).toContainText('Select time zone')
})
test('native custom prefix stays decorative and is removed when switched to typeahead',async({page})=>{
  const combo=page.getByRole('combobox',{name:'Choice',exact:true})
  await page.evaluate(()=>window.binding.update({renderPrefix:()=>'<img onerror=alert(1)>',modelValue:null}))
  const prefix=combo.locator('.palm-ui-selectbox-prefix')
  await expect(prefix).toHaveText('<img onerror=alert(1)>')
  await expect(prefix).toHaveAttribute('aria-hidden','true')
  await expect(prefix.locator('img')).toHaveCount(0)
  await page.evaluate(()=>window.binding.update({variant:'typeahead'}))
  await expect(prefix).toBeHidden()
  await page.evaluate(()=>window.binding.update({variant:'default',renderPrefix:undefined}))
  await expect(prefix).toBeHidden()
})

test('native clear button retains keyboard activation when the popup is closed',async({page})=>{
  const combo=page.getByRole('combobox',{name:'Choice',exact:true})
  const clear=page.getByRole('button',{name:'Очистить выбор'})
  await page.evaluate(()=>window.binding.update({clearable:true,nullable:true,modelValue:1}))
  for(const key of ['Enter','Space']){
    await expect(clear).toBeVisible()
    await clear.focus();await page.keyboard.press(key)
    await expect(combo).toHaveAttribute('aria-expanded','false')
    await expect(combo).toContainText('Выберите опцию')
    await expect(combo).toBeFocused()
    expect(await page.evaluate(()=>window.binding.controller.getSnapshot().selected)).toEqual([])
    await page.evaluate(()=>window.binding.setValue(1))
  }
  await combo.evaluate(el=>el.addEventListener('click',event=>event.preventDefault(),{capture:true,once:true}))
  await combo.click();await expect(combo).toHaveAttribute('aria-expanded','false')
})

test('explicit nullable single select offers a real empty option without a fake model value',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});
 await page.evaluate(()=>window.binding.update({nullable:true,clearable:false,placeholder:'None'}));
 await combo.click();
 const empty=page.getByRole('option',{name:'None',exact:true});
 await expect(empty).toBeVisible();await expect(empty).toHaveAttribute('aria-selected','false');
 await empty.click();await expect(combo).toContainText('None');await expect(combo).toBeFocused();
 expect(await page.evaluate(()=>window.binding.controller.getSnapshot().selected)).toEqual([]);
 await combo.click();await expect(empty).toHaveAttribute('aria-selected','true');
 const search=page.getByRole('combobox',{name:'Поиск',exact:true});
 await search.fill('Three');await expect(empty).toHaveCount(0);
 await search.fill('');await expect(empty).toBeVisible();
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowUp');await page.keyboard.press('Enter');
 await expect(combo).toBeFocused();await expect(combo).toContainText('None');
 await page.evaluate(()=>window.binding.update({nullable:false}));
 await combo.click();await expect(empty).toHaveCount(0);
});

test('typeahead select exposes common presentation hooks and measures its popup on each open',async({page})=>{
 await page.evaluate(()=>window.binding.update({variant:'typeahead',modelValue:3,alignItemWithTrigger:true,nullable:true}));
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});
 await expect(page.locator('#host .palm-ui-selectbox')).toHaveAttribute('data-variant','typeahead');
 await expect(combo).toHaveClass(/palm-ui-typeahead-select-trigger/);
 await expect(combo.locator('.palm-ui-selectbox-typeahead-chevron svg')).toHaveAttribute('width','16');
 await combo.click();const popup=page.locator('#host .palm-ui-typeahead-select-content');
 await expect(popup).toBeVisible();await expect(popup.locator('.palm-ui-typeahead-select-viewport')).toBeVisible();
 const a=await combo.boundingBox(),b=await popup.boundingBox();expect(b.width).toBeGreaterThanOrEqual(a.width-1);
 await page.keyboard.press('Escape');
 await page.evaluate(()=>window.binding.update({variant:'default'}));
 await expect(combo).not.toHaveClass(/palm-ui-typeahead-select-trigger/);
 await expect(combo.locator('.chevron-icon svg')).toHaveAttribute('width','18');
});

test('native popover has no browser padding and matches fixed-panel content geometry',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});await combo.click();
 const popup=page.locator('#host .palm-ui-selectbox-dropdown');await expect(popup).toBeVisible();
 await expect(popup).toHaveCSS('padding-top','0px');
 await expect(popup).toHaveCSS('padding-inline-start','0px');
 const geometry=await popup.evaluate(el=>{
   const style=getComputedStyle(el),outer=el.getBoundingClientRect(),inner=el.querySelector('.dropdown-search').getBoundingClientRect();
   return {offset:inner.x-outer.x,border:parseFloat(style.borderLeftWidth),width:inner.width,available:el.clientWidth};
 });
 expect(Math.abs(geometry.offset-geometry.border)).toBeLessThan(1);
 expect(Math.abs(geometry.width-geometry.available)).toBeLessThan(1);
});

test('native virtual typeahead rows use compact default height and regular rows use the normal grid',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});
 await page.evaluate(()=>window.binding.update({variant:'typeahead',virtual:true,nullable:false,options:Array.from({length:100},(_,i)=>({value:i,label:'Choice '+i})),modelValue:50}));
 await combo.click();
 const selected=page.locator('#host [role=option][aria-selected=true]');
 await expect(selected).toBeVisible();
 await expect(selected).toHaveCSS('height','32px');
 await expect(selected.locator('.option-check svg')).toHaveAttribute('width','16');
 await page.keyboard.press('Escape');
 await page.evaluate(()=>window.binding.update({variant:'default'}));
 await combo.click();
 await expect(page.locator('#host [role=option]').first()).toHaveCSS('height','44px');
 await page.keyboard.press('Escape');
});
test('native country rows reserve the selected check column for every option',async({page})=>{
 await page.getByRole('combobox',{name:'Country',exact:true}).click();
 const list=page.locator('#country [role=listbox]');
 await expect(list).toBeVisible();
 const edges=await list.locator('[role=option] .palm-ui-location-select__calling-code').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().right));
 expect(edges.length).toBe(3);
 expect(Math.max(...edges)-Math.min(...edges)).toBeLessThan(1);
});

test('live timezone clock does not schedule another timer after disposal inside a refresh subscriber',async({page})=>{
 const result=await page.evaluate(()=>{
   const realSet=window.setTimeout,realClear=window.clearTimeout,realNow=Date.now;
   const pending=new Map();let sequence=0;
   // At an exact minute, the live clock requests a 60-second timeout.
   Date.now=()=>Date.parse('2026-07-15T12:00:00Z');
   window.setTimeout=(fn,delay,...args)=>{if(delay===60000){const id=100000+(++sequence);pending.set(id,()=>fn(...args));return id}return realSet(fn,delay,...args)};
   window.clearTimeout=id=>{if(!pending.delete(id))realClear(id)};
   const host=document.createElement('div');host.style.width='260px';document.body.prepend(host);
   const binding=window.mountTimeZoneSelect(host,{label:'Live',showTime:true,detect:false,timeZones:['UTC','Europe/London']});
   try{
     binding.show();
     const before=pending.size;
     let entered=0;
     const stop=binding.controller.subscribe(()=>{entered++;binding.destroy()});
     const [id,run]=[...pending][0];pending.delete(id);run();
     stop();
     return {before,after:pending.size,removed:host.childElementCount===0,entered:entered>0};
   }finally{binding.destroy();host.remove();window.setTimeout=realSet;window.clearTimeout=realClear;Date.now=realNow;}
 });
 expect(result).toEqual({before:1,after:0,removed:true,entered:true});
});

test('native virtual select skips unchanged scroll windows and grouped lists retain their rows',async({page})=>{
 await page.goto('/tests/browser/fixture.html');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
 const result=await page.evaluate(()=>{
   const binding=window.binding;
   const source=Array.from({length:100},(_,i)=>({value:i,label:'Choice '+i}));
   let calls=0;
   binding.update({virtual:true,searchable:false,nullable:false,options:source,renderOption:item=>{calls++;return item.label;}});
   binding.show();
   const list=document.querySelector('#host [role=listbox]');
   const first=list.querySelector('[data-index="0"]');
   const before=calls;
   list.dispatchEvent(new Event('scroll'));
   const unchanged=!!first&&first.isConnected&&before>0&&calls===before&&list.querySelector('[data-index="0"]')===first;
   list.scrollTop=1200;
   list.dispatchEvent(new Event('scroll'));
   const advanced=calls>before&&list.querySelector('[data-index="0"]')===null;
   binding.close();
   binding.update({options:source.map(item=>({...item,group:'Group'}))});
   binding.show();
   const grouped=list.querySelector('[data-index="0"]'),count=calls;
   list.scrollTop=80;list.dispatchEvent(new Event('scroll'));
   return {unchanged,advanced,grouped:!!grouped&&grouped.isConnected&&calls===count&&list.querySelector('[data-index="0"]')===grouped};
 });
 expect(result).toEqual({unchanged:true,advanced:true,grouped:true});
});

test('closed native popups release option nodes, clear active descendants and reopen correctly',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});
 const list=page.locator('#host .dropdown-options');
 const search=page.locator('#host .search-input');
 await combo.click();
 await page.keyboard.press('ArrowDown');
 const active=list.getByRole('option',{name:'One',exact:true});
 const activeId=await active.getAttribute('id');expect(activeId).toBeTruthy();
 await expect(combo).toHaveAttribute('aria-activedescendant',activeId);
 await expect(search).toHaveAttribute('aria-activedescendant',activeId);
 const old=await active.elementHandle();
 await search.evaluate(el=>{
   const event=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
   Object.defineProperty(event,'keyCode',{value:229});
   el.dispatchEvent(event);
 });
 await expect(combo).toHaveAttribute('aria-expanded','true');
 expect(await page.evaluate(()=>window.binding.controller.getSnapshot().selected)).toEqual([1]);
 await page.keyboard.press('Escape');
 await expect(combo).toHaveAttribute('aria-expanded','false');
 await expect(combo).not.toHaveAttribute('aria-activedescendant');
 await expect(search).not.toHaveAttribute('aria-activedescendant');
 await expect(list.locator('[role="option"]')).toHaveCount(0);
 expect(await old.evaluate(el=>el.isConnected)).toBe(false);
 await combo.click();
 await expect(list.getByRole('option')).toHaveCount(3);
 expect(await active.evaluate((el,initial)=>el!==initial,old)).toBe(true);
 await old.dispose();
 await page.keyboard.press('ArrowDown');
 await page.keyboard.press('ArrowDown');
 await page.keyboard.press('Enter');
 await expect(combo).toContainText('Three');
 await expect(list.locator('[role="option"]')).toHaveCount(0);
});

test('native remote selection metadata keeps live labels and supports later selection from seeds',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Remote',exact:true});
 await page.evaluate(()=>window.remote.update({
   multiple:false,modelValue:null,searchAsync:undefined,
   selectedOptions:[{value:'seed',label:'Initial label'},{value:'later',label:'Later label'}],
   load:async()=>({data:[{value:'seed',label:'Server label'}]})
 }));
 await page.evaluate(()=>window.remote.setValue('later'));
 await expect(combo).toContainText('Later label');
 await page.evaluate(()=>window.remote.setValue('seed'));
 await expect(combo).toContainText('Initial label');
 await combo.click();
 await expect(page.getByRole('option',{name:'Server label'})).toBeVisible();
 await expect(combo).toContainText('Server label');
 await page.keyboard.press('Escape');
 await expect(combo).toContainText('Server label');
 await page.evaluate(()=>window.remote.update({selectedOptions:[{value:'seed',label:'Obsolete seed'},{value:'later',label:'New fallback'}]}));
 await expect(combo).toContainText('Server label');
 await page.evaluate(()=>window.remote.setValue('later'));
 await expect(combo).toContainText('New fallback');
});

test('native option refresh preserves keyboard identity and virtual scroll without selecting a stale index',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});
 await page.evaluate(()=>window.binding.update({virtual:true,searchable:true,nullable:false,options:Array.from({length:100},(_,i)=>({value:i,label:'Row '+i}))}));
 await combo.click();
 const list=page.locator('#host .dropdown-options'),search=page.locator('#host .search-input');
 await search.press('ArrowDown');
 await expect(search).toHaveAttribute('aria-activedescendant',await list.getByRole('option',{name:'Row 0',exact:true}).getAttribute('id'));
 await list.evaluate(el=>{el.scrollTop=1200;el.dispatchEvent(new Event('scroll'))});
 const top=await list.evaluate(el=>el.scrollTop);
 expect(top).toBeGreaterThan(500);
 await page.evaluate(()=>window.binding.update({options:Array.from({length:100},(_,i)=>({value:i,label:'Updated '+i}))}));
 await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBe(top);
 expect(await page.evaluate(()=>window.binding.controller.getSnapshot().highlightedIndex)).toBe(0);
 await page.evaluate(()=>window.binding.update({options:[{value:99,label:'Other'},{value:0,label:'Same identity'}]}));
 const same=list.getByRole('option',{name:'Same identity'});
 await expect(search).toHaveAttribute('aria-activedescendant',await same.getAttribute('id'));
 await search.press('Enter');
 await expect(combo).toContainText('Same identity');
 expect(await page.evaluate(()=>window.binding.controller.getSnapshot().selected)).toEqual([0]);
 await combo.click();await search.press('ArrowDown');
 await page.evaluate(()=>window.binding.update({options:[{value:99,label:'Other',disabled:true},{value:0,label:'Same identity'}]}));
 await expect(search).not.toHaveAttribute('aria-activedescendant');
 await search.press('Enter');await expect(combo).toHaveAttribute('aria-expanded','true');
 expect(await page.evaluate(()=>window.binding.controller.getSnapshot().selected)).toEqual([0]);
});

test('native select resets do not override newer values from any public selection entry point',async({page})=>{
 const result=await page.evaluate(async()=>{
   const form=document.querySelector('#form'),binding=window.binding,tick=()=>new Promise(resolve=>setTimeout(resolve,30));
   const read=()=>({value:[...binding.controller.getSnapshot().selected],serialized:new FormData(form).get('choice'),text:document.querySelector('#host .palm-ui-selectbox-text').textContent});
   form.reset();binding.setValue(3);await tick();const afterUpdate=read();
   form.reset();binding.controller.setValue(3);await tick();const sameValue=read();
   form.addEventListener('reset',()=>binding.update({modelValue:null}),{once:true});
   form.reset();await tick();const duringReset=read();
   form.reset();binding.setValue(3);await tick();const next=read();
   form.reset();await tick();const reset=read();
   return {afterUpdate,sameValue,duringReset,next,reset};
 });
 const three={value:[3],serialized:'3',text:'Three'};
 expect(result.afterUpdate).toEqual(three);expect(result.sameValue).toEqual(three);expect(result.next).toEqual(three);
 expect(result.duringReset.value).toEqual([]);expect(result.duringReset.serialized??'').toBe('');
 expect(result.reset).toEqual({value:[1],serialized:'1',text:'One'});
});

for (const mode of ['open','closed']) {
 test('native select distinguishes inside and outside interactions in '+mode+' nested shadow roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {mountSelect}=await import('/dist/index.js');
   const outer=document.createElement('div');outer.style.cssText='display:block;width:260px';document.body.prepend(outer);
   const enclosing=outer.attachShadow({mode:'closed'}),inner=document.createElement('div');enclosing.append(inner);
   const tree=inner.attachShadow({mode}),style=document.createElement('style');
   style.textContent='.palm-ui-selectbox{width:260px}.palm-ui-selectbox-trigger{display:block;width:240px;height:40px}.dropdown-options{height:48px;overflow:auto;list-style:none;margin:0;padding:0}.palm-ui-selectbox-option{height:24px}';
   const host=document.createElement('div'),sibling=document.createElement('button');sibling.textContent='Other';
   tree.append(style,host,sibling);
   const binding=mountSelect(host,{label:'Shadow select',options:Array.from({length:10},(_,i)=>({value:i,label:'Option '+i})),modelValue:0});
   const trigger=host.querySelector('.palm-ui-selectbox-trigger'),search=host.querySelector('input[type=search]');
   const pointer=target=>target.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true}));
   const open=()=>binding.controller.getSnapshot().open;
   try {
    binding.show();const opened=open();
    pointer(search);search.focus();const inside=open();
    search.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,composed:true}));
    const highlighted=search.getAttribute('aria-activedescendant');
    const activeOption=Boolean(highlighted&&tree.getElementById(highlighted));
    pointer(sibling);const siblingClosed=!open();
    binding.show();pointer(document.body);const documentClosed=!open();
    binding.show();sibling.focus();const focusClosed=!open();
    return {opened,inside,activeOption,siblingClosed,documentClosed,focusClosed};
   } finally {binding.destroy();outer.remove();}
  },mode);
  expect(result).toEqual({opened:true,inside:true,activeOption:true,siblingClosed:true,documentClosed:true,focusClosed:true});
 });
}

test('native select repositions on non-composed shadow scrolling',async({page})=>{
 const result=await page.evaluate(async()=>{
  const {mountSelect}=await import('/dist/index.js');
  const outer=document.createElement('div');outer.style.cssText='position:fixed;top:24px;left:24px;width:280px';document.body.append(outer);
  const tree=outer.attachShadow({mode:'closed'}),scroll=document.createElement('div'),space=document.createElement('div'),host=document.createElement('div'),style=document.createElement('style');
  style.textContent='.palm-ui-selectbox-trigger{display:block;width:240px;height:40px}.palm-ui-selectbox-dropdown{position:fixed;margin:0}.dropdown-options{height:60px;overflow:auto}';
  scroll.style.cssText='height:240px;overflow:auto';space.style.cssText='height:500px;padding-top:100px';space.append(host);scroll.append(space);tree.append(style,scroll);
  const binding=mountSelect(host,{label:'Scroll select',options:[{value:'a',label:'Alpha'},{value:'b',label:'Beta'}]});
  const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  try{
   binding.show();await frames();const panel=host.querySelector('.palm-ui-selectbox-dropdown');
   const anchor=host.querySelector('.palm-ui-selectbox-trigger'),before=panel.getBoundingClientRect(),anchorBefore=anchor.getBoundingClientRect();
   scroll.scrollTop=30;await frames();
   const after=panel.getBoundingClientRect(),anchorAfter=anchor.getBoundingClientRect();
   return {open:binding.controller.getSnapshot().open,visible:panel.matches(':popover-open')&&after.width>0&&after.height>0,
    scroll:scroll.scrollTop,anchorDelta:anchorAfter.top-anchorBefore.top,panelDelta:after.top-before.top};
  }finally{binding.destroy();outer.remove();}
 });
 expect(result).toMatchObject({open:true,visible:true,scroll:30});
 expect(result.anchorDelta).toBeCloseTo(-30,2);expect(result.panelDelta).toBeCloseTo(-30,2);
});

test('large virtual select navigates with a bounded window without re-rendering the selected value or native field',async({page})=>{
 const result=await page.evaluate(()=>{
  const binding=window.binding,host=document.getElementById('host');
  let optionCalls=0,selectionCalls=0;
  const options=Array.from({length:10000},(_,i)=>({value:i,label:'Row '+i}));
  binding.update({options,modelValue:0,nullable:false,searchable:false,virtual:true,
    renderOption:item=>{optionCalls++;return item.label;},renderSelection:items=>{selectionCalls++;return items.map(item=>item.label).join(', ');}});
  const trigger=host.querySelector('button[role=combobox]'),native=host.querySelector('select');
  const list=host.querySelector('[role=listbox]');
  const start=performance.now();binding.show();const openMs=performance.now()-start;
  const nativeOption=native.firstElementChild,initialRows=list.querySelectorAll('[data-index]').length;
  optionCalls=selectionCalls=0;
  const key=name=>trigger.dispatchEvent(new KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true}));
  key('End');
  const endRows=list.querySelectorAll('[data-index]').length,endCalls=optionCalls;
  const active=trigger.getAttribute('aria-activedescendant');
  const end=active&&list.querySelector('#'+active)?.getAttribute('aria-label');
  const stableNative=nativeOption!==null&&host.querySelector('select')===native&&native.firstElementChild===nativeOption&&nativeOption.isConnected;
  const selectRenderCalls=selectionCalls;
  optionCalls=0;key('ArrowUp');const upCalls=optionCalls,up=trigger.getAttribute('aria-activedescendant');
  const preceding=up&&list.querySelector('#'+up)?.getAttribute('aria-label');
  key('Enter');const value=binding.controller.getSnapshot().selected[0];
  const formValue=new FormData(document.getElementById('form')).get('choice');
  return {openMs,initialRows,endRows,endCalls,end,stableNative,selectRenderCalls,upCalls,preceding,value,formValue,closedRows:list.children.length};
 });
 console.log('SELECT_SCALE '+JSON.stringify(result));
 expect(result).toMatchObject({end:'Row 9999',stableNative:true,selectRenderCalls:0,preceding:'Row 9998',value:9998,formValue:'9998',closedRows:0});
 for(const key of ['initialRows','endRows','endCalls'])expect(result[key],key).toBeGreaterThan(0);
 for(const key of ['initialRows','endRows','endCalls','upCalls'])expect(result[key],key).toBeLessThan(80);
});


// A bounded final DOM alone is insufficient: opening must not temporarily
// materialize the full list in order to align the selected option.
const typeaheadScaleCases=[
 ...[1000,10000].flatMap(count=>[0,Math.floor(count/2),count-1].map(index=>({count,index,nullable:false,width:1000,height:800}))),
 ...[{width:400,height:500},{width:1000,height:800},{width:1400,height:1000}].map(view=>({count:10000,index:5000,nullable:true,...view})),
];
for(const scenario of typeaheadScaleCases){
 test('virtual typeahead bounds opening work for '+scenario.count+' options, selection '+scenario.index+', viewport '+scenario.width+'x'+scenario.height+', '+(scenario.nullable?'nullable':'required selection'),async({page})=>{
  await page.setViewportSize({width:scenario.width,height:scenario.height});
  const result=await page.evaluate(async({count,index,nullable,height})=>{
   const {mountSelect}=await import('/dist/index.js');
   const host=document.createElement('div');
   host.style.cssText='position:fixed;left:16px;top:'+Math.floor(height*.45)+'px;width:280px';
   document.body.append(host);
   const options=Array.from({length:count},(_,value)=>({value,label:'Row '+value}));
   let calls=0;
   const binding=mountSelect(host,{variant:'typeahead',virtual:true,nullable,alignItemWithTrigger:true,modelValue:index,
    options,renderOption:item=>{calls++;return item.label;}});
   const list=host.querySelector('[role=listbox]');
   const openings=[];
   try{
    for(let i=0;i<2;i++){
     const before=calls;
     binding.show();
     const selected=list.querySelector('[role=option][aria-selected=true]');
     const rect=selected?.getBoundingClientRect(),bounds=list.getBoundingClientRect();
     const snapshot={renders:calls-before,rows:list.querySelectorAll('[role=option]').length,
      label:selected?.textContent??null,visible:Boolean(rect&&rect.top>=bounds.top-1&&rect.bottom<=bounds.bottom+1)};
     binding.close();
     openings.push({...snapshot,closedRows:list.querySelectorAll('[role=option]').length});
    }
    return {openings,selected:binding.controller.getSnapshot().selected};
   }finally{binding.destroy();host.remove();}
  },scenario);
  expect(result.selected).toEqual([scenario.index]);
  for(const sample of result.openings){
   expect(sample).toMatchObject({label:'Row '+scenario.index,visible:true,closedRows:0});
   expect(sample.rows).toBeLessThan(50);
   // Public render factories must remain bounded by viewport size, not count.
   expect(sample.renders).toBeLessThan(200);
  }
 });
}

for(const variant of ['default','typeahead']){
 for(const [initialFont,font,customHeight] of [[14,14,undefined],[32,32,undefined],[14,32,undefined],[32,14,undefined],[14,32,72]]){
  test('virtual '+variant+' contains text and preserves its scroll anchor at '+initialFont+'→'+font+'px, requested height '+(customHeight??'default'),async({page})=>{
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   const result=await page.evaluate(async({variant,initialFont,font,customHeight})=>{
    const {mountSelect}=await import('/dist/index.js');
    const host=document.createElement('div'),style=document.createElement('style');
    host.id='select-font-audit';host.style.cssText='position:fixed;left:16px;top:200px;width:280px';
    document.head.append(style);document.body.append(host);
    const setFont=size=>style.textContent='#select-font-audit .palm-ui-selectbox-option{font-size:'+size+'px;line-height:1.5;padding-block:4px;border-block-width:0}';
    setFont(initialFont);
    const binding=mountSelect(host,{variant,virtual:true,nullable:false,options:Array.from({length:1000},(_,value)=>({value,label:'Row '+value})),modelValue:0,itemHeight:customHeight});
    const list=host.querySelector('[role=listbox]'),trigger=host.querySelector('[role=combobox]');
    list.style.padding='4px';
    const frames=async(count=8)=>{for(let i=0;i<count;i++)await new Promise(resolve=>requestAnimationFrame(resolve));};
    const sample=()=>{
     const rows=[...list.querySelectorAll('[data-index]')],bounds=list.getBoundingClientRect();
     const row=rows[0],label=row.querySelector('.option-label'),box=row.getBoundingClientRect(),content=label.getBoundingClientRect();
     return {height:box.height,contained:content.top>=box.top+3.9&&content.bottom<=box.bottom-3.9,
      first:rows.find(node=>node.getBoundingClientRect().bottom>bounds.top+1)?.dataset.index,rows:rows.length};
    };
    try{
     binding.show();await frames();list.scrollTop=3200;await frames();
     const before=sample();setFont(font);await frames(12);const after=sample();
     trigger.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));await frames();
     const active=trigger.getAttribute('aria-activedescendant'),node=active&&list.querySelector('#'+active);
     const rect=node?.getBoundingClientRect(),bounds=list.getBoundingClientRect();
     const end={label:node?.textContent,visible:Boolean(rect&&rect.top>=bounds.top-1&&rect.bottom<=bounds.bottom+1)};
     binding.close();
     return {before,after,end,remaining:list.querySelectorAll('[role=option]').length};
    }finally{binding.destroy();style.remove();host.remove();}
   },{variant,initialFont,font,customHeight});
   const standard=variant==='typeahead'?32:44;
   const expectedHeight=size=>Math.max(customHeight??standard,Math.ceil(size*1.5+8));
   expect(result.before).toMatchObject({height:expectedHeight(initialFont),contained:true});
   expect(result.after).toMatchObject({height:expectedHeight(font),contained:true,first:result.before.first});
   expect(result.before.rows).toBeLessThan(50);expect(result.after.rows).toBeLessThan(50);
   expect(result.end).toEqual({label:'Row 999',visible:true});expect(result.remaining).toBe(0);
   expect(errors).toEqual([]);
  });
 }
}
