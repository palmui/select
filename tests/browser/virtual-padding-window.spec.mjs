import {test,expect} from './coverage-fixture.mjs'

async function coverage(list,nullable){
  return list.evaluate((element,nullable)=>{
    const rows=[...element.querySelectorAll('[data-index]:not([data-empty-option])')]
    const height=rows[0]?.getBoundingClientRect().height
    if(!height||height<=0)return null
    const padding=Number.parseFloat(element.ownerDocument.defaultView.getComputedStyle(element).paddingTop)||0
    const top=element.getBoundingClientRect().top+element.clientTop
    const scroll=element.scrollTop,viewport=element.clientHeight
    const expected=[]
    // Independent interval oracle: enumerate all logical rows intersecting the actual viewport.
    for(let i=0;i<10000;i++){
      const offset=padding+(i+(nullable?1:0))*height
      if(offset+height>scroll&&offset<scroll+viewport)expected.push(i)
    }
    const positions=new Map(),duplicates=[],invalid=[],heightMismatches=[]
    for(const row of rows){
      const index=Number(row.dataset.index),rect=row.getBoundingClientRect()
      if(!Number.isInteger(index)||index<0||index>=10000){invalid.push(row.dataset.index);continue}
      if(positions.has(index))duplicates.push(index)
      else positions.set(index,rect)
      if(Math.abs(rect.height-height)>0.25)heightMismatches.push(index)
    }
    const expectedSet=new Set(expected)
    const unexpected=[...positions].filter(([index,rect])=>!expectedSet.has(index)
      &&Math.min(rect.top+rect.height,top+viewport)-Math.max(rect.top,top)>0.25).map(([index])=>index)
    const missing=expected.filter(i=>!positions.has(i))
    const misplaced=expected.filter(i=>{
      const rect=positions.get(i)
      return rect&&Math.abs(rect.top-top+scroll-(padding+(i+(nullable?1:0))*height))>0.25
    })
    return {missing,misplaced,duplicates,invalid,heightMismatches,unexpected,count:rows.length,height,expected:expected.length,scroll}
  },nullable)
}
for(const nullable of [false,true]){
  for(const [top,bottom] of [[0,0],[4,4],[2,10],[7.5,2.25],[192,4]]){
    test(`native virtual typeahead nullable=${nullable} padding=${top}/${bottom} renders every visible row`,async({page})=>{
      await page.setViewportSize({width:1000,height:800})
      await page.goto('/tests/browser/virtual-padding.html?nullable='+nullable+'&top='+top+'&bottom='+bottom)
      await expect(page.locator('body')).toHaveAttribute('data-ready','true')
      const combo=page.getByRole('combobox',{name:'Virtual padding'}),list=page.getByRole('listbox')
      await combo.click()
      await expect(list.getByRole('option',{name:'Row 0',exact:true})).toBeAttached()
      const height=await list.getByRole('option',{name:'Row 0',exact:true}).evaluate(row=>row.getBoundingClientRect().height)
      expect(height).toBeGreaterThan(0)
      for(const delta of [0,1,3,7,15]){
        const position=(100+(nullable?1:0))*height+delta
        await list.evaluate((element,position)=>{element.scrollTop=position},position)
        await expect.poll(async()=>{
          const value=await coverage(list,nullable)
          return !!value&&Math.abs(value.scroll-position)<=1&&value.expected>0
            &&value.missing.length===0&&value.misplaced.length===0&&value.count<80
            &&value.duplicates.length===0&&value.invalid.length===0
            &&value.heightMismatches.length===0&&value.unexpected.length===0
        }).toBe(true)
      }
      await page.evaluate(()=>window.paddingAudit.destroy())
      await expect(combo).toHaveCount(0)
    })
  }
}
