export type SelectValue = string | number;
export type ModelValue = SelectValue | SelectValue[] | null;
/** SameValueZero, matching Map, Set and Array.includes. */
export function sameSelectValue(left: SelectValue, right: SelectValue): boolean {
  return left === right || (Number.isNaN(left) && Number.isNaN(right));
}
/** Stable render key, including NaN and signed zero, distinct from string values. */
export function selectValueKey(value: SelectValue): string {
  return typeof value + ':' + String(value);
}
export interface SelectableOption { readonly disabled?: boolean | undefined }
export function getNestedValue(object: unknown, key: string): unknown {
  if (!key) return undefined;
  let value = object;
  for (const part of key.split('.')) {
    if (!part || value === null || typeof value !== 'object' || Array.isArray(value) || !Object.hasOwn(value, part)) return undefined;
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}
export function normalizeSelection(value: ModelValue | undefined): SelectValue[] {
  return value == null ? [] : [...new Set(Array.isArray(value) ? value : [value])];
}
export function mergeOptions<T>(previous: readonly T[], incoming: readonly T[], valueOf: (option: T) => SelectValue): T[] {
  const values = new Map<SelectValue,T>();
  for (const option of previous) values.set(valueOf(option),option);
  for (const option of incoming) values.set(valueOf(option),option);
  return [...values.values()];
}
export function toggleSelection(model: ModelValue | undefined, value: SelectValue, multiple: boolean, toggle = true): ModelValue {
  const selected = normalizeSelection(model);
  if (!multiple) return toggle && selected.includes(value) ? null : value;
  const index = selected.findIndex(item => sameSelectValue(item, value));
  if (index >= 0) selected.splice(index,1);
  else selected.push(value);
  return selected;
}
export function toggleAllSelection(model: ModelValue | undefined, values: readonly SelectValue[]): SelectValue[] {
  const selected = normalizeSelection(model);
  const target = new Set(values);
  const current = new Set(selected);
  return [...target].every(value=>current.has(value))
    ? selected.filter(value=>!target.has(value))
    : [...new Set([...selected,...target])];
}
export function findNextEnabledIndex(options: readonly SelectableOption[], from: number, direction: 1 | -1): number {
  if (direction !== 1 && direction !== -1) return -1;
  if (!Number.isSafeInteger(from)) from = -1;
  from = Math.max(-1, Math.min(options.length, from));
  let index = (from < 0 && direction === -1 ? options.length : from) + direction;
  while (index >= 0 && index < options.length) {
    const option = options[index];
    if (option && !option.disabled) return index;
    index += direction;
  }
  const previous = options[from];
  return previous && !previous.disabled ? from : -1;
}
export interface VirtualWindow { readonly startIndex: number; readonly endIndex: number; readonly offsetY: number; readonly totalHeight: number }
export function virtualWindow(length: number, rowHeight: number, viewportHeight: number, scrollTop: number, overscan = 5): VirtualWindow {
  const count = Number.isSafeInteger(length) ? Math.max(0,length) : 0;
  const height = Number.isFinite(rowHeight) && rowHeight > 0 ? rowHeight : 44;
  const viewport = Number.isFinite(viewportHeight) ? Math.max(0,viewportHeight) : 400;
  const top = Number.isFinite(scrollTop) ? Math.max(0,scrollTop) : 0;
  const buffer = Number.isFinite(overscan) ? Math.max(0,Math.floor(overscan)) : 5;
  const visible = Math.max(1,Math.ceil(viewport/height));
  const startIndex = Math.min(Math.max(0,count-visible),Math.max(0,Math.floor(top/height)-buffer));
  // A fractional scroll offset can expose one more row than ceil(viewport / height).
  // Keep the entire visible interval even when overscan is zero.
  const visibleEnd = Math.ceil(top/height+viewport/height);
  const endIndex = Math.min(count,Math.max(startIndex+visible+buffer*2,visibleEnd+buffer));
  return {startIndex,endIndex,offsetY:startIndex*height,totalHeight:count*height};
}
export interface CascadeNode { value: SelectValue; children?: readonly CascadeNode[] | undefined }
/** Index occurrences by value; keep parent links rather than copies of every path. */
export function createCascadeIndex<T extends CascadeNode>(roots: readonly T[]) {
  interface Entry { node: T; parent: Entry | undefined }
  type Frame = { entry: Entry; exit: boolean };
  const map = new Map<SelectValue,Entry>();
  const marks = new Map<T,'active'|'done'>();
  const stack: Frame[] = [];
  let shared=false;
  function push(node:T,parent:Entry|undefined){stack.push({entry:{node,parent},exit:false});}
  // The first pass preserves the insertion order of first value occurrences,
  // validates cycles, and also resolves every path for an ordinary tree.
  for(let i=roots.length-1;i>=0;i--)if(roots[i])push(roots[i]!,undefined);
  while(stack.length){
    const {entry,exit}=stack.pop()!,{node}=entry;
    if(exit){marks.set(node,'done');continue;}
    const mark=marks.get(node);
    if(mark==='active')throw new TypeError('Cyclic select cascade');
    if(mark==='done'){shared=true;continue;}
    marks.set(node,'active');
    map.set(node.value,entry);
    stack.push({entry,exit:true});
    const children=node.children as readonly T[]|undefined;
    if(children)for(let i=children.length-1;i>=0;i--)if(children[i])push(children[i]!,entry);
  }
  if(shared){
    // Reverse occurrence order is reverse-root, reverse-child postorder.
    // A shared subtree's first visit in this order contains its last occurrences.
    // Visit it only once and update existing keys without changing their order.
    marks.clear();
    const resolved=new Set<SelectValue>();
    for(const root of roots)if(root)push(root,undefined);
    while(stack.length){
      const {entry,exit}=stack.pop()!,{node}=entry;
      if(exit){
        if(!resolved.has(node.value)){resolved.add(node.value);map.set(node.value,entry);}
        continue;
      }
      if(marks.has(node))continue;
      marks.set(node,'done');
      stack.push({entry,exit:true});
      const children=node.children as readonly T[]|undefined;
      if(children)for(const child of children)if(child)push(child,entry);
    }
  }
  function getPath(value:SelectValue):T[]|undefined {
    let entry=map.get(value);
    if(!entry)return;
    const path:T[]=[];
    for(;entry;entry=entry.parent)path.push(entry.node);
    return path.reverse();
  }
  function* nodes():IterableIterator<T>{for(const entry of map.values())yield entry.node;}
  return {has:(value:SelectValue)=>map.has(value),getPath,nodes};
}
/** Eager compatibility API. Prefer createCascadeIndex for large hierarchies. */
export function indexCascadePaths<T extends CascadeNode>(roots: readonly T[]): Map<SelectValue,T[]> {
  const index=createCascadeIndex(roots),paths=new Map<SelectValue,T[]>();
  for(const node of index.nodes())paths.set(node.value,index.getPath(node.value)!);
  return paths;
}
