import {test,expect} from './coverage-fixture.mjs'

for(const update of ['model','options']){
  test(`virtual height preserves its anchor when the same update changes ${update}`,async({page})=>{
    await page.setViewportSize({width:1000,height:800})
    await page.goto('/tests/browser/fixture.html')
    await expect(page.locator('body')).toHaveAttribute('data-ready','true')
    await page.evaluate(async()=>{
      const {mountSelect}=await import('/dist/index.js')
      const host=document.createElement('main'),style=document.createElement('style')
      host.id='combined-height-audit'
      host.style.cssText='position:fixed;left:16px;top:20px;width:280px;padding:12px;--audit-font:14px'
      style.textContent=`
        #combined-height-audit .dropdown-options {
          box-sizing:border-box;height:243px;max-height:243px;flex:none;
          padding-top:7.5px;padding-bottom:2.25px;
        }
        #combined-height-audit .palm-ui-selectbox-option {
          font-size:var(--audit-font);line-height:1.5;padding-block:4px;border-block-width:0;
        }
      `
      document.head.append(style);document.body.append(host)
      const items=Array.from({length:10000},(_,value)=>({value,label:'Row '+value}))
      const changes=[]
      const binding=mountSelect(host,{
        label:'Combined virtual update',options:items,virtual:true,itemHeight:32,
        nullable:false,alignItemWithTrigger:false,modelValue:0,searchable:false,
        onChange:value=>changes.push(value),
      })
      const list=host.querySelector('[role=listbox]')
      window.combinedHeightAudit={
        scroll(){list.scrollTop=3215.5},
        update(kind){
          host.style.setProperty('--audit-font','32px')
          binding.update({itemHeight:48,...(kind==='model'
            ?{modelValue:1}
            :{options:items.map(item=>({...item,label:'Updated '+item.value}))})})
        },
        read(){
          const rows=[...list.querySelectorAll('[role=option]')]
          const height=rows[0]?.getBoundingClientRect().height
          const top=list.getBoundingClientRect().top+list.clientTop
          const anchor=rows.find(row=>{
            const rect=row.getBoundingClientRect()
            return rect.top<=top&&rect.bottom>top
          })
          return {
            height,anchor:anchor?.getAttribute('aria-label')??null,
            fraction:anchor&&height?(top-anchor.getBoundingClientRect().top)/height:null,
            count:rows.length,selection:binding.controller.getSnapshot().selected,changes,
          }
        },
        destroy(){binding.destroy();host.remove();style.remove();delete window.combinedHeightAudit},
      }
    })
    const read=()=>page.evaluate(()=>window.combinedHeightAudit.read())
    try{
      await page.getByRole('combobox',{name:'Combined virtual update',exact:true}).click()
      await page.evaluate(()=>window.combinedHeightAudit.scroll())
      await expect.poll(async()=>{
        const state=await read();return {height:state.height,anchor:state.anchor}
      }).toEqual({height:32,anchor:'Row 100'})
      const before=await read()
      await page.evaluate(kind=>window.combinedHeightAudit.update(kind),update)
      await expect.poll(async()=>{
        const state=await read();return {height:state.height,anchor:state.anchor}
      }).toEqual({height:56,anchor:update==='model'?'Row 100':'Updated 100'})
      const after=await read()
      expect(after.fraction).not.toBeNull()
      expect(Math.abs(after.fraction-before.fraction)*56).toBeLessThanOrEqual(1.5)
      expect(after.count).toBeLessThan(60)
      expect(after.selection).toEqual(update==='model'?[1]:[0])
      expect(after.changes).toEqual([])
    }finally{await page.evaluate(()=>window.combinedHeightAudit.destroy())}
  })
}
