import {test,expect} from './coverage-fixture.mjs'

async function geometry(list,nullable){
  return list.evaluate((element,nullable)=>{
    const rows=[...element.querySelectorAll('[data-index]:not([data-empty-option])')]
    const height=rows[0]?.getBoundingClientRect().height
    if(!height||height<=0)return null
    const style=element.ownerDocument.defaultView.getComputedStyle(element)
    const padding=Number.parseFloat(style.paddingTop)||0
    const top=element.getBoundingClientRect().top+element.clientTop
    const scroll=element.scrollTop,viewport=element.clientHeight
    const positions=new Map(),duplicates=[],invalid=[],heightMismatches=[]
    for(const row of rows){
      const index=Number(row.dataset.index),rect=row.getBoundingClientRect()
      if(!Number.isInteger(index)||index<0||index>=10000){invalid.push(row.dataset.index);continue}
      if(positions.has(index))duplicates.push(index)
      else positions.set(index,rect)
      if(Math.abs(rect.height-height)>0.25)heightMismatches.push(index)
    }
    const unexpected=[...positions].filter(([index,rect])=>{
      const offset=padding+(index+(nullable?1:0))*height
      return (offset+height<=scroll||offset>=scroll+viewport)
        &&Math.min(rect.bottom,top+viewport)-Math.max(rect.top,top)>0.25
    }).map(([index])=>index)
    const anchor=[...positions].find(([,rect])=>rect.top<=top&&rect.bottom>top)
    const missing=[],misplaced=[]
    // Independent interval oracle based on rendered geometry, not virtualWindow.
    for(let i=0;i<10000;i++){
      const offset=padding+(i+(nullable?1:0))*height
      if(offset+height<=scroll||offset>=scroll+viewport)continue
      const rect=positions.get(i)
      if(!rect)missing.push(i)
      else if(Math.abs(rect.top-top+scroll-offset)>0.25)misplaced.push(i)
    }
    return {height,anchor:anchor?.[0],fraction:anchor?(top-anchor[1].top)/height:null,
      missing,misplaced,duplicates,invalid,heightMismatches,unexpected,count:rows.length,scroll}
  },nullable)
}

const transitions=[
  [[64,14,64]],
  [[64,14,64],[32,14,32]],
  [[32,32,56],[32,14,32]],
  [[48,32,56],[64,14,64]],
  [[16,14,32]],
  [[72,32,72],[36,14,36]],
]
for(const nullable of [false,true]){
  for(const variant of ['default','typeahead']){
    for(const [top,bottom] of [[0,0],[4,4],[7.5,2.25]]){
      test(`native ${variant} preserves anchor on reactive height changes (nullable=${nullable}, padding=${top}/${bottom})`,async({page})=>{
        await page.setViewportSize({width:1000,height:800})
        await page.goto('/tests/browser/virtual-height.html?nullable='+nullable+'&variant='+variant+'&top='+top+'&bottom='+bottom)
        await expect(page.locator('body')).toHaveAttribute('data-ready','true')
        const combo=page.getByRole('combobox',{name:'Virtual height'}),list=page.getByRole('listbox')
        await combo.click()
        await expect(combo).toHaveAttribute('aria-expanded','true')
        await expect(list.getByRole('option',{name:'Row 0',exact:true})).toBeAttached()
        try{
          for(const sequence of transitions){
            await page.evaluate(()=>window.heightAudit.change(32,14))
            await expect.poll(async()=>(await geometry(list,nullable))?.height).toBe(32)
            const position=top+(100+(nullable?1:0))*32+8
            await list.evaluate((element,value)=>{element.scrollTop=value},position)
            await expect.poll(async()=>{
              const state=await geometry(list,nullable)
              return !!state&&state.anchor===100&&Math.abs(state.scroll-position)<=1
                &&state.missing.length===0&&state.misplaced.length===0
                &&state.duplicates.length===0&&state.invalid.length===0
                &&state.heightMismatches.length===0&&state.unexpected.length===0
            }).toBe(true)
            const initial=await geometry(list,nullable)
            for(const [size,font,expectedHeight] of sequence){
              await page.evaluate(([size,font])=>window.heightAudit.change(size,font),[size,font])
              await expect.poll(async()=>{
                const state=await geometry(list,nullable)
                return !!state&&state.height===expectedHeight&&state.anchor===100&&state.fraction!==null
                  &&Math.abs(state.fraction-initial.fraction)*expectedHeight<=1.5
                  &&state.missing.length===0&&state.misplaced.length===0&&state.count<60
                  &&state.duplicates.length===0&&state.invalid.length===0
                  &&state.heightMismatches.length===0&&state.unexpected.length===0
              }).toBe(true)
              expect(await page.evaluate(()=>window.heightAudit.selection())).toEqual(nullable?[]:[0])
              expect(await page.evaluate(()=>window.heightAudit.changes)).toEqual([])
            }
          }
        }finally{await page.evaluate(()=>window.heightAudit.destroy())}
        await expect(combo).toHaveCount(0)
      })
    }
  }
}
