// Run with node --test tests/core.test.cjs. No runtime or test packages needed.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dist = path.join(__dirname, '..', 'dist');
const read = f=>fs.readFileSync(path.join(dist,f),'utf8');

function setup() {
  const context = vm.createContext({});
  for (const script of ['frequency','vision','graphics','compare','scene','render3d','engine','tools','state','recipe','courses']) {
    vm.runInContext(read(script+'.js'),context,{filename:script+'.js'});
  }
  return vm.runInContext('({anchoredZoom,courses,space3D,render3D,comparison,captureBranch,applyBranch,graphics,portableFlow,vision,frequency,readFlow,createFlow,decodeFlow,flowTemplates,flowPlans,installFlow,makeOp,check,dims,tools,convolve,kernelIndex,kernelPlan,kernelTrace,presetKernel,operation,edgeTrace,edgeResponse,otsu,equalMap,extreme,'+
    'processedSize,pending,effective,planFor,batchPlans,outputPlans,applyBatch,'+
    'record,atStep,journal,future,hasConflict,moveHistory,sampleCanLeave,hasChanges})',context);
}
function picture(c,name='天空.jpg',uid=1,w=762,h=506) {
  return {w,h,name,uid,stack:[],index:0,op:c.makeOp('adjust'),dirty:false,preview:true,problem:''};
}

test('All JS parses. Page, worker and assets use only relative local paths',()=>{
  const files=fs.readdirSync(dist);
  for(const script of files.filter(n=>n.endsWith('.js')))new vm.Script(read(script));
  const page=read('index.html');
  for(const [,url] of page.matchAll(/(?:src|href)="([^"]+)"/g)){
    assert.match(url,/^[\w./-]+$/);assert(!url.startsWith('/')&&!url.includes('..'));
    assert(fs.existsSync(path.join(dist,url)),url);
  }
  for(const file of files.filter(n=>/\.(?:css|html|js)$/.test(n))){
    assert.doesNotMatch(read(file),/https?:\/\/|\/\/cdn\.|chatgpt|openai|sendBeacon|XMLHttpRequest|new WebSocket/i);
  }
  for(const f of ['lake','demo0','demo1','demo2','demo3'])assert(fs.statSync(path.join(dist,'assets',f+'.jpg')).size>0);
});
test('A02–04: 21 defaults, neutral effects and independent previews',()=>{
  const c=setup(),a=picture(c),b=picture(c);
  assert.equal(Object.keys(c.tools).length,21);
  assert.equal(c.pending(a),false);
  a.op=c.makeOp('resize',762,506);
  assert.equal(c.planFor(a).width,572);assert.equal(c.planFor(a).height,380);
  assert.equal(c.pending(b),false);
  a.op.scale=100;assert.equal(c.pending(a),false);
  a.op=c.makeOp('crop');assert.equal(c.pending(a),false);
  a.op.width=50;assert.equal(c.pending(a),true);
  assert(!('edit' in c.effective(a)[0]));
  a.op={...c.makeOp('affine'),scale:100,angle:0};assert.equal(c.pending(a),false);
  a.op={...c.makeOp('sharp'),amount:0};assert.equal(c.pending(a),false);
});
test('A05: edit, undo, redo, branch, discard preview',()=>{
  const c=setup(),a=picture(c);
  a.op=c.makeOp('sharp');
  c.record('sharp',[a],[c.atStep(c.effective(a))],{discardDraft:true});
  assert.equal(a.index,1);
  c.moveHistory(true);assert.equal(a.index,0);assert.equal(c.pending(a),false);
  c.moveHistory(false);assert.equal(a.index,1);
  c.moveHistory(true);a.op=c.makeOp('color');
  c.record('color',[a],[c.atStep(c.effective(a))],{discardDraft:true});
  assert.equal(c.future.length,0);
  assert.equal(a.stack[0].id,'color');
});
test('A06–09: batch append, replace, conflict and undo keep target drafts and source',()=>{
  const c=setup(),a=picture(c,'A',1,1536,1024),b=picture(c,'B',2),other=picture(c,'C',3);
  a.op=c.makeOp('resize',a.w,a.h);
  b.stack=[c.makeOp('color')];b.index=1;
  const plan=c.batchPlans(a,[b],false)[0];
  assert.equal(plan.width,572);assert.equal(plan.height,380);assert.equal(plan.ops.length,2);
  b.op=c.makeOp('sharp');b.dirty=true;
  assert.equal(c.batchPlans(a,[b],false)[0].ops.length,3);
  c.applyBatch(c.batchPlans(a,[b,other],true),true);
  assert.equal(c.journal.length,1);
  assert.equal(b.stack[0].id,'resize');assert.equal(other.index,1);
  assert.equal(a.index,0);assert(c.pending(a));
  b.op=c.makeOp('affine');b.dirty=true;
  assert(c.hasConflict(c.journal.at(-1),true));
  c.moveHistory(true);
  assert.equal(b.stack[0].id,'color');assert.equal(b.op.amount,45);
  assert.equal(b.dirty,true);assert.equal(other.index,0);
  assert(!c.hasConflict(c.future.at(-1),false));
  c.moveHistory(false);assert.equal(b.stack[0].id,'resize');
  assert.equal(c.outputPlans([a],'png')[0].width,1152);
});
test('A10: intermediate oversize rejects the whole batch even if later reduced',()=>{
  const c=setup(),a=picture(c,'A',1,120,80),b=picture(c,'B',2),big=picture(c,'large',3,5000,300);
  a.stack=[{...c.makeOp('resize',120,80),scale:200}];a.index=1;
  a.op={...c.makeOp('resize',240,160),scale:20};
  const rows=c.batchPlans(a,[b,big],true);
  assert.match(rows[1].error,/第 1 步/);assert.throws(()=>c.applyBatch(rows,true));
  assert.equal(b.index,0);assert.equal(c.journal.length,0);
  assert.throws(()=>c.check(4096,4097));assert.throws(()=>c.check(NaN,10));
  assert.throws(()=>c.check(100.5,10));c.check(4096,4096);
  assert.throws(()=>c.applyBatch([],false));
});
test('A11–12: output name deduplication and frozen plans independent of later edits',()=>{
  const c=setup(),a=picture(c,'山.jpg'),b=picture(c,'山.png',2);
  a.op=c.makeOp('resize',a.w,a.h);
  const rows=c.outputPlans([a,b,a],'jpeg',.8);
  a.op.scale=50;
  assert.equal(rows.length,2);assert.equal(rows[1].name,'山_PixelLab_2.jpg');
  assert.equal(rows[0].request.ops[0].scale,75);assert.equal(rows[0].request.quality,.8);
  assert(Object.isFrozen(rows[0].request.ops[0]));
  assert.equal(c.outputPlans([picture(c,'../../')],'png')[0].name.includes('/'),false);
});
test('A13–16: dimensions, 90-degree rotation, locked ratio and broken previews',()=>{
  const c=setup(),a=picture(c);
  a.op={...c.makeOp('crop'),angle:90,width:50};
  assert.equal(c.planFor(a).height,381);assert.equal(c.planFor(a).width,506);
  a.op={...c.makeOp('resize',a.w,a.h),mode:'px',width:381};
  assert.equal(c.planFor(a).height,253);
  a.problem='渲染失败';assert(c.outputPlans([a],'png')[0].error);
});
test('B01–04: six reference responses, horizontal edges and all nine partial sums',()=>{
  const c=setup();
  function trace(row,threshold=30,invert=false){
    return c.edgeTrace([...row,...row,...row],{...c.makeOp('edge'),threshold,invert});
  }
  const v=[10,10,50];
  assert.deepEqual([trace([10,10,10]),trace(v),trace(v,192),trace(v,193),
    trace(v,30,true),trace([0,0,255])].map(t=>t.out),[0,192,192,0,63,255]);
  assert.deepEqual([...trace(v).sums[0]],[0,-10,-10,40,20,20,120,110,110,160]);
  const t=c.edgeTrace([10,10,10,10,10,10,50,50,50],c.makeOp('edge'));
  assert.equal(t.x,0);assert.equal(t.y,160);
});
test('B08: compare 512 deterministic 3x3 neighborhoods against independent dot products',()=>{
  const c=setup();
  let seed=18;
  for(let n=0;n<512;n++){
    const g=Array.from({length:9},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24});
    const p={...c.makeOp('edge'),gain:10+n%391,threshold:n%256,invert:n%2===0};
    const x=g[2]+2*g[5]+g[8]-g[0]-2*g[3]-g[6],y=g[6]+2*g[7]+g[8]-g[0]-2*g[1]-g[2];
    const value=Math.sqrt(x*x+y*y)*p.gain/100, v=value<p.threshold?0:value;
    const t=c.edgeTrace(g,p);
    assert.equal(t.sums[0][9],x);assert.equal(t.sums[1][9],y);
    assert.equal(t.out,Uint8ClampedArray.of(p.invert?255-v:v)[0]);
  }
});
test('Histogram, Otsu threshold and morphology invariants',()=>{
  const c=setup(),h=new Uint32Array(256);
  h[90]=120;assert.equal(c.equalMap(h)[90],90);
  h[180]=40;assert.equal(c.otsu(h),90);
  const grid=Uint8Array.from([0,0,0,0,255,0,0,0,0]);
  assert(c.extreme(grid,3,3,1,true).every(v=>v===255));
  assert(c.extreme(grid,3,3,1,false).every(v=>v===0));
});

