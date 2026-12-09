import {test,expect} from './coverage-fixture.mjs'

async function sample(page){
  return page.evaluate(()=>{
    const host=document.querySelector('#alignment-audit')
    const anchor=host?.querySelector('.palm-ui-selectbox-trigger')
    const popup=host?.querySelector('.palm-ui-selectbox-dropdown')
    const list=popup?.querySelector('[role=listbox]')
    const selected=list?.querySelector('[aria-selected=true]')
    if(!anchor||!popup||!list||!selected||popup.hidden)return null
    const a=anchor.getBoundingClientRect(),b=popup.getBoundingClientRect(),c=selected.getBoundingClientRect()
    return {anchorTop:a.top,top:b.top,bottom:b.bottom,height:b.height,scroll:list.scrollTop,
      error:Math.abs(a.top+a.height/2-c.top-c.height/2),viewport:innerHeight}
  })
}

for(const native of [true,false]){
  for(const index of [0,25,119,null]){
    const virtual=index===null
    test('native typeahead restores opening geometry after temporary constraints (ResizeObserver='+native+', selected='+index+')',async({page})=>{
      const errors=[]
      page.on('pageerror',error=>errors.push(error.message))
      if(!native)await page.addInitScript(()=>Object.defineProperty(window,'ResizeObserver',{value:undefined,configurable:true}))
      await page.setViewportSize({width:700,height:650})
      await page.goto('/tests/browser/fixture.html')
      await expect(page.locator('body')).toHaveAttribute('data-ready','true')
      await page.evaluate(async({virtual,index})=>{
        const {mountSelect}=await import('/dist/index.js')
        document.body.style.minHeight='2000px'
        const host=document.createElement('div')
        host.id='alignment-audit'
        host.style.cssText='position:absolute;top:240px;left:40px;width:240px'
        document.body.append(host)
        const options=Array.from({length:virtual?10000:120},(_,value)=>({value,label:'Row '+value}))
        const binding=mountSelect(host,{label:'Aligned native select',placeholder:'No selection',options,
          variant:'typeahead',virtual,itemHeight:32,nullable:virtual,alignItemWithTrigger:true,modelValue:index})
        window.nativeAlignmentAudit={selection:()=>binding.controller.getSnapshot().selected,
          destroy(){binding.destroy();host.remove()}}
      },{virtual,index})
      const combo=page.getByRole('combobox',{name:'Aligned native select',exact:true})
      const list=page.locator('#alignment-audit [role=listbox]')
      const withinViewport=state=>!!state&&state.top>=-1&&state.bottom<=state.viewport+1
      try{
        await combo.click()
        await expect(combo).toHaveAttribute('aria-expanded','true')
        await expect.poll(async()=>{const state=await sample(page);return withinViewport(state)&&state.error<=3}).toBe(true)
        const initial=await sample(page),offset=initial.top-initial.anchorTop
        const margin=12
        const positioned=(state,anchorTop,viewport)=>{
          if(!state||!withinViewport(state))return false
          const height=Math.min(initial.height,viewport*.6)
          const top=Math.max(margin,Math.min(anchorTop+offset,viewport-margin-height))
          return Math.abs(state.anchorTop-anchorTop)<=1&&state.viewport===viewport
            &&Math.abs(state.height-height)<=1.5&&Math.abs(state.top-top)<=1.5
            &&Math.abs(state.scroll-1000)<=1
        }
        await list.evaluate(element=>{element.scrollTop=1000})
        await expect.poll(async()=>positioned(await sample(page),initial.anchorTop,650)).toBe(true)
        for(const height of [800,440,650]){
          await page.setViewportSize({width:700,height})
          await expect.poll(async()=>positioned(await sample(page),initial.anchorTop,height)).toBe(true)
          await page.evaluate(async()=>{for(let i=0;i<5;i++)await new Promise(resolve=>requestAnimationFrame(resolve))})
          expect(positioned(await sample(page),initial.anchorTop,height)).toBe(true)
        }
        await page.evaluate(()=>{
          document.querySelector('#alignment-audit').style.top='280px'
          window.dispatchEvent(new Event('resize'))
        })
        await expect.poll(async()=>positioned(await sample(page),initial.anchorTop+40,650)).toBe(true)
        for(const scroll of [80,0]){
          await page.evaluate(scroll=>window.scrollTo(0,scroll),scroll)
          await expect.poll(async()=>positioned(await sample(page),initial.anchorTop+40-scroll,650)).toBe(true)
        }
        await page.evaluate(()=>{
          document.querySelector('#alignment-audit').style.top='240px'
          window.dispatchEvent(new Event('resize'))
        })
        await expect.poll(async()=>positioned(await sample(page),initial.anchorTop,650)).toBe(true)
        await page.keyboard.press('Escape')
        await expect(combo).toHaveAttribute('aria-expanded','false')
        await expect(list.getByRole('option')).toHaveCount(0)
        await combo.click()
        await expect.poll(async()=>{const state=await sample(page);return withinViewport(state)&&state.error<=3}).toBe(true)
        expect(await page.evaluate(()=>window.nativeAlignmentAudit.selection())).toEqual(index===null?[]:[index])
      }finally{await page.evaluate(()=>{window.nativeAlignmentAudit.destroy();delete window.nativeAlignmentAudit})}
      await expect(combo).toHaveCount(0)
      expect(errors).toEqual([])
    })
  }
}
