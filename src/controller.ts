import { createStore, type ReadableStore } from '@palmui/core';
import { normalizeSelection, sameSelectValue, toggleSelection, toggleAllSelection, findNextEnabledIndex, type SelectValue, type ModelValue, type SelectableOption } from './model.js';
export interface SelectionOption extends SelectableOption { readonly value:SelectValue; readonly label:string }
export interface SelectionOptions { multiple?:boolean|undefined; toggleSelect?:boolean|undefined; nullable?:boolean|undefined; disabled?:boolean|undefined; modelValue?:ModelValue|undefined; options?:readonly SelectionOption[]|undefined; onChange?:((value:ModelValue)=>void)|undefined }
export interface SelectionState { readonly open:boolean; readonly query:string; readonly highlightedIndex:number; readonly selected:readonly SelectValue[]; readonly options:readonly SelectionOption[] }
export interface SelectController extends ReadableStore<SelectionState> {
  configure(options:SelectionOptions):void; setValue(value:ModelValue):void; setOptions(options:readonly SelectionOption[]):void;
  show():void; close():void; search(query:string):void; highlight(direction:1|-1):void; setHighlightedIndex(index:number):void; select(value:SelectValue):void; selectAll():void; clear():void; destroy():void;
}
const selectionRevisions=new WeakMap<SelectController,()=>number>();
/** @internal Monotonic selection writes, including explicit equal-value writes. */
export function selectRevision(controller:SelectController):number|undefined{return selectionRevisions.get(controller)?.();}
export function createSelectController(initial:SelectionOptions={}):SelectController {
  let options={...initial},disposed=false,revision=0,configurationRevision=0;
  const selection=(value:ModelValue|undefined)=>{const values=normalizeSelection(value);return Object.freeze(options.multiple?values:values.slice(0,1));};
  const store=createStore<SelectionState>(Object.freeze({open:false,query:'',highlightedIndex:-1,selected:selection(initial.modelValue),options:Object.freeze([...(initial.options??[])])}));
  function publish(patch:Partial<SelectionState>){if(!disposed)store.setSnapshot(Object.freeze({...store.getSnapshot(),...patch}));}
  function setValue(value:ModelValue){if(disposed)return;revision++;const next=selection(value),previous=store.getSnapshot().selected;if(next.length===previous.length&&next.every((item,i)=>sameSelectValue(item,previous[i]!)))return;publish({selected:next});}
  function change(value:ModelValue){
    const expected=selection(value);
    setValue(value);
    const current=store.getSnapshot().selected;
    if(disposed||expected.length!==current.length||!expected.every((item,i)=>sameSelectValue(item,current[i]!)))return false;
    options.onChange?.(value);
    return !disposed;
  }
  function model():ModelValue {const selected=store.getSnapshot().selected;return options.multiple?[...selected]:selected[0]??null;}
  function close(){if(store.getSnapshot().open)publish({open:false,query:'',highlightedIndex:-1});}
  function setOptions(items:readonly SelectionOption[]){
    const previous=store.getSnapshot(),active=previous.options[previous.highlightedIndex];
    const highlightedIndex=previous.open&&active?items.findIndex(item=>!item.disabled&&sameSelectValue(item.value,active.value)):-1;
    publish({options:Object.freeze([...items]),highlightedIndex});
  }
  function blocked(){return disposed||options.disabled;}
  const controller:SelectController={
    getSnapshot:store.getSnapshot,subscribe:store.subscribe,setValue,setOptions,close,
    configure(next){
      if(disposed)return;
      const observedConfiguration=configurationRevision;
      let expectedSelectionRevision=revision;
      const configured={...next};
      if(disposed||configurationRevision!==observedConfiguration)return;
      const version=++configurationRevision;
      const current=()=>!disposed&&configurationRevision===version;
      options=configured;
      if(configured.disabled)close();
      if(!current())return;
      if(!configured.multiple&&store.getSnapshot().selected.length>1){
        expectedSelectionRevision++;
        setValue(store.getSnapshot().selected[0]??null);
      }
      if(!current())return;
      if(configured.options)setOptions(configured.options);
      if(!current())return;
      // Only normalization belongs to this operation; observer value writes win.
      if(configured.modelValue!==undefined&&revision===expectedSelectionRevision)setValue(configured.modelValue);
    },
    show(){if(!blocked()&&!store.getSnapshot().open)publish({open:true,query:'',highlightedIndex:-1});},
    search(query){if(!blocked()&&store.getSnapshot().open)publish({query,highlightedIndex:-1});},
    highlight(direction){if(!blocked()&&store.getSnapshot().open){const s=store.getSnapshot();publish({highlightedIndex:findNextEnabledIndex(s.options,s.highlightedIndex,direction)});}},
    setHighlightedIndex(index){if(!blocked()&&store.getSnapshot().open){const item=store.getSnapshot().options[index];publish({highlightedIndex:Number.isInteger(index)&&item&&!item.disabled?index:-1});}},
    select(value){if(blocked())return;const item=store.getSnapshot().options.find(item=>sameSelectValue(item.value,value));if(!item||item.disabled)return;change(toggleSelection(model(),value,!!options.multiple,options.nullable!==false&&options.toggleSelect!==false));if(!options.multiple)close();},
    selectAll(){if(blocked()||!options.multiple)return;change(toggleAllSelection(model(),store.getSnapshot().options.filter(item=>!item.disabled).map(item=>item.value)));},
    clear(){if(!blocked()&&options.nullable!==false)change(options.multiple?[]:null);},
    destroy(){if(disposed)return;disposed=true;try{const current=store.getSnapshot();if(current.open)store.setSnapshot(Object.freeze({...current,open:false,query:'',highlightedIndex:-1}));}finally{store.destroy();}},
  };
  selectionRevisions.set(controller,()=>revision);
  return controller;
}