test('K01: mathematical convolution, correlation, clipping, normalization, alpha and luminance',()=>{
  const c=setup(),p=c.presetKernel('identity');
  const input=new Uint8ClampedArray([10,3,2,33,20,5,4,66,60,30,40,99]);
  assert.deepEqual(c.convolve(input.slice(),3,1,p),input);
  p.weights=[0,0,0,1,0,0,0,0,0];
  assert.deepEqual(Array.from(c.convolve(input.slice(),3,1,p)),[20,5,4,33,60,30,40,66,60,30,40,99]);
  p.orientation='corr';p.border='zero';p.bias=-2;p.divisor=.125;
  assert.deepEqual(Array.from(c.convolve(input.slice(),3,1,p)),[0,0,0,33,78,22,14,66,158,38,30,99]);
  p.channel='gray';p.border='reflect';p.divisor=-1;p.bias=100;
  assert.deepEqual(Array.from(c.convolve(input.slice(),3,1,p)),[91,91,91,33,95,95,95,66,91,91,91,99]);
  assert.deepEqual(Array.from(c.convolve(input.slice(0,4),1,1,{...c.presetKernel('wide'),border:'reflect'})),[10,3,2,33]);
});
test('K02: two kernel sizes × three borders × two orientations × two color modes vs independent reference',()=>{
  const c=setup(),w=4,h=2;
  const src=Uint8ClampedArray.from({length:w*h*4},(_,i)=>(43*i+31)%256);
  for(const n of [3,5])for(const border of ['extend','reflect','zero'])for(const orientation of ['conv','corr'])for(const channel of ['rgb','gray']){
    const weights=Array.from({length:n*n},(_,i)=>(i*11+4)%9-3.75);
    const p={...c.presetKernel(),weights,border,orientation,channel,divisor:7.5,bias:-3};
    const at=(v,m)=>{
      if(border==='extend')return Math.max(0,Math.min(m-1,v));
      if(border==='zero')return v<0||v>=m?-1:v;
      while(v<0||v>=m)v=v<0?-v:2*m-2-v;
      return v;
    };
    const expected=src.slice();
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<3;k++){
      const dir=orientation==='conv'?-1:1;
      const acc=weights.reduce((s,v,i)=>{
        const a=at(x+dir*(i%n-(n>>1)),w),b=at(y+dir*(Math.floor(i/n)-(n>>1)),h),t=4*(b*w+a);
        if(a===-1||b===-1)return s;
        const color=channel==='rgb'?src[t+k]:Math.round(.299*src[t]+.587*src[t+1]+.114*src[t+2]);
        return s+v*color;
      },0);
      expected[4*(y*w+x)+k]=acc/7.5-3;
    }
    assert.deepEqual(c.convolve(src.slice(),w,h,p),expected,[n,border,orientation,channel].join(' '));
  }
});
test('K03: immutable snapshots, neutral kernel and malformed data',()=>{
  const c=setup(),d=picture(c),p=c.presetKernel('identity');
  d.op=p;assert.equal(c.pending(d),false);
  p.channel='gray';const saved=c.effective(d)[0];
  p.weights[0]=45;
  assert(Object.isFrozen(saved.weights));assert.equal(saved.weights[0],0);
  for(const bad of [{divisor:0},{divisor:0.0001},{bias:Infinity},{weights:[]},{weights:Array(9)},{border:'xyz'},{channel:null},{orientation:'invalid'},{weights:Array(9).fill(NaN)}]){
    assert.throws(()=>c.kernelPlan({...p,...bad}),/卷积核参数/);
  }
});

test('F01: all 21 operations and the four built-ins round-trip without image references',()=>{
  const c=setup(),nodes=Object.keys(c.tools).map(id=>c.makeOp(id,1234,818));
  const recipe=c.createFlow('完整流程',nodes);
  assert.equal(recipe.operations.length,21);assert(!('edit' in recipe.operations.find(p=>p.id==='crop')));
  assert(Object.isFrozen(recipe.operations));assert(Object.isFrozen(recipe.operations.find(p=>p.id==='kernel').weights));
  nodes.find(p=>p.id==='kernel').weights[0]=98;
  assert.notEqual(recipe.operations.find(p=>p.id==='kernel').weights[0],98);
  assert.equal(c.flowTemplates().length,4);
  for(const flow of [recipe,...c.flowTemplates()]){
    const serialized=JSON.stringify(flow);
    assert.equal(JSON.stringify(c.decodeFlow(serialized)),serialized);
    assert(!serialized.includes('data:')&&!serialized.includes('file'));
  }
});
test('F02: reject invalid schema versions, names, types, numbers, keys and oversized templates',()=>{
  const c=setup(),base=c.flowTemplates()[0],p=base.operations[0];
  for(const bad of [{version:0},{name:''},{type:null},{operations:[]},{operations:new Array(65).fill(p)},{path:'file'}])
    assert.throws(()=>c.readFlow({...base,...bad}));
  for(const bad of [{id:'constructor'},{id:'missing'},{version:2},{file:'image'},{amount:0.5},{amount:-2},{amount:'1'},{muted:1},{method:'no'},{...c.presetKernel(),divisor:0}]){
    assert.throws(()=>c.readFlow({...base,operations:[{...p,...bad}]}));
  }
  assert.throws(()=>c.createFlow('无效',[{...c.makeOp('crop'),x:2}]));
  assert.throws(()=>c.createFlow('无效',[{...c.presetKernel(),divisor:0}]));
  assert.throws(()=>c.decodeFlow('{bad'));
  assert.throws(()=>c.decodeFlow(' '.repeat(65537)));
  assert.throws(()=>c.decodeFlow(JSON.stringify(base).replace('"method"','"__proto__":{},"method"')));
});
test('F03: intermediate error aborts all writes. Muted steps skip sizes and one undo restores drafts',()=>{
  const c=setup(),a=picture(c,'小图',1,36,29),b=picture(c,'宽图',2,5000,1);
  a.op.bright=63;a.dirty=true;
  const grow={...c.makeOp('resize',36,29),scale:200},shrink={...grow,scale:50};
  const before=JSON.stringify([a,b]);
  assert.throws(()=>c.installFlow([a,b],c.createFlow('超限',[grow,shrink])),/宽图.*第 1 步/);
  assert.equal(JSON.stringify([a,b]),before);assert.equal(c.journal.length,0);
  grow.muted=true;
  assert.throws(()=>c.installFlow([a],c.createFlow('全跳过',[grow])));
  const recipe=c.createFlow('有效',[grow,shrink]);
  assert.throws(()=>c.installFlow([],recipe));
  c.installFlow([a,b],recipe);
  assert.equal(c.planFor(a).width,18);assert.equal(c.planFor(b).width,2500);
  assert.equal(a.index,2);assert.equal(c.journal.length,1);assert(c.journal[0].batch);
  c.moveHistory(true);assert.equal(JSON.stringify([a,b]),before);
  c.moveHistory(false);assert.equal(c.planFor(b).width,2500);
});
test('F04: changed order affects rotation and locked dimensions per image',()=>{
  const c=setup(),a=picture(c,'图',1,320,240),b=picture(c,'图',2,200,400);
  const resize={...c.makeOp('resize',100,90),mode:'px',width:150},rotate={...c.makeOp('crop'),angle:90};
  const shape=ops=>Array.from(c.flowPlans([a,b],c.createFlow('变换',ops)),p=>[p.width,p.height]);
  assert.deepEqual(shape([rotate,resize]),[[150,200],[150,75]]);
  assert.deepEqual(shape([resize,rotate]),[[113,150],[300,150]]);
});

