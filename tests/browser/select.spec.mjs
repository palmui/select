import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('native combobox skips disabled rows and retains form semantics',async({page})=>{
 const combo=page.getByRole('combobox',{name:'Choice',exact:true});await combo.click();
 const search=page.getByRole('combobox',{name:'Поиск',exact:true});await expect(search).toBeFocused();
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 await expect(combo).toContainText('Three');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('choice'))).toBe('3');
 await page.getByRole('button',{name:'Reset'}).click();await expect(combo).toContainText('One');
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
