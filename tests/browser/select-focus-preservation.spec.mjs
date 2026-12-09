import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/fixture.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed']){
  for(const scenario of ['choose','empty','clear','escape','all-search','all-no-search','parent','open']){
    const handoffs=['none','local','outer',...(!['empty','clear'].includes(scenario)?['inside']:[])]
    for(const handoff of handoffs){
      test('native select preserves '+handoff+' focus on '+scenario+' in '+mode,async({page})=>{
        const errors=[]
        page.on('pageerror',error=>errors.push(error.message))
        await page.evaluate(async({mode,scenario,handoff})=>{
          const {mountSelect}=await import('/dist/index.js')
          const outer=document.createElement('section'),outside=document.createElement('button')
          outside.textContent='External application target';document.body.append(outer,outside)
          let tree=outer
          if(mode!=='document'){
            const shadow=outer.attachShadow({mode}),inner=document.createElement('section')
            shadow.append(inner);tree=inner.attachShadow({mode})
            for(const style of document.head.querySelectorAll('style'))tree.append(style.cloneNode(true))
          }
          const host=document.createElement('div'),local=document.createElement('button')
          host.style.cssText='position:fixed;top:80px;left:40px;width:280px'
          local.textContent='Local application target';tree.append(host,local)
          const items=[{value:0,label:'Zero'},{value:1,label:'One'},{value:2,label:'Two'}]
          const multiple=scenario.startsWith('all')
          const parent={value:3,label:'Parent',children:[{value:4,label:'Leaf'}]}
          const target=()=>handoff==='inside'?host.querySelector('.palm-ui-native-select-clear'):handoff==='local'?local:outside
          const changes=[]
          let armed=false,closeCount=0,openCount=0,calls=0
          const transfer=()=>{
            if(!armed||handoff==='none')return
            const element=target()
            if(!element||element.hidden||element.matches(':disabled')||!element.getClientRects().length)throw Error('Missing focus handoff target')
            element.focus({preventScroll:true})
            calls++
            if(element===outside?document.activeElement!==element:host.getRootNode().activeElement!==element)throw Error('Application focus handoff failed')
          }
          const binding=mountSelect(host,{
            label:'Focus audit',placeholder:'None',options:items,modelValue:scenario==='parent'?null:multiple?[0]:0,
            variant:scenario==='empty'?'typeahead':'default',nullable:true,clearable:true,
            searchable:!['empty','all-no-search','parent'].includes(scenario),
            multiple,showSelectAll:true,alignItemWithTrigger:false,
            ...(scenario==='parent'?{cascadeOptions:[parent],selectAnyLevel:true}:{}),
            onChange(value){changes.push(value);transfer()},
          })
          const root=host.querySelector('.palm-ui-selectbox')
          const combo=root.querySelector('button[role=combobox]')
          const search=root.querySelector('input[type=search]')
          const clear=root.querySelector('.palm-ui-native-select-clear')
          const parentAction=root.querySelector('.cascade-select-current')
          const all=[...root.querySelectorAll('button.dropdown-action')].at(-1)
          let wasOpen=false
          const unsubscribe=binding.controller.subscribe(()=>{
            const open=binding.controller.getSnapshot().open
            if(open===wasOpen)return
            wasOpen=open
            if(open){openCount++;if(scenario==='open')transfer()}
            else{closeCount++;if(scenario==='escape')transfer()}
          })
          combo.focus()
          if(!['clear','open'].includes(scenario)){
            binding.show()
            if(scenario==='choose')binding.controller.setHighlightedIndex(1)
            if(scenario==='parent'){
              binding.controller.setHighlightedIndex(0)
              // Drill down using the same public keyboard path as a consumer.
              combo.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))
            }
          }
          const initial=scenario==='clear'?clear:multiple?all:scenario==='parent'?parentAction:
            ['empty','open'].includes(scenario)?combo:search
          if(!initial||initial.hidden||initial.matches(':disabled')||!initial.getClientRects().length)throw Error('Missing initial focus target')
          initial.focus()
          if(host.getRootNode().activeElement!==initial)throw Error('Initial focus was not established')
          armed=true
          window.selectFocusAudit={
            result(){
              const focus=host.getRootNode().activeElement
              const state=binding.controller.getSnapshot()
              return {focus:document.activeElement===outside||focus===local?'external':focus===clear?'inside':focus===combo?'trigger':focus===search?'search':'other',
                open:state.open,expanded:combo.getAttribute('aria-expanded'),selected:[...state.selected],changes,closeCount,openCount,calls}
            },
            destroy(){armed=false;unsubscribe();binding.destroy();outer.remove();outside.remove();delete window.selectFocusAudit},
          }
        },{mode,scenario,handoff})
        try{
          await page.keyboard.press(scenario==='escape'?'Escape':'Enter')
          const staysOpen=['all-search','all-no-search','open'].includes(scenario)
          const open=staysOpen&&!['local','outer'].includes(handoff)
          const selected=['empty','clear'].includes(scenario)?[]:scenario==='choose'?[1]:scenario==='parent'?[3]:scenario.startsWith('all')?[0,1,2]:[0]
          const changes=['empty','clear'].includes(scenario)?[null]:scenario==='choose'?[1]:scenario==='parent'?[3]:scenario.startsWith('all')?[[0,1,2]]:[]
          const focus=handoff==='inside'?'inside':handoff==='local'||handoff==='outer'?'external':
            ['all-search','open'].includes(scenario)?'search':'trigger'
          expect(await page.evaluate(()=>window.selectFocusAudit.result())).toEqual({
            focus,open,expanded:String(open),selected,changes,
            closeCount:!open&&scenario!=='clear'?1:0,openCount:scenario==='clear'?0:1,calls:handoff==='none'?0:1,
          })
          expect(errors).toEqual([])
        }finally{await page.evaluate(()=>window.selectFocusAudit?.destroy())}
      })
    }
  }
}
