import { selectGlyph } from './glyphs.js';
import { mountSelect, type NativeSelectBinding, type NativeSelectOption, type NativeSelectOptions } from './dom.js';
import { countrySearchKeywords, searchCountryOptions, type CountrySearchRecord } from './location-search.js';
import { availableTimeZones, canonicalTimeZone, timeZoneEntry, timeZoneEntries, timeZoneRow, timeZoneFilter, timeZoneGroups, type TimeZoneRow, type TimeZoneEntry, type TimeZoneGroupBy } from './time-zones.js';

type Common = Pick<NativeSelectOptions, 'label' | 'placeholder' | 'name' | 'form' | 'required' | 'disabled' | 'error' | 'clearable' | 'size' | 'appearance'>;
export interface LocationSelectBinding {
  readonly controller: NativeSelectBinding['controller'];
  setValue(value: string | null): void;
  focus(): void;
  show(): void;
  close(): void;
  destroy(): void;
}
export interface CountryRecord {
  readonly code: string;
  readonly name: string;
  readonly callingCode: string;
}
export type NativeCountrySelectPrefix = 'flag' | 'icon' | 'code' | 'calling-code' | 'none';
export interface NativeCountrySelectOptions extends Common {
  /** Supply country metadata; the Select package does not depend on a telephone metadata library. */
  countries: readonly CountryRecord[];
  /** Metadata for an initial selection outside the selectable list. */
  selectedCountry?: CountryRecord | undefined;
  modelValue?: string | null | undefined;
  locale?: string | undefined;
  prefix?: NativeCountrySelectPrefix | undefined;
  showFlag?: boolean | undefined;
  showCountryCode?: boolean | undefined;
  showCallingCode?: boolean | undefined;
  /** Return fresh detached noninteractive flag content from the given document. */
  renderFlag?: ((code: string, document: Document) => Node | string | undefined) | undefined;
  onChange?: ((value: string | null) => void) | undefined;
}
export type NativeTimeZoneSelectPrefix = 'icon' | 'offset' | 'none';
export interface NativeTimeZoneSelectOptions extends Common {
  modelValue?: string | null | undefined;
  locale?: string | undefined;
  searchable?: boolean | undefined;
  timeZones?: readonly string[] | undefined;
  suggestedZones?: readonly string[] | undefined;
  prefix?: NativeTimeZoneSelectPrefix | undefined;
  groupBy?: TimeZoneGroupBy | undefined;
  showOffset?: boolean | undefined;
  showTime?: boolean | undefined;
  detect?: boolean | undefined;
  date?: Date | undefined;
  onChange?: ((value: string | null) => void) | undefined;
}
type CountryRow = NativeSelectOption & CountryRecord & CountrySearchRecord & { readonly value:string };
type ZoneRow = NativeSelectOption & TimeZoneRow;
const russian = (locale: string) => locale.split('-')[0]?.toLowerCase() === 'ru';
function element(doc: Document, tag: string, className = '', text?: string) {
  const node = doc.createElement(tag); node.className = className; if (text !== undefined) node.textContent = text; return node;
}
const rowClass = 'palm-ui-location-select__row';
const nameClass = 'palm-ui-location-select__name';
const metaClass = 'palm-ui-location-select__meta';
const detailsClass = 'palm-ui-location-select__details';
function icon(doc: Document, kind: 'flag' | 'zone' | 'current') {
  return selectGlyph(doc,kind==='zone'?'timezone':kind==='current'?'current-location':'flag',18);
}
function countryFlag(doc: Document, code: string, render?: NativeCountrySelectOptions['renderFlag']) {
  const frame = element(doc,'span','palm-ui-location-select__flag palm-ui-location-select__flag--native');
  frame.setAttribute('aria-hidden','true');
  const content = render?.(code,doc);
  if (typeof content === 'string') frame.textContent=content;
  else if (content && !content.isConnected && content.ownerDocument===doc && [1,3,11].includes(content.nodeType)) {
    // An image already has intrinsic geometry and object-fit. Do not clip it
    // twice inside a second rounded frame.
    if(content.nodeType===1&&(content as Element).namespaceURI==='http://www.w3.org/1999/xhtml'&&(content as Element).localName==='img'){
      const image=content as HTMLImageElement;
      image.classList.add('palm-ui-location-select__flag');
      image.alt='';image.setAttribute('aria-hidden','true');
      return image;
    }
    frame.append(content);
  }
  else if (/^[A-Z]{2}$/.test(code)) frame.textContent=String.fromCodePoint(...[...code].map(char=>char.charCodeAt(0)+127397));
  return frame;
}
function common(options: Common): Common {
  return {label:options.label,placeholder:options.placeholder,name:options.name,form:options.form,required:options.required,disabled:options.disabled,error:options.error,clearable:options.clearable??true,size:options.size,appearance:options.appearance};
}
function countryRow(record: CountryRecord, showCode: boolean, showCallingCode: boolean): CountryRow {
  return Object.freeze({...record,value:record.code,label:[record.name,showCode?record.code:'',showCallingCode?record.callingCode:''].filter(Boolean).join(', '),keywords:countrySearchKeywords(record.name,record.code)});
}
export function mountCountrySelect(host: HTMLElement, options: NativeCountrySelectOptions): LocationSelectBinding {
  const locale=options.locale??'ru', flag=options.showFlag??true, code=options.showCountryCode??true, calling=options.showCallingCode??true;
  const prefix=options.prefix??(flag?'flag':'none'), ru=russian(locale);
  const rows:CountryRow[]=[], metadata=new Map<string,CountryRow>();
  const toRow=(record:CountryRecord)=>countryRow(record,code||prefix==='code',calling||prefix==='calling-code');
  for(const record of options.countries){
    if(metadata.has(record.code))continue;
    const row=toRow(record);metadata.set(row.code,row);rows.push(row);
  }
  if(options.selectedCountry&&!metadata.has(options.selectedCountry.code))metadata.set(options.selectedCountry.code,toRow(options.selectedCountry));
  const render=(raw:CountryRow,doc:Document,selection:boolean)=>{
    const row=element(doc,'span',rowClass);
    const addMeta=(text:string,cls='')=>row.append(element(doc,'bdi',metaClass+(cls?' '+cls:''),text));
    if(!selection&&flag)row.append(countryFlag(doc,raw.code,options.renderFlag));
    const name=element(doc,'span',nameClass,raw.name);name.title=raw.name;row.append(name);
    if(code&&(!selection||prefix!=='code'))addMeta(raw.code,selection?'':'palm-ui-location-select__iso-code');
    if(calling&&(!selection||prefix!=='calling-code'))addMeta(raw.callingCode,selection?'':'palm-ui-location-select__calling-code');
    return row;
  };
  const binding=mountSelect(host,{
    ...common(options),placeholder:options.placeholder||(ru?'Выберите страну':'Select country'),
    labels:ru?{search:'Найти страну',clear:'Очистить страну',empty:'Страны не найдены',required:'Выберите страну'}:{search:'Search countries',clear:'Clear country',empty:'No countries found',required:'Select a country'},
    modelValue:options.modelValue,options:rows,selectedOptions:[...metadata.values()],virtual:true,toggleSelect:false,
    search:(query,items)=>searchCountryOptions(query,items,item=>item as CountryRow),
    renderOption:(option,{document})=>render(option as CountryRow,document,false),
    prefixAriaHidden:prefix!=='code'&&prefix!=='calling-code',
    renderPrefix:(selected,{document})=>{
      if(prefix==='none')return;
      const raw=metadata.get(String(selected[0]?.value??''));
      if(raw){
        if(prefix==='flag')return countryFlag(document,raw.code,options.renderFlag);
        if(prefix==='code')return element(document,'bdi',metaClass,raw.code);
        if(prefix==='calling-code')return element(document,'bdi',metaClass,raw.callingCode);
      }
      return icon(document,'flag');
    },
    renderSelection:(selected,{document})=>{
      const raw=metadata.get(String(selected[0]?.value??''));return raw?render(raw,document,true):undefined;
    },
    onChange:value=>options.onChange?.(typeof value==='string'?value:null),
  });
  return {controller:binding.controller,setValue:value=>binding.setValue(value),focus:binding.focus,show:binding.show,close:binding.close,destroy:binding.destroy};
}