// This intentionally slow reference uses the definition of the complex DFT.
// It does not share roots, permutations, frequency indexing, or FFT code.
function directDFT(r,s,w,h,inverse=false){
  const sign=inverse?1:-1,scale=inverse?1/(w*h):1;
  const real=new Float64Array(w*h),imag=new Float64Array(w*h);
  for(let v=0,m=0;v<h;v++)for(let u=0;u<w;u++,m++){
    for(let y=0,j=0;y<h;y++)for(let x=0;x<w;x++,j++){
      const t=sign*2*Math.PI*(u*x/w+v*y/h),a=Math.cos(t),b=Math.sin(t);
      real[m]+=scale*(r[j]*a-s[j]*b);
      imag[m]+=scale*(r[j]*b+s[j]*a);
    }
  }
  return [real,imag];
}
function near(a,b,eps=1e-8){
  assert(Math.abs(a-b)<=eps,'expected '+b+', got '+a);
}
function fixturePixel(w,h,pixel){
  const d=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)d.set(pixel(x,y),4*(y*w+x));
  return d;
}
test('S01: direct 2D complex DFT vs radix-2, three-way and Bluestein at 13 shapes',()=>{
  const {frequency:f}=setup();
  for(const [w,h] of [[1,1],[1,7],[2,1],[3,2],[4,4],[8,6],[5,7],[11,5],[12,9],[10,3],[13,11],[16,7],[31,2]]){
    const r=Float64Array.from({length:w*h},(_,i)=>(i*101%257)-100);
    const s=Float64Array.from(r,(_,i)=>(i*31%153)-10);
    const fft=f.fft2(w,h);
    for(const inverse of [false,true]){
      const [er,ei]=directDFT(r,s,w,h,inverse),a=r.slice(),b=s.slice();
      fft(a,b,inverse);
      for(let i=0;i<r.length;i++){near(a[i],er[i]);near(b[i],ei[i])}
    }
  }
});
test('S02: independent DFT / mask / inverse reference on an odd rectangle',()=>{
  const c=setup(),f=c.frequency,w=7,h=5;
  const src=fixturePixel(w,h,(x,y)=>{
    const v=(43*x+67*y+13)%256;
    return [v,v,v,(x+2*y)*16];
  });
  const [re,im]=directDFT(src.filter((_,i)=>i%4===0),new Array(w*h).fill(0),w,h);
  for(const method of ['gauss','butter','ideal'])for(const mode of ['low','high','boost'])for(const display of ['bias','absolute']){
    const op={...c.makeOp('frequency'),method,mode,display,gain:165,order:3,cutoff:40};
    const a=re.slice(),b=im.slice();
    for(let i=0;i<a.length;i++){
      const x=i%w,y=Math.floor(i/w);
      const d=Math.hypot(Math.min(x,w-x)/w,Math.min(y,h-y)/h);
      const low=method==='ideal'?Number(d<=.2):method==='gauss'?Math.exp(-d*d/.08):1/(1+(d/.2)**6);
      const H=mode==='low'?low:Number(mode==='boost')+1.65*(1-low);
      a[i]*=H;b[i]*=H;
    }
    const values=directDFT(a,b,w,h,true)[0],expected=src.slice(),result=src.slice();
    for(let j=0;j<values.length;j++){
      const t=values[j],v=mode!=='high'?t:display==='bias'?t+128:Math.abs(t);
      expected.fill(Math.round(v),4*j,4*j+3);
    }
    f.filter(result,w,h,op);
    assert.deepEqual(result,expected,method+' '+mode+' '+display);
  }
});
test('S03: RGB round-trip, transparency, mirror trimming and spectrum bin coverage',()=>{
  const c=setup(),f=c.frequency;
  for(const border of ['periodic','reflect'])for(const [w,h] of [[1,1],[1,5],[23,2],[17,19],[195,7],[259,4],[384,3]]){
    const src=fixturePixel(w,h,(x,y)=>[(x+5*y)%256,(x*y)%256,(8*x+71*y)%256,(33*y)%256]);
    const out=src.slice(),p={...c.makeOp('frequency'),channel:'rgb',mode:'reconstruct',border};
    const {spectra}=f.filter(out,w,h,p,true);
    assert.equal(spectra.length,3);
    for(const s of spectra){
      assert(s.maxError<1e-8);near(s.energy,s.filtered);
      assert(s.rows<=193&&s.cols<=193);
      assert.equal(s.index[(s.rows>>1)*s.cols+(s.cols>>1)],0);
      assert(s.index.every(i=>i>=0&&i<s.w*s.h));
    }
    assert.deepEqual(src,out);
  }
});
test('S04: exact frequencies, DC, Parseval, high-pass display and complementary filters',()=>{
  const c=setup(),f=c.frequency,op={...c.makeOp('frequency'),method:'ideal',cutoff:50};
  const src=fixturePixel(8,4,(x,y)=>{
    const v=100+20*Math.cos(Math.PI*x/2)+10*(-1)**y;
    return [v,v,v,255];
  });
  const low=src.slice(),high=src.slice();
  const {spectra:[s]}=f.filter(low,8,4,op,true);
  f.filter(high,8,4,{...op,mode:'high'});
  near(s.energy,32*32*(10000+200+100));near(s.filtered,32*32*10200);
  near(s.re[20],3200);near(s.im[20],0);near(s.re[22],320);
  assert.equal(Math.abs(f.signed(s.index[s.peak]%8,8)),2);
  for(let i=0;i<32;i++){
    assert.equal(high[i*4],i%16<8?138:118);
    assert.equal(low[i*4]+high[i*4]-128,src[i*4]);
  }
  for(const method of ['ideal','butter','gauss'])for(const distance of [0,.05,.25,.45,Math.SQRT1_2]){
    const p={...op,method};
    near(f.response(p,distance**2)+f.response({...p,mode:'high'},distance**2),1);
  }
  near(f.response({...op,method:'butter'},.25**2),.5);
  near(f.response({...op,method:'gauss'},.25**2),Math.exp(-.5));
  const black=new Uint8ClampedArray(4);
  const {spectra:[empty]}=f.filter(black,1,1,{...op,mode:'high'},true);
  assert.equal(empty.peak,-1);assert.equal(empty.energy,0);assert.equal(black[0],128);assert.equal(black[3],0);
});
test('S05: flow and batch preflight include padded dimensions, disabled steps and enum validation',()=>{
  const c=setup(),p=c.makeOp('frequency'),large=picture(c,'超过上限',1,2500,1700),small=picture(c,'小图',2,256,256);
  const scaled={...c.makeOp('resize',2500,1700),scale:50};
  assert.throws(()=>c.installFlow([small,large],c.createFlow('失败',[p,scaled])),/超过上限.*第 1 步.*频域网格/);
  assert.equal(c.journal.length,0);
  assert.throws(()=>c.frequency.grid(2048,2048,{...p,border:'reflect'}),/镜像|周期/);
  assert.doesNotThrow(()=>c.frequency.grid(2048,2048,p));
  assert.equal(c.processedSize(large,[{...p,muted:true}])[0],2500);
  assert.equal(c.processedSize(large,[scaled,p])[1],850);
  for(const bad of [{cutoff:0},{channel:'x'},{mode:'fake'},{gain:NaN},{order:1.5},{method:'filter'},{display:'x'},{border:''}]){
    assert.throws(()=>c.createFlow('无效',[{...p,...bad}]));
    assert.throws(()=>c.processedSize(small,[{...p,...bad}]));
  }
  const template=c.createFlow('频域',[scaled,{...p,channel:'rgb',mode:'boost',gain:120}]);
  c.installFlow([large,small],c.decodeFlow(JSON.stringify(template)));
  assert.equal(c.planFor(large).width,1250);
  c.moveHistory(true);
  assert.equal(c.planFor(large).width,2500);
});

