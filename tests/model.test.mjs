import test from 'node:test';
import assert from 'node:assert/strict';
import { getNestedValue, sameSelectValue, selectValueKey, normalizeSelection, mergeOptions, toggleSelection, toggleAllSelection, findNextEnabledIndex, virtualWindow, createCascadeIndex, indexCascadePaths, createSelectController } from '../dist/index.js';
test('nested access follows own fields, never inherited values or arrays',()=>{
 assert.equal(getNestedValue({item:{id:3}},'item.id'),3);
 assert.equal(getNestedValue(Object.create({id:3}),'id'),undefined);
 assert.equal(getNestedValue({items:[1]},'items.0'),undefined);
 assert.equal(getNestedValue({},'constructor'),undefined);
 assert.equal(getNestedValue({constructor:{id:5}},'constructor.id'),5);
 for(const value of [0,false,'',null])assert.equal(getNestedValue({item:{id:value}},'item.id'),value);
});
test('selection preserves order, deduplicates values and toggles only the current result set',()=>{
 assert.deepEqual(normalizeSelection([1,1,'1']),[1,'1']);
 assert.equal(toggleSelection(1,1,false),null);
 assert.equal(toggleSelection(1,1,false,false),1);
 assert.deepEqual(toggleSelection([1,2],2,true),[1]);
 assert.deepEqual(toggleAllSelection([1,3],[1,2]),[1,3,2]);
 assert.deepEqual(toggleAllSelection([1,3,2],[1,2]),[3]);
 assert.deepEqual(mergeOptions([{id:1,label:'old'}],[{id:2},{id:1,label:'new'}],v=>v.id),[{id:1,label:'new'},{id:2}]);
});
test('keyboard navigation skips disabled options and never escapes array bounds',()=>{
 const rows=[{disabled:true},{},{disabled:true},{}];
 assert.equal(findNextEnabledIndex(rows,-1,1),1);
 assert.equal(findNextEnabledIndex(rows,-1,-1),3);
 assert.equal(findNextEnabledIndex(rows,1,1),3);
 assert.equal(findNextEnabledIndex(rows,3,-1),1);
 assert.equal(findNextEnabledIndex(rows,3,1),3);
 assert.equal(findNextEnabledIndex([{disabled:true}],-1,1),-1);
});
test('virtual rows are bounded at beginning, end and invalid measurements',()=>{
 assert.deepEqual(virtualWindow(100,20,100,0,2),{startIndex:0,endIndex:9,offsetY:0,totalHeight:2000});
 assert.deepEqual(virtualWindow(100,20,100,5000,2),{startIndex:95,endIndex:100,offsetY:1900,totalHeight:2000});
 const w=virtualWindow(0,NaN,NaN,NaN,NaN);assert.equal(w.endIndex,0);assert.equal(w.totalHeight,0);
 for(const invalid of [NaN,Infinity,-Infinity])for(const measurement of [1,2,3,4]){
  const input=[100,20,100,30,2];input[measurement]=invalid;
  const result=virtualWindow(...input),context=`measurement=${measurement}, value=${String(invalid)}`;
  for(const key of ['startIndex','endIndex','offsetY','totalHeight'])assert.ok(Number.isFinite(result[key]),context+' '+key);
  assert.ok(Number.isInteger(result.startIndex)&&Number.isInteger(result.endIndex),context);
  assert.ok(0<=result.startIndex&&result.startIndex<=result.endIndex&&result.endIndex<=100,context);
  assert.ok(0<=result.offsetY&&result.offsetY<=result.totalHeight,context);
  if(measurement!==1){
   assert.equal(result.totalHeight,2000,context);
   assert.equal(result.offsetY,result.startIndex*20,context);
  }
 }

});
test('cascade index includes complete paths and rejects actual cycles',()=>{
 const leaf={value:'leaf'},root={value:'root',children:[leaf]};
 assert.deepEqual(indexCascadePaths([root]).get('leaf'),[root,leaf]);
 leaf.children=[root];assert.throws(()=>indexCascadePaths([root]),/Cyclic/);
});
test('basic selection controller owns immutable selection and disabled policy',()=>{
 const changes=[];const c=createSelectController({multiple:true,options:[{value:1,label:'One'},{value:2,label:'Two',disabled:true}],onChange:v=>changes.push(v)});
 c.show();c.highlight(1);assert.equal(c.getSnapshot().highlightedIndex,0);
 c.select(2);assert.deepEqual(c.getSnapshot().selected,[]);
 c.selectAll();assert.deepEqual(c.getSnapshot().selected,[1]);
 c.clear();assert.deepEqual(changes,[[1],[]]);
 assert.ok(Object.isFrozen(c.getSnapshot().selected));c.destroy();c.show();assert.equal(c.getSnapshot().open,false);
});

