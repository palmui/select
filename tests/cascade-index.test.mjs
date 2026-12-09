import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createCascadeIndex,indexCascadePaths} from '../dist/index.js';

test('shared descendants preserve first key order and last occurrence path, including duplicate ancestor values',()=>{
  const leaf={value:'same'},branch={value:'same',children:[leaf]};
  const first={value:'first',children:[branch,{value:NaN}]};
  const last={value:'last',children:[{value:NaN},branch]};
  const roots=[first,last],index=createCascadeIndex(roots);
  assert.deepEqual([...index.nodes()],[first,leaf,last.children[0],last]);
  assert.deepEqual(index.getPath('same'),[last,branch,leaf]);
  assert.deepEqual(index.getPath(NaN),[last,last.children[0]]);
  assert.deepEqual([...indexCascadePaths(roots).keys()],['first','same',NaN,'last']);
  leaf.children=[last];
  assert.throws(()=>createCascadeIndex(roots),/Cyclic/);
});

test('cascade indexing matches an independent traversal of small shared graphs',()=>{
  let seed=123456789;
  const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;};
  const values=[0,-0,NaN,'0','x','y',1,2,3];
  for(let trial=0;trial<1000;trial++){
    const nodes=[];
    for(let i=0;i<14;i++){
      const children=[];
      if(i)for(let j=0,count=random(4);j<count;j++)children.push(nodes[random(i)]);
      nodes.push({value:values[random(values.length)],id:i,children});
    }
    const roots=Array.from({length:1+random(5)},()=>nodes[random(nodes.length)]);
    const expected=new Map();
    function visit(node,parents){
      const path=[...parents,node];expected.set(node.value,path);
      for(const child of node.children)visit(child,path);
    }
    for(const root of roots)visit(root,[]);
    const index=createCascadeIndex(roots);
    assert.deepEqual([...index.nodes()].map(node=>node.id),[...expected.values()].map(path=>path.at(-1).id));
    for(const [value,path] of expected)assert.deepEqual(index.getPath(value).map(node=>node.id),path.map(node=>node.id));
  }
});

test('many shared branches can be indexed without expanding every occurrence',()=>{
  // The subprocess deadline is a nontermination guard, not a timing target.
  // This graph has 241 distinct nodes but more than 2^80 leaf occurrences.
  const url=new URL('../dist/index.js',import.meta.url).href;
  const result=spawnSync(process.execPath,['--input-type=module','-e',
    'import assert from "node:assert/strict"; import {createCascadeIndex} from '+JSON.stringify(url)+';'+
    `let root={value:'leaf'};
      for(let i=79;i>=0;i--)root={value:'root'+i,children:[{value:'left'+i,children:[root]},{value:'right'+i,children:[root]}]};
      const index=createCascadeIndex([root]);
      assert.equal([...index.nodes()].length,241);
      assert.equal(index.getPath('leaf').length,161);
      assert.deepEqual(index.getPath('leaf').filter((_,i)=>i%2===1).map(node=>node.value),Array.from({length:80},(_,i)=>'right'+i));`
  ],{timeout:10000,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||String(result.error));
});