// Run the red, green and blue planes independently to ensure one plane
// cannot contaminate the next when the transform reuses scratch arrays.
test('S10: RGB output equals three independent planes including on reflected margins',()=>{
  const c=setup(),f=c.frequency,w=29,h=13;
  const src=fixturePixel(w,h,(x,y)=>[x*5,(x*y*3)%256,y*18,(y*7+x*11)%256]);
  for(const mode of ['low','high','boost'])for(const border of ['periodic','reflect']){
    const p={...c.makeOp('frequency'),mode,border,method:'butter',gain:160,channel:'rgb'};
    const result=src.slice();
    const {spectra}=f.filter(result,w,h,p,true);
    for(let ch=0;ch<3;ch++){
      const plane=fixturePixel(w,h,(x,y)=>{
        const off=(y*w+x)*4,a=src[off+ch];
        return [a,a,a,src[off+3]];
      });
      const {spectra:[one]}=f.filter(plane,w,h,{...p,channel:'gray'},true);
      assert.equal(one.filtered,spectra[ch].filtered);
      for(let i=0;i<plane.length;i+=4){
        assert.equal(result[i+ch],plane[i]);
        assert.equal(result[i+3],src[i+3]);
      }
    }
  }
});

// Computer vision. The reference masks use no production labeling or tracing.
const visionIds=['canny','houghLine','houghCircle','components','contours'];
function grayRaster(w,h,value){
  const data=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<w*h;i++){
    data.fill(value(i%w,Math.floor(i/w)),4*i,4*i+3);
    data[4*i+3]=255;
  }
  return data;
}
test('V01: Sobel scaling, one-pixel ridge, threshold ties and full hysteresis',()=>{
  const c=setup(),v=c.vision,p={...c.makeOp('canny'),smooth:'none',high:200};
  const data=grayRaster(9,5,x=>x<4?0:200);
  const {cv,inspectCV}=v.run(data,9,5,p,true);
  assert.equal(cv.stats.edges,5);
  assert.equal(inspectCV(3,1).gx,800);assert.equal(inspectCV(3,1).mag,200);
  assert.equal(inspectCV(3,1).state,2);assert.equal(inspectCV(4,1).thin,0);
  assert.deepEqual([...data], [...grayRaster(9,5,x=>x===3?255:0)]);
  const chain=Uint8Array.from([1,0,0,0,1, 0,1,0,0,0, 0,0,1,0,0, 0,0,0,2,0]);
  const s=v.hysteresis(chain,5,4);
  assert.equal(s.linked,3);assert.equal(s.edges,4);assert.equal(s.weak,4);
  assert.equal(chain[0],3);assert.equal(chain[4],1);
  const flat=grayRaster(1,1,()=>45);
  assert.equal(v.run(flat,1,1,{...p,low:0,high:0},true).cv.stats.edges,0);
});

test('V02: Hough line coordinates, clipping, vote cutoff and angle wrap',()=>{
  const c=setup(),v=c.vision,p={...c.makeOp('houghLine'),smooth:'none',votes:90};
  const data=grayRaster(130,100,(x,y)=>x<53?0:255);
  const {cv}=v.run(data.slice(),130,100,p,true);
  assert.equal(cv.items.length,1);
  const [line]=cv.items;
  assert.deepEqual([line.rho,line.theta,line.votes,line.x1,line.y1,line.x2,line.y2],[52,0,100,52,0,52,99]);
  assert.equal(v.run(data,130,100,{...p,votes:101},true).cv.items.length,0);
  const f=v.fixture();
  const q=v.run(f.data,f.width,f.height,{...c.makeOp('houghLine'),limit:1},true).cv;
  assert.equal(q.items.length,1);assert.equal(q.items[0].theta,80);
  assert.equal(q.frames.at(-2).width,180);
});
test('V03: independently specified discs, coverage and radius range',()=>{
  const c=setup(),v=c.vision,p=c.makeOp('houghCircle');
  const data=grayRaster(192,108,(x,y)=>(x-43)**2+(y-42)**2<=25**2||(x-131)**2+(y-57)**2<=37**2?235:10);
  const cv=v.run(data.slice(),192,108,p,true).cv;
  assert.equal(cv.items.length,2);
  for(const [x,y,r] of [[43,42,25],[131,57,37]]){
    const circle=cv.items.find(a=>Math.hypot(a.x-x,a.y-y)<=1);
    assert(circle&&Math.abs(circle.radius-r)<=1&&circle.coverage>=98);
  }
  const restricted=v.run(data,192,108,{...p,minRadius:34,maxRadius:40},true).cv;
  assert.equal(restricted.items.length,1);assert.equal(restricted.items[0].radius,37);
  assert.equal(v.run(grayRaster(1,2,()=>50),1,2,p,true).cv.items.length,0);
});
test('V04: connected area, centroid, corner contacts, transparency and labels',()=>{
  const c=setup(),v=c.vision,p=c.makeOp('components'),f=v.fixture();
  for(const [connect,n] of [['four',6],['eight',5]]){
    const {cv,inspectCV}=v.run(f.data.slice(),400,256,{...p,connect},true);
    assert.equal(cv.stats.initial,n+1);assert.equal(cv.stats.count,n);
    assert.equal(cv.stats.total,24544);
    assert.equal(inspectCV(123,198).label,-1);
    assert.equal(inspectCV(57,203).label===inspectCV(58,204).label,connect==='eight');
    const ring=cv.items.find(a=>a.x===278);
    assert.deepEqual([ring.area,ring.perimeter,ring.width,ring.height,ring.cx,ring.cy],[6700,584,91,101,323,83]);
  }
  const data=grayRaster(3,1,x=>[127,128,0][x]);data[11]=0;
  const {inspectCV}=v.run(data,3,1,{...p,minArea:1,invert:true},true);
  assert.deepEqual([0,1,2].map(x=>inspectCV(x,0).label),[1,0,0]);
  const many=v.run(grayRaster(40,40,(x,y)=>(x+y)%2*255),40,40,{...p,connect:'four',minArea:1},true).cv;
  assert.equal(many.stats.count,800);assert.equal(many.items.length,100);
});
test('V05: loops on all 512 binary 3 × 3 images for both connectivities',()=>{
  const c=setup(),v=c.vision,p={...c.makeOp('contours'),minArea:1};
  for(let m=0;m<512;m++){
    const at=(x,y)=>x>=0&&x<3&&y>=0&&y<3&&(m>>(3*y+x)&1);
    const data=grayRaster(3,3,(x,y)=>at(x,y)*255);
    let perimeter=0,area=0;
    for(let y=0;y<3;y++)for(let x=0;x<3;x++)if(at(x,y)){
      area++;
      for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]])if(!at(x+a,y+b))perimeter++;
    }
    for(const connect of ['four','eight']){
      const {stats,items}=v.run(data.slice(),3,3,{...p,connect},true).cv;
      assert.equal(stats.length,perimeter);assert.equal(stats.total,area);
      assert.equal(stats.outer,stats.count);
      assert.equal(items.reduce((sum,q)=>sum+(q.hole?-1:1)*q.area,0),area);
      assert.equal(items.reduce((sum,q)=>sum+q.perimeter,0),perimeter);
      assert.equal(stats.holes,at(1,1)?0:Number([[0,1],[2,1],[1,0],[1,2],...(connect==='four'?[[0,0],[0,2],[2,0],[2,2]]:[])].every(([x,y])=>at(x,y))));
    }
  }
});
test('V06: hole-only mask, border flags, long loops and filtered results',()=>{
  const c=setup(),v=c.vision,p={...c.makeOp('contours'),scope:'holes',output:'mask'};
  const f=v.fixture(),{cv,inspectCV}=v.run(f.data,400,256,p,true);
  assert.equal(cv.items.length,1);assert.equal(cv.stats.holes,1);assert.equal(cv.stats.outer,5);
  assert.equal(cv.stats.length,200);assert.equal(cv.items[0].area,2491);
  assert.equal(inspectCV(299,84).border,2);assert.equal(inspectCV(278,84).border,0);
  assert.equal(f.data[(299+84*400)*4],255);
  const row=v.run(grayRaster(5000,1,()=>255),5000,1,{...p,scope:'outer'},true).cv;
  assert.equal(row.stats.length,10002);assert.equal(row.items[0].area,5000);
});
test('V07: export and inspection agree, keep alpha and omit inspection buffers',()=>{
  const c=setup(),v=c.vision;
  for(const id of visionIds){
    const ref=grayRaster(25,17,(x,y)=>(x*29+y*45)%256);
    for(let i=3;i<ref.length;i+=4)ref[i]=i%17===0?0:i%193;
    for(const output of Object.keys(c.tools[id].fields.find(f=>f.key==='output').opts)){
      const src=ref.slice(),copy=ref.slice(),p={...c.makeOp(id),output};
      const {cv}=v.run(src,25,17,p,true);
      assert.deepEqual([...cv.frames.at(-1).data],[...src]);
      assert.equal(Object.keys(v.run(copy,25,17,p)).length,0);
      assert.deepEqual(src,copy);assert(src.every((n,i)=>i%4!==3||n===ref[i]));
    }
  }
});
test('V08: validation, linked ranges, operation order and atomic batch preflight',()=>{
  const c=setup(),p=c.makeOp('houghCircle'),big=picture(c,'大图',1,2500,1700),small=picture(c,'小图',2,8,8);
  for(const invalid of [{minRadius:150},{high:5},{votes:0},{output:'bad'},{smooth:'bad'},{coverage:101},{limit:1.5}]){
    assert.throws(()=>c.createFlow('错误',[{...p,...invalid}]));
  }
  const q={...p,low:70};
  c.vision.pair(q,'low');assert.equal(q.high,70);
  q.maxRadius=8;c.vision.pair(q,'maxRadius');assert.equal(q.minRadius,8);
  const resize={...c.makeOp('resize',2500,1700),scale:50};
  for(const id of visionIds){
    const op=c.makeOp(id);
    assert.throws(()=>c.installFlow([small,big],c.createFlow('检查',[op,resize])),/大图.*第 1 步.*视觉分析/);
    assert.equal(small.index,0);assert.equal(c.journal.length,0);
    assert.equal(c.processedSize(big,[{...op,muted:true}])[0],2500);
    assert.equal(c.processedSize(big,[resize,op])[0],1250);
  }
});