export function mountTimeZoneSelect(host: HTMLElement, options: NativeTimeZoneSelectOptions = {}): LocationSelectBinding {
  const locale=options.locale??'ru',ru=russian(locale),prefix=options.prefix??'icon',groupBy=options.groupBy??'region';
  const showOffset=options.showOffset??true,showTime=options.showTime??false,detect=options.detect??true;
  const fixed=options.date?.getTime(), stamp=()=>fixed!==undefined&&Number.isFinite(fixed)?fixed:Date.now();
  const ids=options.timeZones===undefined?undefined:[...options.timeZones];
  const suggested=new Set((options.suggestedZones??[]).map(canonicalTimeZone).filter((value):value is string=>value!==undefined));
  const labels=ru?{search:'Найти часовой пояс',clear:'Очистить часовой пояс',empty:'Часовые пояса не найдены',required:'Выберите часовой пояс',placeholder:'Выберите часовой пояс',device:'Мой часовой пояс',local:'На этом устройстве',suggested:'Рекомендуемые'}:{search:'Search time zones',clear:'Clear time zone',empty:'No time zones found',required:'Select a time zone',placeholder:'Select time zone',device:'My time zone',local:'On this device',suggested:'Suggested'};
  let selected=options.modelValue??null,entries:TimeZoneEntry[]|undefined,disposed=false,wasOpen=false;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const currentEntry=()=>selected?timeZoneEntry(selected,locale,showTime):undefined;
  const initial=currentEntry();
  const render=(raw:TimeZoneRow,doc:Document,selection:boolean)=>{
    const row=element(doc,'span',rowClass+(selection?'':' palm-ui-location-select__zone'));
    if(selection){
      const name=element(doc,'span',nameClass,raw.city);name.title=raw.city;row.append(name);
      if(showOffset&&prefix!=='offset')row.append(element(doc,'bdi',metaClass,raw.offset));
    }else{
      if(raw.local)row.append(icon(doc,'current'));
      const details=element(doc,'span',detailsClass);
      details.append(element(doc,'span',nameClass,raw.local?labels.device:raw.city),element(doc,'bdi',nameClass+' '+metaClass,raw.local?raw.city:raw.zone));
      row.append(details);
      if(showOffset||raw.time){const end=element(doc,'span',detailsClass+' '+detailsClass+'--end');if(showOffset)end.append(element(doc,'bdi',metaClass,raw.offset));if(raw.time)end.append(element(doc,'bdi',metaClass,raw.time));row.append(end);}
    }
    return row;
  };
  const binding=mountSelect(host,{
    ...common(options),placeholder:options.placeholder||labels.placeholder,labels,
    modelValue:selected,options:[],selectedOptions:initial?[timeZoneRow(initial,stamp(),showOffset||prefix==='offset')]:[],
    searchable:options.searchable??true,toggleSelect:false,virtual:groupBy==='none'&&!showTime,itemHeight:56,
    search:(query,rows)=>{const matches=timeZoneFilter(query);return rows.filter(row=>matches(row as ZoneRow));},
    renderOption:(option,{document})=>render(option as ZoneRow,document,false),
    prefixAriaHidden:prefix!=='offset',
    renderPrefix:(selected,{document})=>{
      if(prefix==='none')return;
      const row=selected[0];
      if(prefix==='offset'&&row&&'offset' in row&&typeof row.offset==='string')return element(document,'bdi',metaClass,row.offset);
      return icon(document,'zone');
    },
    renderSelection:(rows,{document})=>{
      const row=rows[0];return row&&'city' in row?render(row as ZoneRow,document,true):undefined;
    },
    onChange:value=>{selected=typeof value==='string'?value:null;options.onChange?.(selected);},
  });
  function refresh(){
    if(disposed)return;
    const date=stamp(),entry=currentEntry();
    const selectedRows=entry?[timeZoneRow(entry,date,showOffset||prefix==='offset')]:[];
    const rows:ZoneRow[]=[];
    if(entries){
      const local=detect?canonicalTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone):undefined;
      const recommended:TimeZoneRow[]=[],remaining:TimeZoneRow[]=[];
      for(const item of entries){
        const row=timeZoneRow(entry?.canonical===item.canonical?entry:item,date,showOffset||prefix==='offset');
        if(local===item.canonical)rows.push({...row,local:true,label:labels.device+', '+row.label,...(groupBy==='none'?{}:{group:labels.local})});
        else if(suggested.has(item.canonical))recommended.push(row);
        else remaining.push(row);
      }
      // Use the real zone ID for device selection: no synthetic value can enter FormData.
      rows.push(...recommended.map(row=>groupBy==='none'?row:{...row,group:labels.suggested}));
      if(groupBy==='none')rows.push(...remaining);
      else for(const group of timeZoneGroups(remaining,groupBy,locale))rows.push(...group.options.map(row=>({...row,group:group.label})));
    }
    binding.update({options:rows,selectedOptions:selectedRows,modelValue:selected});
  }
  const liveClock=showTime&&!(fixed!==undefined&&Number.isFinite(fixed));
  let clockRevision=0;
  function stopTimer(){clockRevision++;if(timer!==undefined){clearTimeout(timer);timer=undefined;}}
  function scheduleTick(ticket:number){
    if(disposed||!wasOpen||ticket!==clockRevision||!liveClock||timer!==undefined)return;
    timer=setTimeout(()=>{timer=undefined;if(disposed||!wasOpen||ticket!==clockRevision)return;refresh();scheduleTick(ticket);},60_000-Date.now()%60_000);
  }
  const unsubscribe=binding.controller.subscribe(()=>{
    if(disposed)return;
    const state=binding.controller.getSnapshot(),open=state.open;
    selected=typeof state.selected[0]==='string'?state.selected[0]:null;
    if(open===wasOpen)return;
    wasOpen=open;
    stopTimer();
    if(open){
      entries??=timeZoneEntries(ids??availableTimeZones(),locale,showTime);
      const ticket=clockRevision;
      refresh();
      scheduleTick(ticket);
    }
  });
  return {
    controller:binding.controller,focus:binding.focus,show:binding.show,close:binding.close,
    setValue(value){if(disposed||value===selected)return;selected=value;refresh();},
    destroy(){if(disposed)return;disposed=true;stopTimer();unsubscribe();binding.destroy();},
  };
}
