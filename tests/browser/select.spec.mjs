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