test('V14: integer disk sweep detects centre and radius on independent masks',()=>{
  const c=setup(),v=c.vision,p=c.makeOp('houghCircle');
  for(let radius=10;radius<=64;radius++){
    const src=grayRaster(147,147,(x,y)=>(x-71)**2+(y-72)**2<=radius**2?235:10);
    const {items}=v.run(src,147,147,p,true).cv;
    assert.equal(items.length,1,'number of circles for radius '+radius);
    const a=items[0];
    assert.deepEqual([a.x,a.y,a.radius],[71,72,radius]);
    assert(a.coverage>=98);
  }
});

function near(actual,expected,err=1e-8){
  assert.ok(Math.abs(actual-expected)<=err,actual+' != '+expected);
}
test('G01: projective corners, interior round-trip, invalid quads and per-target size',()=>{
  const c=setup(),g=c.graphics,p=c.makeOp('perspective',640,480);
  const [ow,oh]=g.size(p,640,480),m=g.plan(p,640,480,ow,oh);
  const dest=[[0,0],[ow,0],[ow,oh],[0,oh]];
  for(let i=0;i<4;i++){
    const x=p['x'+i]*.64,y=p['y'+i]*.48;
    const [u,v]=g.project(m.forward,x,y);
    near(u,dest[i][0]);near(v,dest[i][1]);
  }
  for(let x=0;x<ow;x+=37)for(let y=0;y<oh;y+=31){
    const [u,v]=g.project(m.forward,...g.project(m.inv,x,y));
    near(u,x);near(v,y);
  }
  const rect={...p,x0:100,x1:900,x2:900,x3:100,y0:100,y1:100,y2:900,y3:900};
  assert.deepEqual([...c.dims(100,50,rect)],[80,40]);
  assert.deepEqual([...c.dims(50,100,rect)],[40,80]);
  assert.deepEqual([...c.dims(11,8,{...rect,muted:true})],[11,8]);
  for(const bad of [{x0:901},{x1:100,y1:100},{x0:-10},{x3:1000,y3:0}]){
    assert.throws(()=>c.createFlow('错误',[{...rect,...bad}]));
  }
  const a=picture(c),b=picture(c,'另一张',2);
  assert.throws(()=>c.installFlow([a,b],c.createFlow('大图',[{...p,mode:'px',width:5000,height:5000}])),/最多/);
  assert.equal(c.journal.length,0);
});
test('G02: affine order, pivot, translation, old nodes and mirror padding',()=>{
  const c=setup(),g=c.graphics,p={...c.makeOp('affine'),angle:90,skew:50,scale:100,ax:0,ay:0,tx:20};
  for(const [order,x,y] of [['shearFirst',16,12],['rotateFirst',21,10]]){
    const a=g.plan({...p,order},100,100,100,100);
    const [u,v]=g.project(a.forward,10,4);near(u,x);near(v,y);
    near(g.project(a.forward,0,0)[0],20);
  }
  const old=c.createFlow('旧配方',[{id:'affine',angle:0,scale:100,tx:0,ty:0,skew:0}]).operations[0];
  assert.equal(old.method,'smooth');assert.equal(old.ax,50);
  assert.throws(()=>c.createFlow('残缺',[{...old,method:'bad'}]));
  const src=grayRaster(4,1,x=>40*x);
  for(const [border,value,alpha] of [['reflect',40,255],['clamp',0,255],['clear',0,0]]){
    const m=g.plan({...p,angle:0,skew:0,tx:25,border},4,1,4,1);
    const out=g.warp(src,src.slice(),m);assert.equal(out[0],value);assert.equal(out[3],alpha);
  }
});
test('G03: resampling weights and alpha, exact identity through all interpolators',()=>{
  const c=setup(),g=c.graphics,p=c.makeOp('resize',2,1);
  const src=new Uint8ClampedArray([255,0,0,0,0,30,240,255]);
  const m=g.plan({...p,method:'linear'},2,1,3,1);
  const out=g.warp(src,new Uint8ClampedArray(12),m);
  assert.deepEqual([...out.slice(4,8)],[0,30,240,128]);
  const s=g.inspect(src,m,1,0);near(s.x,.5);
  assert.deepEqual(Array.from(s.rows,r=>r.trace.length),[1,4,16]);
  for(const r of s.rows)near(r.trace.reduce((sum,t)=>sum+t.weight,0),1);
  const ramp=grayRaster(4,1,x=>[0,20,90,210][x]);
  const mid=g.inspect(ramp,g.plan(p,4,1,1,1),0,0);
  // Halfway between samples 1 and 2, the cubic stencil is [-1,9,9,-1]/16.
  assert.deepEqual(Array.from(mid.rows,r=>r.rgba[0]),[90,55,49]);
  const identity=c.makeOp('perspective',17,8);
  g.keys.forEach((k,i)=>identity[k]=g.full[i]);
  for(const method of g.methods){
    const im=grayRaster(17,8,(x,y)=>(x*77+y*48)%256);
    const m=g.plan({...identity,method},17,8,17,8);
    assert.deepEqual(g.warp(im,im.slice(),m),im);
    const tiny=g.plan({...p,method},1,1,3,5);
    const a=g.warp(src.subarray(4),new Uint8ClampedArray(60),tiny);
    assert(a.every((v,k)=>v===src[4+k%4]));
  }
});
test('G04: opaque and translucent source-over, four blend modes and file masks',()=>{
  const c=setup(),p=c.makeOp('blend'),g=c.graphics;
  const plane=(v,a=255)=>new Uint8ClampedArray([v,v,v,a]);
  const mix=(x,y,params,mask=null)=>g.composite(x,y,mask,1,1,{...p,...params},plane(0));
  for(const [mode,value] of [['normal',200],['multiply',78],['screen',222],['difference',100]]){
    assert.equal(mix(plane(100),plane(200),{mix:mode,opacity:100})[0],value);
  }
  const r=mix(plane(100,128),plane(200,128),{opacity:100});
  assert.deepEqual([...r],[167,167,167,192]);
  assert.deepEqual([...mix(plane(100,0),plane(200,128),{opacity:100,mix:'multiply'})],[200,200,200,128]);
  assert.equal(mix(plane(100),plane(200),{mask:'image'},plane(255,0))[0],100);
  assert.equal(mix(plane(100),plane(200),{mask:'image',invert:true},plane(0))[0],150);
  assert.equal(mix(plane(100),plane(200),{mask:'fade'})[0],125);
  assert.equal(mix(plane(100),plane(200),{mask:'radial'})[0],150);
});
test('G05: templates omit references, must rebind, and batch history keeps local ids',()=>{
  const c=setup(),p={...c.makeOp('blend'),mask:'image',layer:7,matte:12},d=picture(c),b=picture(c,'另一张',3);
  const item=c.createFlow('双图',[p]),safe=c.decodeFlow(JSON.stringify(item));
  assert.equal(safe.operations[0].layer,-1);assert.equal(safe.operations[0].matte,-1);
  assert.throws(()=>c.installFlow([d,b],safe),/重新选择/);
  assert.equal(c.journal.length,0);
  assert.throws(()=>c.createFlow('错误',[{...p,layer:'7'}]));
  c.installFlow([d,b],item);
  assert.equal(b.stack[0].layer,7);assert.equal(b.stack[0].matte,12);
  c.moveHistory(true);assert.equal(d.index,0);assert.equal(b.index,0);
  c.moveHistory(false);assert.equal(b.stack[0].layer,7);
});

