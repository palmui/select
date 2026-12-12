import { selectGlyph } from './glyphs.js';
import { selectPopupGeometry, type SelectPopupAlignment } from './popup-geometry.js';
import { activeElementInTree, canRestoreFocus, createCleanupScope, listenFormReset, listenOutsideInteraction, listenToViewport, observeAnchorVisibility, viewportBounds, type Cleanup } from '@palmui/core';
import { createSelectController, selectRevision, type SelectController, type SelectionOption } from './controller.js';
import { createSelectData, type AsyncOptionsFn, type SelectLoadContext } from './data.js';
import { findNextEnabledIndex, createCascadeIndex, normalizeSelection, sameSelectValue, selectValueKey, virtualWindow, type ModelValue, type SelectValue } from './model.js';

export interface NativeSelectOption extends SelectionOption { readonly group?: string | undefined }
export interface NativeCascadeOption extends NativeSelectOption { readonly children?: readonly NativeCascadeOption[] | undefined }
export interface NativeSelectLabels {
  search?: string | undefined;
  back?: string | undefined;
  selectCurrent?: string | undefined;
  clear?: string | undefined;
  selectAll?: string | undefined;
  deselectAll?: string | undefined;
  loading?: string | undefined;
  empty?: string | undefined;
  error?: string | undefined;
  retry?: string | undefined;
  more?: string | undefined;
  required?: string | undefined;
}
export interface NativeOptionRenderContext {
  readonly document:Document;
  readonly index:number;
  readonly selected:boolean;
  readonly highlighted:boolean;
}
export interface NativeSelectionRenderContext {
  readonly document:Document;
  readonly values:readonly SelectValue[];
}
export type NativeSelectContent=Node|string|null|undefined;
export interface NativeSelectOptions {
  /** Return fresh detached, noninteractive presentation content. Strings are text, never HTML. */
  renderOption?: ((option:NativeSelectOption,context:NativeOptionRenderContext)=>NativeSelectContent)|undefined;
  renderSelection?: ((options:readonly NativeSelectOption[],context:NativeSelectionRenderContext)=>NativeSelectContent)|undefined;
  /** Optional noninteractive leading content, including when no value is selected. */
  renderPrefix?: ((options:readonly NativeSelectOption[],context:NativeSelectionRenderContext)=>NativeSelectContent)|undefined;
  alignItemWithTrigger?: boolean|undefined;
  labels?: NativeSelectLabels | undefined;
  appearance?: 'subtle' | 'filled' | 'transparent' | 'transparent-strong' | 'borderless' | 'borderless-raised' | undefined;
  size?: 'sm' | 'md' | 'lg' | undefined;
  error?: boolean | undefined;
  nullable?: boolean | undefined;
  clearable?: boolean | undefined;
  showSelectAll?: boolean | undefined;
  selectAnyLevel?: boolean | undefined;
  options?: readonly NativeSelectOption[] | undefined;
  selectedOptions?: readonly NativeSelectOption[] | undefined;
  load?: AsyncOptionsFn<NativeSelectOption> | undefined;
  /** Synchronous search may filter or reorder the supplied canonical rows. Remote search takes precedence. */
  search?: ((query:string, rows:readonly NativeSelectOption[])=>readonly NativeSelectOption[]) | undefined;
  searchAsync?: ((query:string, context?:SelectLoadContext)=>ReturnType<AsyncOptionsFn<NativeSelectOption>>) | undefined;
  modelValue?: ModelValue | undefined;
  label?: string | undefined;
  placeholder?: string | undefined;
  name?: string | undefined;
  form?: string | undefined;
  multiple?: boolean | undefined;
  searchable?: boolean | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  toggleSelect?: boolean | undefined;
  variant?: 'default' | 'typeahead' | undefined;
  virtual?: boolean | undefined;
  itemHeight?: number | undefined;
  debounceMs?: number | undefined;
  cascadeOptions?: readonly NativeCascadeOption[] | undefined;
  onChange?: ((value:ModelValue)=>void) | undefined;
}
export interface NativeSelectBinding {
  readonly controller: SelectController;
  setValue(value:ModelValue):void;
  update(options:Partial<NativeSelectOptions>):void;
  focus():void;
  show():void;
  close():void;
  destroy():void;
}
let sequence=0;
const mounted=new WeakSet<HTMLElement>();
/** A self-contained DOM renderer. Mount only into a connected, caller-owned host.
 * Existing host children are preserved. No HTML strings from options are interpreted. */
