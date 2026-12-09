import {test,expect} from './coverage-fixture.mjs'

async function geometry(list,index){
  return list.evaluate((element,index)=>{
    const row=[...element.querySelectorAll('[data-index]')].find(row=>Number(row.dataset.index)===index)
    if(!row)return null
    const style=element.ownerDocument.defaultView.getComputedStyle(element)
    const top=element.getBoundingClientRect().top+element.clientTop
    const rect=row.getBoundingClientRect()
    return {
      startGap:rect.top-top-parseFloat(style.paddingTop),
      endGap:top+element.clientHeight-parseFloat(style.paddingBottom)-rect.bottom,
      remaining:element.scrollHeight-element.scrollTop-element.clientHeight,
      scroll:element.scrollTop,
      count:element.querySelectorAll('[role=option]').length,
    }
  },index)
}
for(const nullable of [false,true]){
  for(const [top,bottom] of [[0,0],[4,4],[2,10],[7.5,2.25],[192,4]]){
    test(`native virtual typeahead nullable=${nullable} padding=${top}/${bottom} reveals the full first and last options`,async({page})=>{
      await page.setViewportSize({width:1000,height:800})
      await page.goto('/tests/browser/virtual-padding.html?nullable='+nullable+'&top='+top+'&bottom='+bottom)
      await expect(page.locator('body')).toHaveAttribute('data-ready','true')
      const combo=page.getByRole('combobox',{name:'Virtual padding'}),list=page.getByRole('listbox')
      await combo.click()
      await expect(combo).toHaveAttribute('aria-expanded','true')
      await page.keyboard.press('End')
      const last=list.getByRole('option',{name:'Row 9999',exact:true})
      await expect(last).toBeAttached()
      await expect(combo).toHaveAttribute('aria-activedescendant',await last.getAttribute('id'))
      await expect.poll(async()=>{
        const result=await geometry(list,9999)
        return !!result&&result.startGap>=-1&&result.endGap>=-1&&result.remaining<=1&&result.count<80
      }).toBe(true)
      await page.keyboard.press('ArrowUp')
      const previous=list.getByRole('option',{name:'Row 9998',exact:true})
      await expect(previous).toBeAttached()
      await expect(combo).toHaveAttribute('aria-activedescendant',await previous.getAttribute('id'))
      await page.keyboard.press('Home')
      const first=list.getByRole('option',{name:nullable?'No selection':'Row 0',exact:true})
      await expect(first).toBeAttached()
      await expect(combo).toHaveAttribute('aria-activedescendant',await first.getAttribute('id'))
      await expect.poll(async()=>{
        const result=await geometry(list,nullable?-1:0)
        return !!result&&result.startGap>=-1&&result.endGap>=-1&&result.scroll===0&&result.count<80
      }).toBe(true)
      await page.keyboard.press('End')
      await expect(last).toBeAttached()
      await page.keyboard.press('Enter')
      await expect(combo).toHaveAttribute('aria-expanded','false')
      expect(await page.evaluate(()=>window.paddingAudit.changes)).toEqual([9999])
      await page.evaluate(()=>window.paddingAudit.destroy())
      await expect(combo).toHaveCount(0)
    })
  }
}