function imageOf(data,w=data.length/4){return {width:w,height:data.length/(4*w),data:Uint8ClampedArray.from(data)}}
test('D01: exact per-channel metrics with one colour change and an alpha-only change',()=>{
  const {comparison:m}=setup();
  const raw=m.measure(imageOf([12,12,12,255,30,50,80,200]),imageOf([9,16,12,255,30,50,80,188]));
  const full=m.stats(raw,'rgba',0),rgb=m.stats(raw,'rgb',0),alpha=m.stats(raw,'a',0);
  near(full.mae,19/8);near(full.mse,169/8);near(full.rmse,Math.sqrt(169/8));
  near(full.psnr,20*Math.log10(255/Math.sqrt(169/8)));
  assert.deepEqual([full.changed,full.peak,rgb.changed,alpha.changed,alpha.peak],[2,12,1,1,12]);
  assert.equal(m.stats(raw,'rgba',4).changed,1);
  assert.equal(m.stats(raw,'rgba',12).changed,0);
  assert.equal(m.stats(raw,'r',2).changed,1);
  assert.equal(m.stats(raw,'g',4).changed,0);
  assert.equal(m.stats(raw,'b',0).psnr,Infinity);
  assert.throws(()=>m.stats(raw,'r',-1));assert.throws(()=>m.stats(raw,'bad',0));
});
test('D02: independent full-raster oracle for every channel, cutoffs and difference display',()=>{
  const {comparison:m}=setup();
  const a=imageOf(Array.from({length:4096},(_,i)=>i*109%256),32);
  const b=imageOf(Array.from({length:4096},(_,i)=>(i*i+65)%256),32);
  const raw=m.measure(a,b);
  for(const key of Object.keys(m.channels)){
    const all=Array.from({length:1024},(_,i)=>[...key].map(c=>{
      const j=4*i+'rgba'.indexOf(c);return Math.abs(a.data[j]-b.data[j]);
    }));
    const values=all.flat();
    for(const cut of [0,32,128,240,255]){
      const s=m.stats(raw,key,cut);
      near(s.mae,values.reduce((a,b)=>a+b)/values.length);
      near(s.mse,values.reduce((a,b)=>a+b*b,0)/values.length);
      assert.equal(s.peak,Math.max(...values));assert.equal(s.changed,all.filter(row=>Math.max(...row)>cut).length);
      const out=m.heat(a.data,b.data,key,cut,4,new Uint8ClampedArray(a.data.length));
      assert(out.every((v,i)=>i%4!==3||v===255));
      assert.equal(out.filter((_,i)=>i%4===0&&(out[i]||out[i+1]||out[i+2])).length,s.changed);
    }
  }
});
test('D03: incompatible output shapes and oversize images never report scaled metrics',()=>{
  const {comparison:m}=setup(),a={width:2500,height:1700},b={width:1700,height:2500};
  assert.equal(m.policy(a,b),'size');assert.equal(m.policy(a,a),'large');
  assert.equal(m.measure(a,a),null);assert.equal(m.measure(a,b),null);
  assert.equal(m.policy({width:2048,height:2048},{width:2048,height:2048}),'exact');
});
test('D04: pinned snapshots are local, immutable and independent of edit, undo and redo',()=>{
  const c=setup(),d=picture(c),other=picture(c,'B',2);
  d.demo=true;d.op=c.makeOp('kernel');d.op.weights[0]=7;
  const ref=d.reference=c.captureBranch(d,[d.op]);d.op.weights[0]=8;
  assert.equal(ref.ops[0].weights[0],7);
  assert(Object.isFrozen(ref)&&Object.isFrozen(ref.ops)&&Object.isFrozen(ref.ops[0].weights));
  assert.equal(c.sampleCanLeave(d),false);
  assert.throws(()=>c.applyBranch(other,ref),/当前图片/);
  d.op=c.makeOp('resize',d.w,d.h);d.dirty=true;
  assert(c.applyBranch(d,ref));assert.equal(d.stack[0].id,'kernel');
  assert(!c.applyBranch(d,ref));assert.equal(c.journal.length,1);
  c.moveHistory(true);assert.equal(d.op.id,'resize');assert.equal(d.dirty,true);
  c.moveHistory(false);assert.equal(d.reference,ref);
  assert(c.applyBranch(d,c.captureBranch(d,[])));
  assert.equal(d.index,0);
  assert.throws(()=>c.captureBranch(d,[{...c.makeOp('blend'),layer:-1}]));
});