export function mountSelect(host:HTMLElement, initial:NativeSelectOptions={}):NativeSelectBinding {
  const doc=host.ownerDocument, view=doc.defaultView;
  if(!view||!host.isConnected)throw new Error('Select requires a connected host');
  if(mounted.has(host))throw new Error('Select already mounted');
  const scope=createCleanupScope();
  let options={...initial}, disposed=false, opening=false, lastOpen=false, query='', highlight=-1, scroll=0;
  let stopViewport:Cleanup|undefined, stopVisibility:Cleanup|undefined, observer:ResizeObserver|undefined;
  let resizeFrame:number|undefined;
  const metadata=new Map<SelectValue,NativeSelectOption>();
  const suppliedMetadata=new Map<SelectValue,NativeSelectOption>();
  const optionMetadata=(key:SelectValue)=>metadata.get(key)??suppliedMetadata.get(key);
  let cascade:NativeCascadeOption[]=[];
  let cascadeIndex=createCascadeIndex<NativeCascadeOption>([]);
  let rows:NativeSelectOption[]=[],groupedRows=false;
  let renderedWindow:{startIndex:number;endIndex:number;itemHeight:number;empty:boolean}|undefined;
  let measuredMinimum=0,measuredRow:HTMLElement|null=null,measuredLabel:HTMLElement|null=null;
  let typeahead='', typeaheadAt=0;
  let aligned:SelectPopupAlignment|undefined;
  const baseline=normalizeSelection(initial.modelValue);
  const messages=()=>({search:'Поиск…',back:'Назад',selectCurrent:'Выбрать',clear:'Очистить выбор',selectAll:'Выбрать все',deselectAll:'Снять выбор',loading:'Загрузка…',empty:'Нет вариантов',error:'Не удалось загрузить варианты.',retry:'Повторить загрузку',more:'Загрузить ещё',required:'Выберите значение.',...Object.fromEntries(Object.entries(options.labels??{}).filter(([,value])=>value!==undefined))}) as Required<NativeSelectLabels>;
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,cls='')=>{const node=doc.createElement(tag);node.className=cls;return node;};
  const root=el('div','palm-ui-selectbox'), label=el('label','palm-ui-selectbox-label');
  const trigger=el('button','palm-ui-selectbox-trigger'), valueText=el('span','palm-ui-selectbox-text'), chevron=el('span','chevron-icon');
  trigger.type='button';trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');
  const glyph=(name:Parameters<typeof selectGlyph>[1],size:number)=>selectGlyph(doc,name,size);
  chevron.append(glyph('chevron-down',18));chevron.setAttribute('aria-hidden','true');
  const prefix=el('span','palm-ui-selectbox-prefix');prefix.hidden=true;prefix.setAttribute('aria-hidden','true');
  trigger.append(prefix,valueText,chevron);
  const control=el('div','palm-ui-native-select-control'),clear=el('button','palm-ui-native-select-clear clear-btn');
  clear.type='button';clear.append(glyph('x',16));clear.hidden=true;control.append(trigger,clear);
  const panel=el('div','palm-ui-selectbox-dropdown'), searchBox=el('div','dropdown-search'), search=el('input','search-input');
  panel.setAttribute('popover','manual');panel.hidden=true;panel.style.cssText='margin:0;inset:auto;visibility:hidden';
  search.type='search';search.placeholder='Поиск…';search.setAttribute('aria-label','Поиск');search.setAttribute('role','combobox');
  search.setAttribute('aria-haspopup','listbox');
  const searchIcon=glyph('search',16);searchIcon.setAttribute('class','search-icon');searchBox.append(searchIcon,search);
  const back=el('button','cascade-back');back.type='button';back.textContent='Назад';back.hidden=true;
  const list=el('ul','dropdown-options');list.setAttribute('role','listbox');
  const status=el('div','dropdown-empty');status.setAttribute('role','status');
  const more=el('button','dropdown-action');more.type='button';more.hidden=true;
  const parentAction=el('button','cascade-select-current dropdown-action');parentAction.type='button';parentAction.hidden=true;
  const all=el('button','dropdown-action');all.type='button';all.hidden=true;
  panel.append(searchBox,back,parentAction,list,status,more,all);
  const native=el('select','palm-ui-sr-only');native.tabIndex=-1;native.setAttribute('aria-hidden','true');
  root.append(label,control,panel,native);
  let ownedNodes=new Map<string,HTMLElement>([['trigger',trigger],['list',list]]),ownedIds=new Map<string,string>();
  let optionNodes=new Map<number,HTMLElement>();
  let groupLabels=new Map<HTMLElement,HTMLElement>();
  function syncOwnedIds(next=ownedNodes){
    // Release old IDs before reuse so an owned node cannot mask a caller's ID.
    // The completed presentation content is already attached at this point.
    for(const node of ownedNodes.values())node.removeAttribute('id');
    const tree=host.isConnected?host.getRootNode() as Document|ShadowRoot:{
      getElementById(id:string){
        // Updates may run while the caller has temporarily detached the host.
        const local=host.getRootNode() as DocumentFragment|Element;
        if('getElementById' in local)return local.getElementById(id);
        return local.id===id?local:local.querySelector(`[id="${id}"]`);
      },
    },nextIds=new Map<string,string>();
    for(const [key,node] of next){
      let id=ownedIds.get(key);
      if(!id||tree.getElementById(id)){do{id='palm-ui-native-select-'+ ++sequence;}while(tree.getElementById(id));}
      node.id=id;nextIds.set(key,id);
    }
    ownedNodes=next;ownedIds=nextIds;
    label.htmlFor=trigger.id;
    for(const target of [trigger,search])target.setAttribute('aria-controls',list.id);
    for(const [group,heading] of groupLabels)group.setAttribute('aria-labelledby',heading.id);
  }
  const data=createSelectData<NativeSelectOption>(item=>item.value);
  const controller=createSelectController({
    multiple:initial.multiple,disabled:initial.disabled,toggleSelect:initial.toggleSelect??initial.variant!=='typeahead',nullable:initial.nullable,
    modelValue:initial.modelValue,onChange(value){options.onChange?.(value);root.dispatchEvent(new view!.Event('change',{bubbles:true}));},
  });
  let previousState=controller.getSnapshot();
  const selected=()=>controller.getSnapshot().selected;
  const model=():ModelValue=>options.multiple?[...selected()]:selected()[0]??null;
  const searching=()=>options.variant!=='typeahead'&&options.searchable!==false&&!options.cascadeOptions;
  // The null option is a presentation row, not a synthetic SelectValue.
  const hasEmptyRow=()=>options.nullable===true&&!options.multiple&&!options.cascadeOptions&&!query;
  const emptyLabel=()=>options.placeholder??'Выберите опцию';
  function indexMetadata(){
    cascadeIndex=createCascadeIndex(options.cascadeOptions??[]);
    // Seeds are a fallback for unloaded IDs, not an overwrite of records
    // already observed in a live source. Keep them available for later selection.
    suppliedMetadata.clear();
    for(const item of options.selectedOptions??[])suppliedMetadata.set(item.value,item);
    for(const item of options.options??[])metadata.set(item.value,item);
    for(const item of cascadeIndex.nodes())metadata.set(item.value,item);
  }
  function remember(items:readonly NativeSelectOption[]){
    const keep=new Set(selected());
    const current=new Set(items.map(item=>item.value));
    const seeds=new Set((options.options??[]).map(item=>item.value));
    for(const key of metadata.keys())if(!keep.has(key)&&!current.has(key)&&!seeds.has(key)&&!cascadeIndex.has(key))metadata.delete(key);
    for(const item of items)metadata.set(item.value,item);
  }
  function syncRows(){
    const previous=rows,previousScroll=list.scrollTop;
    const items=data.getSnapshot().items;
    remember(items);
    const local=options.cascadeOptions ? (cascade.at(-1)?.children??options.cascadeOptions) : items;
    const q=query.trim().toLocaleLowerCase();
    if(q&&!options.searchAsync&&options.search){
      const allowed=new Set(local),seen=new Set<SelectValue>();
      rows=[];
      for(const row of options.search(query,[...local])){
        if(!allowed.has(row)||seen.has(row.value))continue;
        seen.add(row.value);rows.push(row);
      }
    }else rows=[...local].filter(item=>!q||options.searchAsync||item.label.toLocaleLowerCase().includes(q));
    groupedRows=rows.some(row=>!!row.group);
    renderedWindow=undefined;
    const keepScroll=controller.getSnapshot().open&&previous.length>0&&previous.every((row,index)=>rows[index]&&sameSelectValue(row.value,rows[index]!.value));
    scroll=keepScroll?previousScroll:0;
    controller.setOptions(rows);
    highlight=controller.getSnapshot().highlightedIndex;
    if(disposed)return;
    render();
    if(keepScroll){
      list.scrollTop=previousScroll;scroll=list.scrollTop;
      renderRows(true);
    }else if(highlight>=0){
      setHighlight(highlight);
    }else list.scrollTop=0;
  }
  function load(){
    const searchLoader=options.searchAsync,searchText=query;
    const source=searchLoader&&(searchText!==''||!options.load)?(ctx?:SelectLoadContext)=>searchLoader(searchText,ctx):options.load;
    data.reset({active:controller.getSnapshot().open,items:source?[]:options.options??[],loader:options.cascadeOptions?undefined:source,delay:query?options.debounceMs??300:0});
  }
  function syncNative(){
    native.disabled=!!options.disabled;native.required=!!options.required;native.multiple=!!options.multiple;
    native.name=options.name??'';
    if(options.form===undefined)native.removeAttribute('form');else native.setAttribute('form',options.form);
    native.replaceChildren();
    if(!options.multiple&&!selected().length){const empty=el('option');empty.value='';empty.selected=true;native.append(empty);}
    for(const key of selected()){const option=el('option');option.value=String(key);option.textContent=optionMetadata(key)?.label??String(key);option.selected=true;native.append(option);}
    // No single-selection submission when empty, unless required validation needs its placeholder.
    if(!options.multiple&&!selected().length&&!options.required)native.name='';
    native.setCustomValidity(options.required&&!selected().length?messages().required!:'');
    trigger.setAttribute('aria-required',String(!!options.required));
    trigger.setAttribute('aria-invalid',String(!!options.error||!!options.required&&!selected().length));
  }
  function renderContent(target:HTMLElement,result:NativeSelectContent,fallback:string){
    if(typeof result==='string'){target.textContent=result;return;}
    if(result&&result.ownerDocument===doc&&!result.isConnected&&[1,3,11].includes(result.nodeType)){target.replaceChildren(result);return;}
    target.textContent=fallback;
  }
  const virtualItemHeight=()=>Math.max(measuredMinimum,Number.isFinite(options.itemHeight)&&options.itemHeight!>0?Math.max(32,options.itemHeight!):options.variant==='typeahead'?32:44);
  const virtualEnabled=()=>!!options.virtual&&rows.length>20&&!groupedRows;
  function observeVirtualRow(){
    if(!observer)return;
    const row=virtualEnabled()?list.querySelector<HTMLElement>('[data-index]'):null;
    if(row===measuredRow)return;
    if(measuredRow)observer.unobserve(measuredRow);
    if(measuredLabel)observer.unobserve(measuredLabel);
    measuredRow=row;measuredLabel=row?.querySelector<HTMLElement>('.option-label')??null;
    // The row's content box detects padding changes; its label detects
    // typography changes even when the fixed outer row height is unchanged.
    if(row)observer.observe(row);
    if(measuredLabel)observer.observe(measuredLabel);
  }
  function measureVirtualHeight(){
    const row=virtualEnabled()?list.querySelector<HTMLElement>('[data-index]'):null;
    if(!row){measuredMinimum=0;return;}
    const style=view!.getComputedStyle(row);
    const pixels=(value:string)=>Number.parseFloat(value)||0;
    const lineHeight=pixels(style.lineHeight)||pixels(style.fontSize)*1.5;
    const previous=renderedWindow?.itemHeight??virtualItemHeight();
    measuredMinimum=Math.ceil(lineHeight+pixels(style.paddingTop)+pixels(style.paddingBottom)+pixels(style.borderTopWidth)+pixels(style.borderBottomWidth));
    if(virtualItemHeight()!==previous)renderRows(true);
  }
  function renderRows(scrollOnly=false,highlightOnly=false){
    if(disposed||!controller.getSnapshot().open)return;
    const useVirtual=virtualEnabled();
    list.classList.toggle('is-virtual',useVirtual);
    if(!useVirtual)measuredMinimum=0;
    if(scrollOnly&&!useVirtual)return;
    const itemHeight=virtualItemHeight();
    const empty=hasEmptyRow(),emptyHeight=empty&&useVirtual?itemHeight:0;
    const paddingTop=useVirtual?(Number.parseFloat(view!.getComputedStyle(list).paddingTop)||0):0;
    // Preserve the logical scroll anchor before replacing a changed grid,
    // whether its height came from a configuration update or measurement.
    let anchorTop:number|undefined;
    if(useVirtual&&renderedWindow&&renderedWindow.empty===empty&&renderedWindow.itemHeight!==itemHeight){
      const top=list.scrollTop,offset=top-paddingTop;
      anchorTop=offset>0?paddingTop+offset/renderedWindow.itemHeight*itemHeight:top;
      scroll=anchorTop;
    }
    const window=useVirtual?virtualWindow(rows.length,itemHeight,list.clientHeight||260,Math.max(0,scroll-paddingTop-emptyHeight)):{startIndex:0,endIndex:rows.length,offsetY:0,totalHeight:0};
    if(scrollOnly&&renderedWindow&&renderedWindow.startIndex===window.startIndex&&renderedWindow.endIndex===window.endIndex&&renderedWindow.itemHeight===itemHeight&&renderedWindow.empty===empty)return;
    renderedWindow=useVirtual?{startIndex:window.startIndex,endIndex:window.endIndex,itemHeight,empty}:undefined;
    const state=data.getSnapshot(), values=new Set(selected());
    if(!scrollOnly&&!highlightOnly){
      list.setAttribute('aria-multiselectable',String(!!options.multiple));
      list.setAttribute('aria-busy',String(state.isLoading||state.isLoadingMore));
    }
    const fragment=doc.createDocumentFragment();
    const nextOwned=new Map<string,HTMLElement>([['trigger',trigger],['list',list]]),nextOptions=new Map<number,HTMLElement>(),nextGroups=new Map<HTMLElement,HTMLElement>();
    const spacer=(height:number)=>{const node=el('li');node.setAttribute('role','presentation');node.setAttribute('aria-hidden','true');node.style.height=height+'px';return node;};
    if(empty){
      const node=el('li','palm-ui-selectbox-option'),isSelected=values.size===0;
      nextOwned.set('empty',node);nextOptions.set(-1,node);node.dataset.index='-1';node.dataset.emptyOption='';
      node.setAttribute('role','option');node.setAttribute('aria-label',emptyLabel());
      node.setAttribute('aria-selected',String(isSelected));
      node.setAttribute('aria-posinset','1');node.setAttribute('aria-setsize',String(rows.length+1));
      node.classList.toggle('is-selected',isSelected);node.classList.toggle('is-highlighted',highlight===-1);
      if(useVirtual){node.style.height=itemHeight+'px';node.style.minHeight='0';}
      const title=el('span','option-label');title.textContent=emptyLabel();node.append(title);
      if(isSelected){const icon=el('span','option-check');icon.append(glyph('check',options.variant==='typeahead'?16:18));icon.setAttribute('aria-hidden','true');node.append(icon);}
      fragment.append(node);
    }
    if(useVirtual)fragment.append(spacer(window.offsetY));
    let group:string|undefined, container:ParentNode=fragment;
    const occurrences=new Map<string,number>();
    for(let i=window.startIndex;i<window.endIndex;i++){
      const item=rows[i]!;
      const valueKey=selectValueKey(item.value),occurrence=occurrences.get(valueKey)??0,rowKey=valueKey+':'+occurrence;
      occurrences.set(valueKey,occurrence+1);
      if(item.group!==group){
        group=item.group;
        if(group){const section=el('li','palm-ui-selectbox-option-section');section.setAttribute('role','presentation');
          const heading=el('div','palm-ui-selectbox-group-label');heading.textContent=group;nextOwned.set('group:'+rowKey,heading);
          const members=el('ul','palm-ui-selectbox-option-group');members.setAttribute('role','group');nextGroups.set(members,heading);
          section.append(heading,members);fragment.append(section);container=members;
        }else container=fragment;
      }
      const node=el('li','palm-ui-selectbox-option');nextOwned.set('option:'+rowKey,node);nextOptions.set(i,node);node.dataset.index=String(i);node.setAttribute('role','option');
      node.setAttribute('aria-label',item.label);node.setAttribute('aria-selected',String(values.has(item.value)));node.setAttribute('aria-disabled',String(!!item.disabled));
      node.setAttribute('aria-posinset',String(i+1+(empty?1:0)));node.setAttribute('aria-setsize',String(rows.length+(empty?1:0)));
      node.classList.toggle('is-selected',values.has(item.value));node.classList.toggle('is-disabled',!!item.disabled);node.classList.toggle('is-highlighted',i===highlight);
      if(useVirtual){node.style.height=itemHeight+'px';node.style.minHeight='0';}
      const title=el('span','option-label');renderContent(title,options.renderOption?.(item,{document:doc,index:i,selected:values.has(item.value),highlighted:i===highlight}),item.label);node.append(title);
      if((item as NativeCascadeOption).children?.length){const icon=el('span');icon.append(glyph('chevron-right',16));icon.setAttribute('aria-hidden','true');node.append(icon);}
      else if(values.has(item.value)){const icon=el('span','option-check');icon.append(glyph('check',options.variant==='typeahead'?16:18));icon.setAttribute('aria-hidden','true');node.append(icon);}
      container.append(node);
    }
    if(useVirtual)fragment.append(spacer((rows.length-window.endIndex)*itemHeight));
    list.replaceChildren(fragment);
    optionNodes=nextOptions;groupLabels=nextGroups;syncOwnedIds(nextOwned);
    if(anchorTop!==undefined){list.scrollTop=anchorTop;scroll=list.scrollTop;}
    observeVirtualRow();
    const active=optionNodes.get(highlight)?.id;
    for(const target of [trigger,search]){if(active&&controller.getSnapshot().open)target.setAttribute('aria-activedescendant',active);else target.removeAttribute('aria-activedescendant');}
    if(scrollOnly||highlightOnly)return;
    const labels=messages();
    status.textContent=state.error?labels.error!:state.isLoading||state.isLoadingMore?labels.loading!:rows.length?'':labels.empty!;
    status.hidden=!status.textContent;
    more.hidden=!state.error&&!state.hasMore;more.textContent=state.error?labels.retry!:labels.more!;more.disabled=state.isLoading||state.isLoadingMore;
    back.hidden=!cascade.length;back.textContent=labels.back!;
    const parent=cascade.at(-1);parentAction.hidden=!options.selectAnyLevel||!parent||!!parent.disabled;parentAction.textContent=labels.selectCurrent!;
    const enabled=rows.filter(row=>!row.disabled);
    all.hidden=!options.multiple||!options.showSelectAll||!enabled.length||!!options.cascadeOptions;
    all.textContent=enabled.length&&enabled.every(row=>values.has(row.value))?labels.deselectAll!:labels.selectAll!;
  }
  function render(){
    if(disposed)return;
    const open=controller.getSnapshot().open;
    root.dataset.variant=options.variant??'default';
    const typeaheadMode=options.variant==='typeahead';
    trigger.classList.toggle('palm-ui-selectbox-hitbox',typeaheadMode);
    trigger.classList.toggle('palm-ui-typeahead-select-trigger',typeaheadMode);
    panel.classList.toggle('palm-ui-typeahead-select-content',typeaheadMode);
    list.classList.toggle('palm-ui-typeahead-select-viewport',typeaheadMode);
    const arrow=chevron.firstElementChild;
    if(arrow){arrow.setAttribute('width',typeaheadMode?'16':'18');arrow.setAttribute('height',typeaheadMode?'16':'18');}
    valueText.classList.toggle('palm-ui-selectbox-typeahead-value',typeaheadMode);
    chevron.classList.toggle('palm-ui-selectbox-typeahead-chevron',typeaheadMode);
    root.classList.toggle('is-open',open);root.classList.toggle('is-disabled',!!options.disabled);root.classList.toggle('is-error',!!options.error);
    for(const size of ['sm','md','lg']){root.classList.toggle('palm-ui-selectbox--'+size,options.size===size);root.classList.toggle('palm-ui-field-size--'+size,options.size===size);}
    for(const appearance of ['subtle','filled','transparent','transparent-strong','borderless','borderless-raised'])root.classList.toggle('palm-ui-field-appearance--'+appearance,(options.appearance??'filled')===appearance);
    clear.hidden=!options.clearable||options.nullable===false||!selected().length||!!options.disabled;
    clear.setAttribute('aria-label',messages().clear!);
    control.classList.toggle('has-clear',!clear.hidden);
    search.placeholder=messages().search!;search.setAttribute('aria-label',messages().search!.replace(/[.…]+$/,''));
    trigger.disabled=!!options.disabled;
    label.textContent=options.label??'';label.hidden=!options.label;
    trigger.setAttribute('aria-label',options.label||options.placeholder||'Выберите опцию');
    trigger.setAttribute('aria-expanded',String(open));search.setAttribute('aria-expanded',String(open));
    searchBox.hidden=!searching();
    const labels=selected().map(key=>cascadeIndex.has(key)?cascadeIndex.getPath(key)!.map(item=>item.label).join(' → '):optionMetadata(key)?.label??String(key));
    const fallback=labels.length?labels.join(', '):options.placeholder??'Выберите опцию';
    const chosen=selected().map(key=>optionMetadata(key)??{value:key,label:String(key)});
    const renderContext={document:doc,values:selected()};
    renderContent(prefix,typeaheadMode?undefined:options.renderPrefix?.(chosen,renderContext),'');
    prefix.hidden=!prefix.childNodes.length;
    renderContent(valueText,chosen.length?options.renderSelection?.(chosen,renderContext):undefined,fallback);
    valueText.classList.toggle('is-placeholder',!labels.length);
    syncNative();
    if(open)renderRows();else syncOwnedIds();
  }
  function position(){
    if(!controller.getSnapshot().open||disposed)return;
    const rect=trigger.getBoundingClientRect(),v=viewportBounds(view!);
    if(!trigger.isConnected||rect.bottom<=v.top||rect.top>=v.top+v.height||rect.right<=v.left||rect.left>=v.left+v.width){close(false);return;}
    measureVirtualHeight();
    const alignSelected=options.variant==='typeahead'&&options.alignItemWithTrigger!==false&&!options.cascadeOptions;
    let selectedMetrics:{contentCenter:number;contentHeight:number}|undefined;
    if(alignSelected&&!aligned){
      const selectedRow=list.querySelector<HTMLElement>('[role="option"][aria-selected="true"]');
      if(selectedRow){
        const row=selectedRow.getBoundingClientRect(),menu=panel.getBoundingClientRect();
        selectedMetrics={contentCenter:row.top-menu.top+list.scrollTop+row.height/2,contentHeight:panel.offsetHeight-list.clientHeight+list.scrollHeight};
      }
    }
    const geometry=selectPopupGeometry({anchor:rect,viewport:v,popupWidth:panel.getBoundingClientRect().width,popupHeight:alignSelected&&aligned?panel.offsetHeight-list.clientHeight+list.scrollHeight:panel.offsetHeight,fitContent:options.variant==='typeahead',alignSelected,selected:selectedMetrics,previousAlignment:aligned});
    // Keep the opening alignment intent when temporary viewport constraints change.
    aligned=alignSelected?(aligned??geometry.alignment):undefined;
    panel.style.width=geometry.width+'px';panel.style.maxHeight=geometry.maxHeight+'px';
    panel.style.left=geometry.left+'px';panel.style.top=geometry.top+'px';panel.style.transform=geometry.transform??'';
    panel.dataset.placement=geometry.placement;panel.style.visibility='visible';
    if(geometry.scrollTop!==undefined)list.scrollTop=geometry.scrollTop;
    if(virtualEnabled()){scroll=list.scrollTop;renderRows(true);}
  }
  function scheduleObservedPosition(){
    if(resizeFrame!==undefined||disposed||!controller.getSnapshot().open)return;
    // Replacing observed rows during delivery can leave notifications pending.
    // Apply that layout work in the next rendering frame instead.
    resizeFrame=view!.requestAnimationFrame(()=>{resizeFrame=undefined;position();});
  }
  function releasePosition(){
    if(resizeFrame!==undefined){view!.cancelAnimationFrame(resizeFrame);resizeFrame=undefined;}
    aligned=undefined;stopViewport?.();stopVisibility?.();observer?.disconnect();stopViewport=stopVisibility=undefined;observer=undefined;measuredRow=measuredLabel=null;
  }
  function showPanel(){
    panel.hidden=false;panel.style.visibility='hidden';
    // Measure the intrinsic popup width anew on each opening, not the prior anchor's width.
    panel.style.width='';panel.style.maxHeight='';
    if(virtualEnabled()){
      // Bound layout before revealing a distant selected option. Otherwise
      // clientHeight includes the full virtual spacer during startup.
      const typeaheadMode=options.variant==='typeahead';
      const geometry=selectPopupGeometry({anchor:trigger.getBoundingClientRect(),viewport:viewportBounds(view!),popupWidth:0,popupHeight:0,fitContent:typeaheadMode,alignSelected:typeaheadMode&&options.alignItemWithTrigger!==false&&!options.cascadeOptions});
      panel.style.maxHeight=geometry.maxHeight+'px';
    }
    if(typeof panel.showPopover==='function'&&!panel.matches(':popover-open'))panel.showPopover();
    stopViewport=listenToViewport(view!,position,event=>{if(!event.composedPath().includes(panel))position();},position,[trigger]);
    stopVisibility=observeAnchorVisibility(trigger,()=>close(false));
    if(view!.ResizeObserver){observer=new view!.ResizeObserver(scheduleObservedPosition);observer.observe(trigger);observer.observe(panel);observer.observe(list);observeVirtualRow();}
    measureVirtualHeight();
    if(options.variant==='typeahead'&&options.alignItemWithTrigger!==false&&virtualEnabled()){
      const selectedIndex=rows.findIndex(row=>selected().includes(row.value));
      if(selectedIndex>=0){
        const itemHeight=virtualItemHeight();
        scroll=(selectedIndex+(hasEmptyRow()?1:0))*itemHeight;renderRows();list.scrollTop=scroll;scroll=list.scrollTop;
      }
    }
    position();
  }
  function hidePanel(){
    releasePosition();
    if(typeof panel.hidePopover==='function'&&panel.matches(':popover-open'))panel.hidePopover();
    panel.hidden=true;panel.style.visibility='hidden';
    // A closed popup has no active descendant. Release the rendered rows
    // (including consumer-rendered images) instead of retaining hidden DOM.
    for(const target of [trigger,search])target.removeAttribute('aria-activedescendant');
    list.replaceChildren();optionNodes.clear();groupLabels.clear();
    ownedNodes=new Map<string,HTMLElement>([['trigger',trigger],['list',list]]);
    for(const key of ownedIds.keys())if(key!=='trigger'&&key!=='list')ownedIds.delete(key);
    renderedWindow=undefined;measuredMinimum=0;scroll=0;list.scrollTop=0;
  }
  function close(restore=true,previous=activeElementInTree(root)){
    if(!controller.getSnapshot().open)return;
    controller.close();
    if(restore&&!disposed&&!controller.getSnapshot().open&&canRestoreFocus(root,previous??undefined))trigger.focus({preventScroll:true});
  }
  function show(){
    if(disposed||options.disabled||controller.getSnapshot().open)return;
    const previous=activeElementInTree(root);
    controller.show();
    if(!disposed&&controller.getSnapshot().open&&searching()&&canRestoreFocus(root,previous??undefined))search.focus();
  }
  function choose(index:number){
    const previous=activeElementInTree(root);
    if(index===-1&&hasEmptyRow()&&!options.disabled){
      controller.clear();close(true,previous);return;
    }
    const row=rows[index];if(!row||row.disabled||options.disabled)return;
    if(options.cascadeOptions&&(row as NativeCascadeOption).children?.length){
      cascade.push(row as NativeCascadeOption);controller.setHighlightedIndex(-1);syncRows();return;
    }
    const key=row.value;
    controller.select(key);
    if(!disposed&&!controller.getSnapshot().open&&canRestoreFocus(root,previous??undefined))trigger.focus({preventScroll:true});
  }
  function setHighlight(index:number){controller.setHighlightedIndex(index);}
  function revealHighlight(){
    if(disposed||!controller.getSnapshot().open)return;
    const index=highlight;
    if(index>=0){
      const itemHeight=virtualItemHeight();
      if(virtualEnabled()){
        const top=(index+(hasEmptyRow()?1:0))*itemHeight;
        const style=view!.getComputedStyle(list);
        const padding=(Number.parseFloat(style.paddingTop)||0)+(Number.parseFloat(style.paddingBottom)||0);
        const containerHeight=Math.max(0,list.clientHeight-padding);
        if(top<list.scrollTop)list.scrollTop=top;else if(top+itemHeight>list.scrollTop+containerHeight)list.scrollTop=Math.max(0,top+itemHeight-containerHeight);
        scroll=list.scrollTop;
      }
      renderRows(false,true);
      const node=optionNodes.get(index);
      if(node&&list.contains(node)){const box=node.getBoundingClientRect(),bounds=list.getBoundingClientRect();if(box.top<bounds.top)list.scrollTop-=bounds.top-box.top;else if(box.bottom>bounds.bottom)list.scrollTop+=box.bottom-bounds.bottom;}
    }else{
      if(hasEmptyRow()){list.scrollTop=0;scroll=0;}
      renderRows(false,true);
    }
  }
  function key(event:KeyboardEvent){
    if(event.defaultPrevented||event.isComposing||event.keyCode===229||event.altKey||event.ctrlKey||event.metaKey)return;
    const open=controller.getSnapshot().open;
    if(!open){if(event.target===trigger&&['ArrowDown','ArrowUp','Enter',' '].includes(event.key)){event.preventDefault();show();if(event.key.startsWith('Arrow'))setHighlight(findNextEnabledIndex(rows,-1,event.key==='ArrowDown'?1:-1));}return;}
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key==='Tab')return;
    // Footer and cascade actions retain their native button activation.
    if(event.target!==trigger&&event.target!==search)return;
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();const direction=event.key==='ArrowDown'?1:-1;const first=findNextEnabledIndex(rows,-1,1);setHighlight(direction===-1&&hasEmptyRow()&&highlight===first?-1:findNextEnabledIndex(rows,highlight,direction));return;}
    if((event.key==='Home'||event.key==='End')&&event.target!==search){event.preventDefault();setHighlight(event.key==='Home'&&hasEmptyRow()?-1:findNextEnabledIndex(rows,event.key==='Home'?-1:rows.length,event.key==='Home'?1:-1));return;}
    if(event.key==='Enter'||event.key===' '&&event.target!==search){event.preventDefault();choose(highlight);return;}
    if(event.key==='ArrowLeft'&&cascade.length&&event.target!==search){event.preventDefault();cascade.pop();controller.setHighlightedIndex(-1);syncRows();return;}
    if(event.key==='ArrowRight'&&options.cascadeOptions&&event.target!==search){const item=rows[highlight] as NativeCascadeOption|undefined;if(item?.children?.length){event.preventDefault();choose(highlight);}return;}
    if(!searching()&&event.key.length===1){const now=Date.now();typeahead=now-typeaheadAt>700?event.key:typeahead+event.key;typeaheadAt=now;
      const match=rows.findIndex(row=>!row.disabled&&row.label.toLocaleLowerCase().startsWith(typeahead.toLocaleLowerCase()));if(match>=0){event.preventDefault();setHighlight(match);}}
  }
  function stateChanged(){
    const snapshot=controller.getSnapshot(),open=snapshot.open,previous=previousState;
    previousState=snapshot;
    highlight=snapshot.highlightedIndex;
    // Highlight-only changes do not replace the native form control or
    // recompute the full-list footer. Reveal before rendering the new window.
    if(open&&lastOpen&&!opening&&previous.open&&previous.options===snapshot.options&&previous.selected===snapshot.selected&&previous.query===snapshot.query){
      revealHighlight();return;
    }
    if(open!==lastOpen){
      lastOpen=open;
      if(open){
        opening=true;query='';search.value='';cascade=[];typeahead='';load();render();if(controller.getSnapshot().open)showPanel();opening=false;
      }else{hidePanel();query='';cascade=[];load();}
    }
    render();
  }
  function dataChanged(){if(disposed)return;const next=data.getSnapshot().items;if(next!==lastItems){lastItems=next;syncRows();}else render();if(!opening&&controller.getSnapshot().open)position();}
  let lastItems=data.getSnapshot().items;
  function on<K extends keyof HTMLElementEventMap>(target:HTMLElement,type:K,handler:(event:HTMLElementEventMap[K])=>void){
    target.addEventListener(type,handler);scope.add(()=>target.removeEventListener(type,handler));
  }
  try{
    mounted.add(host);scope.add(()=>mounted.delete(host));
    host.append(root);scope.add(()=>root.remove());scope.add(releasePosition);
    scope.add(controller.destroy);scope.add(data.destroy);
    scope.add(controller.subscribe(stateChanged));scope.add(data.subscribe(dataChanged));
    on(trigger,'click',event=>{if(!event.defaultPrevented)controller.getSnapshot().open?close():show();});
    on(clear,'click',event=>{if(event.defaultPrevented||clear.hidden||trigger.disabled)return;const previous=activeElementInTree(root);controller.clear();if(!disposed&&canRestoreFocus(root,previous??undefined))trigger.focus({preventScroll:true});});
    on(all,'click',()=>{const previous=activeElementInTree(root);controller.selectAll();if(!disposed&&canRestoreFocus(root,previous??undefined)){if(searching())search.focus();else trigger.focus();}});
    on(parentAction,'click',()=>{const parent=cascade.at(-1);if(!parent||parent.disabled||!options.selectAnyLevel)return;const previous=activeElementInTree(root);controller.setOptions([parent]);controller.select(parent.value);if(disposed)return;if(!controller.getSnapshot().open){if(canRestoreFocus(root,previous??undefined))trigger.focus({preventScroll:true});}else syncRows();});
    on(root,'keydown',key);
    on(search,'input',()=>{query=search.value;scroll=0;list.scrollTop=0;controller.search(query);load();});
    on(list,'pointerdown',event=>event.preventDefault());
    on(list,'click',event=>{const target=event.target;if(target instanceof view!.Element){const row=target.closest<HTMLElement>('[data-index]');if(row&&list.contains(row))choose(Number(row.dataset.index));}});
    on(list,'scroll',()=>{scroll=list.scrollTop;if(options.virtual)renderRows(true);});
    on(back,'click',()=>{cascade.pop();controller.setHighlightedIndex(-1);syncRows();});
    on(more,'click',()=>{void(data.getSnapshot().error?data.retry():data.loadMore());});
    on(native,'invalid',event=>{event.preventDefault();trigger.focus();});
    scope.add(listenOutsideInteraction([root],()=>close(false)));
    scope.add(listenFormReset(native,{capture(){
      const ticket=selectRevision(controller);
      return ()=>{
        if(disposed)return;
        if(ticket!==selectRevision(controller)){render();return;}
        close(false);
        if(disposed)return;
        // A close observer may have synchronously selected another value.
        if(ticket!==selectRevision(controller)){render();return;}
        controller.setValue(options.multiple?[...baseline]:baseline[0]??null);
        render();
        if(!disposed)options.onChange?.(model());
      };
    }}));
    indexMetadata();load();render();
  }catch(error){disposed=true;try{hidePanel();}finally{scope.dispose();}throw error;}
  return {
    controller,setValue(value){if(!disposed)controller.setValue(value);},focus(){if(!disposed)trigger.focus();},show,close:()=>close(),
    update(next){
      if(disposed)return;
      const previous=options;
      options={...options,...next};
      const reload=['options','selectedOptions','load','searchAsync','cascadeOptions','debounceMs'].some(key=>!Object.is(previous[key as keyof NativeSelectOptions],options[key as keyof NativeSelectOptions]));
      if(reload)indexMetadata();
      if(previous.variant!==options.variant||previous.multiple!==options.multiple)close(false);
      controller.configure({multiple:options.multiple,disabled:options.disabled,toggleSelect:options.toggleSelect??options.variant!=='typeahead',nullable:options.nullable,onChange(value){options.onChange?.(value);root.dispatchEvent(new view!.Event('change',{bubbles:true}));}});
      // Resolve the effective height before model/data publications can render.
      // This avoids rebasing the anchor through an intermediate, rounded grid.
      if(controller.getSnapshot().open)measureVirtualHeight();
      if(Object.hasOwn(next,'modelValue'))controller.setValue(next.modelValue??null);
      if(reload){aligned=undefined;cascade=[];load();}
      else if(previous.search!==options.search)syncRows();
      if(previous.alignItemWithTrigger!==options.alignItemWithTrigger)aligned=undefined;
      render();if(controller.getSnapshot().open)position();
    },
    destroy(){if(disposed)return;disposed=true;try{hidePanel();}finally{scope.dispose();}},
  };
}