test('single controller normalizes array models and nullable policy preserves selection',()=>{
 const c=createSelectController({modelValue:[1,2],nullable:false,options:[{value:1,label:'One'},{value:2,label:'Two'}]});
 assert.deepEqual(c.getSnapshot().selected,[1]);
 const before=c.getSnapshot();c.setValue(1);assert.equal(c.getSnapshot(),before);
 c.select(1);c.clear();assert.deepEqual(c.getSnapshot().selected,[1]);c.destroy();
});

test('select controller suppresses obsolete change after authoritative subscriber updates or disposal',()=>{
 const changes=[];
 const c=createSelectController({modelValue:1,options:[{value:1,label:'One'},{value:2,label:'Two'},{value:3,label:'Three'}],onChange:v=>changes.push(v)});
 const observed=[];
 const unsubscribe=c.subscribe(()=>{if(c.getSnapshot().selected[0]===2){observed.push(2);c.setValue(3);}});
 c.show();c.select(2);
 assert.deepEqual(observed,[2]);
 assert.deepEqual(c.getSnapshot().selected,[3]);assert.deepEqual(changes,[]);
 unsubscribe();
 c.show();c.select(2);
 assert.deepEqual(c.getSnapshot().selected,[2]);assert.deepEqual(changes,[2]);
 c.destroy();
 const destroyed=createSelectController({options:[{value:1,label:'One'}],onChange:v=>changes.push(v)});
 let disposal=0;
 destroyed.subscribe(()=>{if(destroyed.getSnapshot().selected.length&&disposal===0){disposal++;destroyed.destroy();}});
 destroyed.show();destroyed.select(1);
 assert.equal(disposal,1);
 assert.deepEqual(destroyed.getSnapshot().selected,[1]);
 assert.deepEqual(changes,[2]);assert.equal(destroyed.getSnapshot().open,false);
 assert.throws(()=>destroyed.subscribe(()=>{}),/destroyed/);
});
test('controller destruction prevents synchronous reopen attempts',()=>{
 const c=createSelectController();
 c.show();c.subscribe(()=>{if(!c.getSnapshot().open)c.show()});
 c.destroy();
 assert.equal(c.getSnapshot().open,false);
});

test('numeric identity is consistent with Map, Set and includes',()=>{
 assert.deepEqual(normalizeSelection([NaN,NaN,-0,0,'0']),[NaN,0,'0']);
 assert.deepEqual(toggleSelection([NaN],NaN,true),[]);
 assert.deepEqual(toggleSelection([-0],0,true),[]);
 assert.deepEqual(toggleSelection([0],-0,true),[]);
 assert.equal(toggleSelection(NaN,NaN,false),null);
 assert.deepEqual(toggleAllSelection([NaN,0],[NaN,-0]),[]);
 const changes=[];
 const c=createSelectController({multiple:true,options:[{value:NaN,label:'NaN'},{value:-0,label:'Zero'},{value:'0',label:'String'}],onChange:v=>changes.push(v)});
 c.select(NaN);c.select(NaN);c.select(0);
 assert.deepEqual(c.getSnapshot().selected,[0]);
 const before=c.getSnapshot();c.setValue(-0);assert.equal(c.getSnapshot(),before);
 c.select(-0);c.select('0');
 assert.deepEqual(changes,[[NaN],[],[0],[],['0']]);
 c.destroy();
});

test('render keys and exported equality agree with numeric selection identity',()=>{
 assert.equal(sameSelectValue(NaN,NaN),true);
 assert.equal(sameSelectValue(-0,0),true);
 assert.equal(sameSelectValue(0,'0'),false);
 assert.equal(selectValueKey(-0),selectValueKey(0));
 assert.notEqual(selectValueKey(NaN),selectValueKey('NaN'));
 assert.notEqual(selectValueKey(0),selectValueKey('0'));
 const identityCases=[
  [NaN,NaN,true],[-0,0,true],[1,1,true],['same','same',true],
  [0,1,false],[1,2,false],[NaN,0,false],[NaN,1,false],
  [0,'0',false],[1,'1',false],[NaN,'NaN',false],['a','b',false],
 ];
 for(const [left,right,equal] of identityCases){
  assert.equal(sameSelectValue(left,right),equal);
  assert.equal(selectValueKey(left)===selectValueKey(right),equal);
 }
});