function nearVector(got,want,tol=1e-8){
  assert.equal(got.length,want.length);
  for(let i=0;i<got.length;i++)near(got[i],want[i],tol);
}
test('T01: transform order, homogeneous directions and camera look-at',()=>{
  const {space3D:a}=setup();
  const s={...a.defaults(),rx:90,ry:90,rz:90,scale:1.25,tx:.1,ty:.2,tz:-.3};
  // (1,2,3) -> (1,-3,2) -> (2,-3,-1) -> (3,2,-1).
  nearVector(a.point(a.model(s),[1,2,3]),[3.85,2.7,-1.55,1]);
  nearVector(a.point(a.model(s),[1,2,3,0]),[3.75,2.5,-1.25,0]);
  for(const yaw of [-180,-30,0,90,175])for(const pitch of [-80,0,35,80]){
    const f=a.frame({...s,yaw,pitch},900,600);
    nearVector(a.point(f.V,f.eye),[0,0,0,1]);
    nearVector(a.point(f.V,[0,0,0]),[0,0,-s.distance,1]);
    nearVector(a.point(f.MVP,[1,2,3]),a.trace([1,2,3],f).clip);
    nearVector(a.transpose(a.transpose(f.MVP)),f.MVP);
  }
});
test('T02: perspective foreshortening, orthographic invariance, screen y and clipping',()=>{
  const {space3D:a}=setup();
  const s={...a.defaults(),rx:0,ry:0,rz:0,yaw:0,pitch:0,fov:60,distance:8,span:4};
  for(const projection of ['perspective','ortho']){
    const f=a.frame({...s,projection},1200,800);
    const p=a.trace([1,1,0],f),q=a.trace([1,1,4],f);
    const scale=projection==='ortho'?200:400*Math.sqrt(3)/8;
    nearVector(p.pixel.slice(0,2),[600+scale,400-scale]);
    near(q.pixel[0]-600,scale*(projection==='ortho'?1:2));
    near(a.trace([0,0,8-a.near],f).ndc[2],-1);
    near(a.trace([0,0,8-a.far],f).ndc[2],1);
    assert(!a.trace([0,0,10],f).inside);
    assert(!a.trace([30,0,0],f).inside);
  }
});
test('T03: indexed primitives, UV seams, nondegenerate faces and consistent winding',()=>{
  const {space3D:a}=setup();
  const counts={torus:[1152,2304],sphere:[1106,2208],cube:[8,12],pyramid:[5,6],triangle:[3,1]};
  for(const [shape,expected] of Object.entries(counts)){
    const g=a.mesh({...a.defaults(),shape});
    assert.deepEqual([g.points.length,g.faces.length],expected);
    const edges=new Map();
    for(const face of g.faces){
      const [p,q,r]=face.ids.map(i=>g.points[i]);
      const cross=a.cross(a.sub(q,p),a.sub(r,p));
      for(const [j,n] of face.normals.entries()){
        near(Math.hypot(...n),1);assert(a.dot(cross,n)>0);
        assert(face.uv[j].every(t=>t>=0&&t<=1));
        const i=face.ids[j],k=face.ids[(j+1)%3],key=Math.min(i,k)+'-'+Math.max(i,k);
        edges.set(key,(edges.get(key)||0)+1);
      }
    }
    assert([...edges.values()].every(n=>n===(shape==='triangle'?1:2)));
  }
});
test('T04: editable shared vertices, local shader attributes, invisible degenerate faces',()=>{
  const {space3D:a,render3D:r}=setup();
  const s={...a.defaults(),shape:'cube',edits:{2:[-.5,.32,.1]}},g=a.mesh(s),f=a.frame(s,1080,720);
  nearVector(g.points[2],[.5,1.32,1.1]);nearVector(g.base[2],[1,1,1]);
  const scene=a.project(g,f);
  const buf=r.pack(g,scene);
  assert.equal(buf.length,scene.faces.length*33);
  for(let j=0;j<scene.faces.length;j++)for(let i=0;i<3;i++){
    const face=scene.faces[j],start=j*33+i*11;
    nearVector(buf.slice(start,start+3),g.points[face.ids[i]],1e-6);
    nearVector(buf.slice(start+3,start+6),g.faces[face.index].normals[i],1e-6);
    nearVector(buf.slice(start+6,start+8),face.uv[i],1e-6);
    nearVector(buf.slice(start+8,start+11),[0,1,2].map(k=>i===k?face.altitude[i]:0),1e-4);
  }
  const flat={...s,shape:'triangle',edits:{},yaw:90,pitch:0,rx:0,ry:0,rz:0};
  assert.equal(a.project(a.mesh(flat),a.frame(flat,180,120)).faces.length,0);
});
test('T05: perspective-correct interpolation, linear depth and nearest fragment',()=>{
  const {space3D:a}=setup(),q=new Float64Array(7);
  const face={a:[0,0,.2,1],b:[3,0,.4,2],c:[0,3,.6,4],area:9};
  assert(a.weights(face,1,1,q));
  nearVector(q,[1/3,1/3,1/3,.4,4/7,2/7,1/7]);
  assert(!a.weights(face,2,2,q));
  const far={...face,a:[0,0,.8,1]};
  for(const faces of [[face,far],[far,face]])assert.equal(a.pick({faces},1,1).face,face);
  assert.equal(a.pick({faces:[face]},-1,0),null);
});
test('T06: raster depth, UV orientation, texture alpha and analytic lighting',()=>{
  const {space3D:a,render3D:r}=setup();
  const s={...a.defaults(),shape:'cube',rx:0,ry:0,rz:0,pitch:0,yaw:0,lightYaw:0,lightPitch:0,gloss:0,ambient:.1,power:.9};
  const f=a.frame(s,121,81),scene=a.project(a.mesh(s),f);
  const original={width:2,height:2,data:new Uint8ClampedArray([255,0,0,255,0,255,0,255,0,0,255,255,0,0,0,0])};
  const texture=r.photoTexture(original);
  assert.equal(original.data[15],0);assert.equal(texture.data[15],255);
  const env={s,f,texture},hit=a.pick(scene,60.5,40.5);
  const t=r.sample(hit,env);
  nearVector(t.normal,[0,0,1]);nearVector(t.uv,[.5,.5]);near(t.d,1);near(t.depth,6);
  nearVector(t.base,[.5,.5,.5]);nearVector(t.rgb,[128,128,128],1);
  assert(r.sample(a.pick(scene,59.5,39.5),env).uv.every(v=>v<.5));
  const rgba=new Uint8ClampedArray(f.w*f.h*4),z=new Float64Array(f.w*f.h);
  for(const [pass,rgb] of Object.entries({normal:[128,128,255],uv:[128,128,64],depth:[179,179,179],lit:[128,128,128]})){
    s.pass=pass;r.raster(scene,env,rgba,z);
    const i=40*f.w+60;
    nearVector(rgba.slice(i*4,i*4+4),[...rgb,255],1);
    near(z[i],hit.q[3]);assert.equal(z[0],Infinity);assert.equal(rgba[3],0);
    const result=new Uint8ClampedArray(rgba.length);
    r.raster({faces:[...scene.faces].reverse()},env,result,z);
    // Co-planar triangle edges may round 127.5 in either direction.
    assert(result.every((v,i)=>Math.abs(v-rgba[i])<=(i%4===3?0:1)));
  }
});
test('T07: every mesh fits the near/far bounds and picked pixels match software raster',()=>{
  const {space3D:a,render3D:r}=setup(),texture=r.pattern('checker');
  for(const shape of Object.keys(a.shapes)){
    const s={...a.defaults(),shape,scale:1.4,distance:5.5,tx:.6,tz:.6,ty:.6,wire:true};
    const f=a.frame(s,96,64),g=a.mesh(s),scene=a.project(g,f),env={s,f,texture};
    for(const p of g.base){
      const radius=Math.hypot(...p.map(v=>Math.abs(v)+(g.smooth?0:.6)))*1.4+.6*Math.sqrt(3);
      assert(5.5-radius>a.near&&14+radius<a.far);
    }
    const bytes=new Uint8ClampedArray(96*64*4),z=new Float64Array(96*64);
    r.raster(scene,env,bytes,z);
    let covered=0;
    for(let y=2;y<64;y+=7)for(let x=1;x<96;x+=7){
      const start=(y*96+x)*4,hit=a.pick(scene,x+.5,y+.5);
      if(!hit){assert.equal(bytes[start+3],0);continue}
      covered++;
      nearVector(bytes.slice(start,start+3),r.sample(hit,env).rgb,1);
      near(z[start/4],hit.q[3]);
    }
    assert(covered>4);
  }
});

test('U01: catalogue, related lessons and executable preset boundaries',()=>{
  const {courses:c,tools,createFlow,processedSize}=setup();
  assert.equal(c.entries.length,15);
  assert.equal(new Set(c.entries.map(t=>t.id)).size,15);
  assert.equal(c.tracks.length,5);
  for(const [group] of c.tracks.entries()){
    assert.equal(c.progress(c.fresh(),group).total,3);
  }
  for(const t of c.entries){
    assert.equal(t.answers.length,3);
    assert.ok(t.answers[t.correct]);
    assert.equal(new Set(t.related).size,2);
    assert.ok(t.related.every(id=>id!==t.id&&c.find(id)));
    assert.equal(c.valid(t,t.start),true);
    for(const invalid of [t.min-1,t.max+1,NaN,null,'1',1.5])assert.throws(()=>c.plan(t,invalid));
    for(const value of [t.min,t.start,t.max]){
      const op=c.plan(t,value);
      if(t.tool==='3d')continue;
      assert.ok(Object.hasOwn(tools,op.id));
      const operations=createFlow(t.title,[op]).operations;
      assert.equal(operations[0].id,t.tool);
      const [w,h]=processedSize({w:540,h:400},operations);
      assert.ok(w>0&&h>0);
    }
  }
});

test('U02: stale renders, unsuccessful attempts, retries and historical completion',()=>{
  const {courses:c}=setup(),s=c.fresh(),t=c.next(s),r=s.items[t.id]=c.start(t);
  assert.equal(c.answer(t,r,t.correct),false);
  assert.equal(c.verify(t,r,r.value,{pass:false}),false);
  const previous=r.value;
  c.edit(t,r,100);
  assert.equal(c.verify(t,r,previous,{pass:true}),false);
  assert.equal(c.verify(t,r,100,{pass:true}),true);
  assert.equal(c.answer(t,r,-1),false);
  assert.equal(c.answer(t,r,(t.correct+1)%3),false);
  assert.equal(c.progress(s).completed,0);
  assert.equal(c.answer(t,r,t.correct),true);
  assert.equal(c.progress(s).completed,1);
  c.edit(t,r,23);
  assert.ok(r.done&&!r.verified&&r.answer===null&&r.saved===100);
  assert.equal(c.progress(s,0).percent,33);
  assert.equal(c.next(s,t).id,'threshold');
  for(const lesson of c.entries.slice(1))s.items[lesson.id]={done:true};
  assert.equal(c.progress(s).percent,100);
  assert.equal(c.next(s,t),undefined);
  r.done=false;
  assert.equal(c.next(s,c.entries.at(-1)).id,'gray');
});

test('U03: versioned progress restoration, clamping and malformed input isolation',()=>{
  const {courses:c}=setup();
  for(const raw of [null,'','{','[]','null','x'.repeat(140001),'{"version":2,"items":{}}']){
    assert.equal(JSON.stringify(c.restore(raw)),JSON.stringify(c.fresh()));
  }
  const s=c.fresh(),t=c.find('light'),r=s.items.light=c.start(t);
  s.last=t.id;r.note='角度与亮度\\nλ';
  c.edit(t,r,0);c.verify(t,r,0,{pass:true});c.answer(t,r,t.correct);
  assert.equal(JSON.stringify(c.restore(JSON.stringify(s))),JSON.stringify(s));
  s.last='fake';s.items.bad={value:1};
  s.items.threshold={value:22,verified:false,answer:1,done:true,saved:999,extra:'raw bytes',note:'x'.repeat(2000)};
  s.items.rectify={value:111};s.items.uv={value:'1'};
  const clean=c.restore(JSON.stringify(s));
  assert.equal(clean.last,null);
  assert.deepEqual(Object.keys(clean.items).sort(),['light','threshold']);
  assert.equal(clean.items.threshold.note.length,800);
  assert.equal(clean.items.threshold.answer,null);
  assert.equal(clean.items.threshold.done,false);
  assert.equal(clean.items.threshold.extra,undefined);
});

test('U04: correct parameter without real output cannot pass, threshold intervals and edge equality',()=>{
  const {courses:c}=setup();
  const image={width:320,height:208,data:new Uint8ClampedArray(320*208*4)};
  const probe=(id,v)=>c.inspect(c.find(id),v,{image}).pass;
  assert.ok(!probe('gray',100));
  image.data.set([117,117,117,255],(62*320+198)*4);
  assert.ok(probe('gray',100));
  assert.ok(!probe('threshold',176));
  for(let x=0;x<image.width*image.height/4;x++)image.data[4*x]=255;
  assert.ok(probe('threshold',176)&&probe('threshold',207));
  assert.ok(!probe('edge',193));
  image.data[4*(320*104+239)]=255;
  assert.ok(probe('edge',193)&&!probe('edge',194));
  image.data[4*(320*104+159)]=192;
  assert.ok(!probe('edge',193));
});

test('U05: camera distance experiment measures real projected vertices, UV and lighting use the center hit',()=>{
  const {courses:c,space3D:a,render3D:renderer}=setup(),w=361,h=241;
  const project=s=>{
    const f=a.frame(s,w,h),scene=a.project(a.mesh(s),f);
    const env={s,f,texture:renderer.pattern(s.material)};
    return {pixels:scene.pixels,probe:renderer.sample(a.pick(scene,w/2,h/2),env)};
  };
  const t=c.find('projection');
  for(const v of [0,1]){
    const op=c.plan(t,v);
    const obs=c.inspect(t,v,{left:project({...op,distance:7}),right:project(op)});
    assert.equal(obs.pass,v===1);
  }
  const uv=project(c.plan(c.find('uv'),2)).probe;
  assert.ok(uv.uv.every(x=>Math.abs(x-.5)<1e-6));
  const l=c.find('light');
  for(let v=-90;v<=90;v+=5){
    const right=project(c.plan(l,v));
    assert.ok(Math.abs(right.probe.d-Math.cos(v*Math.PI/180))<.00001);
  }
});

test('Pointer-centred zoom keeps the image point under a moving pinch midpoint',()=>{
  const {anchoredZoom}=setup();
  const s={mag:2,dx:41,dy:-10},a={x:-20,y:45},b={x:7,y:81};
  for (const target of [0,.01,.33,2,7,16,99]) {
    const z=anchoredZoom(s,target,a,b);
    assert.equal(z.mag,Math.max(.01,Math.min(16,target)));
    const back=anchoredZoom(z,2,b,a);
    for (const axis of ['x','y']) {
      assert(Math.abs((b[axis]-z['d'+axis])/z.mag-(a[axis]-s['d'+axis])/s.mag)<1e-9);
      assert(Math.abs(back['d'+axis]-s['d'+axis])<1e-9);
    }
  }
  assert.equal(anchoredZoom({...s,max:32},64,a).mag,32);
  assert.equal(anchoredZoom(s,4,a).dx,102);
});

function zipWriter(){
  const app=read('app.js');
  return vm.runInNewContext(app.slice(app.indexOf('const crcTable = '))+'\nzipFiles',{Blob,TextEncoder});
}
test('ZIP headers reference the UTF-8 name, bytes, known CRC and directory offsets',async()=>{
  const zipFiles=zipWriter(),name='湖面.png',n=Buffer.byteLength(name);
  const raw=Buffer.from(await (await zipFiles([{file:new Blob(['123456789']),name}])).arrayBuffer());
  const ptr=30+n+9,end=raw.length-22;
  assert.equal(raw.readUInt32LE(0),0x04034b50);
  assert.equal(raw.readUInt16LE(6),2048);
  assert.equal(raw.readUInt32LE(14),0xcbf43926);
  assert.equal(raw.subarray(30,ptr).toString(),name+'123456789');
  assert.equal(raw.readUInt32LE(ptr),0x02014b50);
  assert.equal(raw.readUInt32LE(ptr+16),0xcbf43926);
  assert.equal(raw.readUInt32LE(end),0x06054b50);
  assert.equal(raw.readUInt32LE(end+16),ptr);
  assert.equal(raw.readUInt32LE(end+12),46+n);
  await assert.rejects(zipFiles([{file:new Blob(),name:'湖'.repeat(22000)}]),/文件名过长/);
  await assert.rejects(zipFiles([{file:{size:2**32},name}]),/压缩包过大/);
});
test('ZIP reads bounded slices, reports byte progress and stops before the next read',async()=>{
  const zipFiles=zipWriter(), reads=[],progress=[];
  class Measured extends Blob {
    slice(start,end){reads.push([start,end]);return super.slice(start,end);}
    arrayBuffer(){throw Error('Unexpected full copy');}
  }
  const block=256*1024, entries=[{name:'noise.png',file:new Measured([new Uint8Array(block*4)])}];
  await assert.rejects(zipFiles(entries,()=>progress.length===2,v=>progress.push(v)),/已取消/);
  assert.deepEqual(reads,[[0,block],[block,block*2]]);
  assert.deepEqual(progress,[.25,.5]);
  const finish=[];
  await zipFiles(entries,undefined,v=>finish.push(v));
  assert.deepEqual(finish,[.25,.5,.75,1]);
});

test('Each colour mode matches its channel formula at partial strengths, without changing source or alpha',()=>{
  class Plane {
    constructor(width,height){Object.assign(this,{width,height});}
    getContext(){return this;}
    getImageData(){return {data:this.data.slice()};}
    putImageData(image){this.data=image.data;}
  }
  const context=vm.createContext({OffscreenCanvas:Plane});
  for(const file of ['vision.js','graphics.js','engine.js'])vm.runInContext(read(file),context);
  const transform=vm.runInContext('transform',context),src=new Plane(257,1);
  const pixels=Uint8ClampedArray.from({length:257*4},(_,i)=>(i*103+(i>>2)*11)%256);
  src.data=pixels.slice();
  assert.equal(transform(src,{id:'adjust',bright:0,contrast:0,sat:0,temp:0,light:0,dark:0}).c,src);
  for(const method of ['invert','gray','sepia','swap'])for(const amount of [0,17,50,99,100]){
    const expected=pixels.slice();
    for(let i=0;i<expected.length;i+=4) {
      const [r,g,b]=pixels.subarray(i,i+3);
      const target={
        gray:Array(3).fill(Math.round(.299*r+.587*g+.114*b)),
        invert:[255-r,255-g,255-b],
        sepia:[.393*r+.769*g+.189*b,.349*r+.686*g+.168*b,.272*r+.534*g+.131*b],
        swap:[b,g,r]
      }[method];
      for(let j=0;j<3;j++)expected[i+j]+=(Math.min(255,target[j])-expected[i+j])*amount/100;
    }
    assert.deepEqual(transform(src,{id:'color',method,amount}).c.data,expected,method+' '+amount);
    assert.deepEqual(src.data,pixels);
  }
});