test('virtual window covers partially visible trailing rows with zero overscan',()=>{
 assert.deepEqual(virtualWindow(100,20,100,10,0),{startIndex:0,endIndex:6,offsetY:0,totalHeight:2000});
 assert.deepEqual(virtualWindow(100,20,100,30,0),{startIndex:1,endIndex:7,offsetY:20,totalHeight:2000});
 assert.equal(virtualWindow(100,20,100,20,0).endIndex,6);
 for(const count of [1,5,20,100])for(const height of [20,32,44])for(const viewport of [1,20,55,100,250]) {
  const max=Math.max(0,count*height-viewport);
  for(const fraction of [0,.001,.1,.25,.5,.75,.999,1]) {
   const top=max*fraction;
   const w=virtualWindow(count,height,viewport,top,0);
   const context=JSON.stringify({count,height,viewport,top,w});
   const visible=[];
   for(let index=0;index<count;index++)if(index*height<top+viewport&&(index+1)*height>top)visible.push(index);
   assert.ok(visible.length>0,context);
   assert.equal(w.startIndex,visible[0],context);
   assert.ok(w.endIndex>visible.at(-1),context);
   // A conservative trailing row is allowed at floating-point boundaries,
   // but rendering the entire collection instead of a window must fail.
   assert.ok(w.endIndex-w.startIndex<=Math.min(count,Math.ceil(viewport/height)+1),context);
   assert.ok(w.endIndex<=count,context);
   assert.equal(w.offsetY,w.startIndex*height,context);
   assert.equal(w.totalHeight,count*height,context);
  }
 }
});

test('lazy cascade index preserves occurrence paths, key identity and last-value precedence',()=>{
 const shared={value:'shared'},first={value:'first',children:[shared,{value:NaN}]};
 const last={value:'last',children:[shared,{value:NaN}]};
 const index=createCascadeIndex([first,last]);
 assert.deepEqual(index.getPath('shared'),[last,shared]);
 assert.deepEqual(index.getPath(NaN),[last,last.children[1]]);
 assert.deepEqual([...index.nodes()],[first,shared,last.children[1],last]);
 assert.equal(index.has('missing'),false);assert.equal(index.getPath('missing'),undefined);
 const path=index.getPath('shared');path.pop();assert.deepEqual(index.getPath('shared'),[last,shared]);
 shared.children=[first];assert.throws(()=>createCascadeIndex([first]),/Cyclic/);
});
test('lazy cascade index handles a deep hierarchy without materializing every path',()=>{
 let node={value:12000};
 for(let i=11999;i>=0;i--)node={value:i,children:[node]};
 const index=createCascadeIndex([node]);
 assert.equal([...index.nodes()].length,12001);
 const path=index.getPath(12000);
 assert.equal(path.length,12001);assert.equal(path[0].value,0);assert.equal(path.at(-1).value,12000);
});

test('replacing controller options preserves active identity and clears removed or disabled targets',()=>{
 const c=createSelectController({options:[{value:NaN,label:'Numeric'},{value:'NaN',label:'Text'}]});
 c.show();c.highlight(1);
 c.setOptions([{value:'NaN',label:'Text'},{value:NaN,label:'Updated'}]);
 assert.equal(c.getSnapshot().highlightedIndex,1);
 c.setOptions([{value:NaN,label:'Disabled',disabled:true}]);
 assert.equal(c.getSnapshot().highlightedIndex,-1);
 c.setOptions([{value:NaN,label:'Restored'}]);c.highlight(1);
 assert.equal(c.getSnapshot().highlightedIndex,0);
 c.setOptions([]);
 assert.deepEqual(c.getSnapshot().options,[]);
 assert.equal(c.getSnapshot().highlightedIndex,-1);
 c.setOptions([{value:NaN,label:'Restored'}]);c.highlight(1);
 c.search('different query');assert.equal(c.getSnapshot().highlightedIndex,-1);
 c.destroy();
});
