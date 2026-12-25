"use strict";

// A lesson has one controlled variable. Everything else (input, operation
// settings and probe) is reproducible, including after a page reload.
const courses=(()=>{
  const tracks=[
    ['像素与色彩','color','从一个颜色读懂整幅图'],
    ['滤波与频率','frequency','从周围的像素找到规律'],
    ['计算机视觉','houghCircle','把形状变成可以测量的数据'],
    ['二维图形学','perspective','观察像素在画面中怎样移动'],
    ['三维渲染','emboss','从相机到屏幕上的光与影']
  ];
  const entries=[];
  function add(id,title,tag,tool,source,parameter,control,start,focus,
    goal,hint,formula,reason,question,answers,correct,explain,related){
    const index=entries.length;
    const group=Math.floor(index/3);
    const options=Array.isArray(control)?control:null;
    const {min,max,step,unit}=options?{min:0,max:options.length-1,step:1,unit:''}:control;
    entries.push({id,index,group,title,tag,tool,source,parameter,options,start,focus,min,max,step,unit,
      goal,hint,formula,reason,question,answers,correct,explain,related});
  }
  const range=(min,max,unit='',step=1)=>({min,max,unit,step});
  add('gray','让落日变成灰色','灰度与通道','color','dusk','灰度混合强度',range(0,100,'%'),25,[198,62],
    '把太阳变成中性灰，让取样点的 R、G、B 完全相等。','观察红蓝两通道的差值。强度越高，它们越接近。',
    'Y = round(0.299R + 0.587G + 0.114B)','强度决定原色与灰度值的混合比例。取样点原色是 (220, 80, 40)，按权重换算后得到 117。',
    '同样增加 10 个单位，哪个通道对灰度影响最大？',['红色 R','绿色 G','蓝色 B'],1,
    '绿色的权重是 0.587。增加 10 时，取整前的灰度增加 5.87。',['threshold','blend']);
  add('threshold','只留下最亮的两格','阈值分割','threshold','bands','灰度阈值',range(0,255),100,[208,100],
    '让八格灰阶中恰好两格变白，白色面积占 25%。','八格的亮度从 16 起，每格增加 32。注意等于阈值时的处理。',
    'Y > T → 255，Y ≤ T → 0','每个像素独立判断。横向八格等宽，保留两格就保留了四分之一的面积。',
    '灰度与阈值恰好都是 176 时，输出是什么？',['黑色 0','灰色 176','白色 255'],0,
    '分割使用严格大于。灰度与阈值相等时落在黑色一侧。',['gray','connect']);
  add('blend','给山谷罩一层渐变','透明度与合成','blend','dusk','叠加图不透明度',range(0,100,'%'),15,[198,62],
    '使底图和冷暖渐变各贡献一半颜色，太阳的绿色通道达到 103。','底图绿色是 80，此处渐变约为 127。试着把两者的权重调成相同。',
    'C = (1 − α) × 底色 + α × 上层色','在不透明底图上使用正常混合、不使用蒙版。本例的 α 等于叠加图不透明度，最终取最接近的通道整数。',
    '若叠加图不透明度为 0%，结果如何？',['只剩渐变','全部变黑','保留底图'],2,
    'α 为 0 时，上层颜色的系数为 0，底图的系数为 1。',['gray','light']);

  add('kernel','一个亮点会扩散多远','高斯卷积','kernel','impulse','3 × 3 卷积核',['恒等','均值','高斯'],0,[8,5],
    '中央孤立亮点的灰度为 240。让它降至 60，并让相邻像素亮起来。','比较各个核的中央权重与除数。邻域里只有中心非零。',
    '输出 = Σ(邻域灰度 × 权重) / 除数','恒等核只取中心。均值核的中心权重为 1/9，高斯核为 4/16。越靠近中心，后者分配的权重越大。',
    '高斯核中紧邻中心的正上方权重是 2/16，它接收到多少亮度？',['15','30','60'],1,
    '只有一个非零输入，240 × 2 / 16 = 30。',['edge','frequency']);
  add('edge','一条边为什么消失了','Sobel 梯度','edge','edge','响应阈值',range(0,255),110,[159,104],
    '找到让弱边刚刚消失的最小整数阈值，同时保留右侧强边。','先观察 192 时的弱边，再把阈值增加 1。Sobel 的通过条件与灰度分割不同。',
    'G = √(Gx² + Gy²)，G ≥ T 时保留','中间竖边两侧的灰度相差 48。Sobel 的横向权重和为 4，纵向变化为 0，因此响应为 192。',
    '若整片区域的灰度都是 200，中心的 Sobel 响应是多少？',['0','200','255'],0,
    '左右和上下使用相反权重，恒定区域的响应相互抵消。',['kernel','circle']);
  add('frequency','滤掉细纹，留下粗纹','傅里叶低通','frequency','stripes','截止频率',range(1,100,'%'),70,[0,0],
    '消除细横纹，保留粗竖纹。让纵向差为 0、横向差为 120。','粗纹的频率是单轴奈奎斯特频率的 6.25%，细纹是 50%。把截止值放在两者之间。',
    '低通保留 D ≤ D₀ 的频率分量','竖纹每 32 像素重复，横纹每 4 像素重复。比较 (0,0) 和 (0,2) 可检测细纹，比较 (0,0) 和 (16,0) 可检测粗纹。',
    '把截止频率降到 1% 后，剩下的主要成分是什么？',['细横纹','粗竖纹','平均亮度'],2,
    '直流分量位于零频，代表平均亮度。两组条纹的频率都超过 1%。',['kernel','edge']);

  add('connect','对角相接算几个物体','连通域','components','vision','邻接规则',['八连通','四连通'],0,[57,203],
    '将左下角相接的两个方块分开，使有效区域计数变为 6。','两块只在角上相接。最小面积固定为 20 px²，小噪点不会计入。',
    '四连通看上、下、左、右，八连通再看四个对角','改变的是相邻像素能否归为同一区域。颜色用于区分标签，与面积无关。',
    '从八连通切到四连通后，本图有效前景总面积如何变化？',['增加','不变','减少'],1,
    '两个方块都超过面积门槛。标签分开了，前景像素仍然相同。',['threshold','holes']);
  add('holes','沿着矩形寻找孔洞','轮廓追踪','contours','vision','提取范围',['全部轮廓','仅外轮廓','仅孔洞'],0,[299,84],
    '只保留矩形内部那一条封闭的孔洞轮廓。','留意右上方方框。外边缘包围前景，内边缘包围背景。',
    '周长 = 沿像素单元边界走过的总长度','内孔是 47 × 53 的矩形，按像素单元的边界计算，周长为 2 × (47 + 53) = 200。',
    '把这个孔洞完全填白，外框不变，孔洞数变为多少？',['0','1','2'],0,
    '白色是前景，填满内部后不再有被包围的背景区域。',['connect','circle']);
  add('circle','只检测较大的圆','霍夫圆检测','houghCircle','vision','最小半径',['10 px','35 px','45 px','55 px'],0,[190,81],
    '排除半径 39 的小圆，仅保留半径约 51 的大圆。','最小半径须大于 39，同时不能超过大圆半径。最大半径固定为 120。',
    '(x − a)² + (y − b)² = r²','边缘点向可能的圆心投票。筛选候选半径后，再根据圆周上实际边缘的覆盖情况判断。',
    '若最小半径设为 55 px，会发生什么？',['两个圆都保留','只保留小圆','两个圆都被排除'],2,
    '两圆半径都小于 55。收窄搜索范围也可能排除真实目标。',['edge','holes']);

  add('resize','放大后，中间像素从哪来','插值与重采样','resize','tiles','插值算法',['最近邻','双线性','双三次'],0,[3,2],
    '将 4 × 3 小图放大到 7 × 5，让正中心像素的灰度为 55。','输出中心对应输入中间行的第 2 和第 3 格之间。它们的灰度为 20、90。',
    'x = (x′ + 0.5) × 输入宽 / 输出宽 − 0.5','横向落在 1.5，纵向恰好在第 2 行。双线性插值在这里退化为两点线性插值。',
    '为什么最近邻会得到 90？',['取了两个点的平均','等距时取右侧的点','提高了对比度'],1,
    '本实现的最近邻在正中间取右侧像素。双三次还会考虑更远的邻点。',['affine','uv']);
  add('affine','旋转与错切能交换吗','仿射矩阵','affine','dusk','变换顺序',['先错切再旋转','先旋转再错切'],0,null,
    '把输入点 (240, 104) 移到横坐标约 232 的位置。','该点与中心处于同一水平线。先旋转会产生纵向偏移，再错切才会增加横向位移。',
    '先旋转再错切时，p′ = K × R × p','变换以图像中心为原点，先等比缩小至 80%。旋转 45° 后，水平错切量等于当前纵向位移的 60%。',
    '用列向量表示时，最先执行的变换写在哪边？',['最右边，靠近向量','最左边','顺序任意'],0,
    '矩阵乘法按结合律执行。变换依次作用到列向量，右侧的矩阵先作用。',['resize','projection']);
  add('rectify','把斜拍的纸张摆正','透视校正','perspective','sheet','左上角 X 坐标',range(30,260,'‰',5),220,null,
    '只调整左上角的横坐标，将实际纸角到校正图左上角的投影误差降至 1 px 以内。','其余三个点已对齐。向左移动左上角，留意方格与深色背景的边界。',
    '(u, v, w) = H × (x, y, 1)，输出为 (u/w, v/w)','四组对应点决定平面投影。这里用千分比记下四角，输出固定为 420 × 300。读数计算真实纸角与目标原点的距离。',
    '为什么最后需要除以 w？',['改变图片亮度','增加分辨率','从齐次坐标回到平面坐标'],2,
    '透视变换的 w 随位置改变，除以它才能得到实际的平面位置。',['affine','projection']);

  add('projection','相机拉远，尺寸能不变吗','透视与正交','3d','cube','投影方式',['透视投影','正交投影'],0,null,
    '将相机从距离 7 拉到 10，找到让立方体正面宽度保持不变的投影。','观察前后两幅图的尺寸。正交投影的视野高度固定，不随距离改变。',
    '透视投影中 w = −z，正交投影中 w = 1','左侧始终使用距离 7，右侧为距离 10。两边保持相同的投影方式。测量两角投影之间的水平距离。',
    '正交投影下，如何让模型在画面中变大？',['增加相机距离','减小视野高度','增大视野高度'],1,
    '缩小视野高度，相同的物体会占据更多像素。',['rectify','uv']);
  add('uv','读懂表面的纹理坐标','UV 映射','3d','cube','显示内容',['着色','法线','UV','深度'],0,[180,120],
    '找到记录纹理位置的视图，让正面中心的 RGB 约为 (128, 128, 64)。','寻找红色向右增加、绿色向下增加的视图。蓝色保持为 0.25。',
    'RGB = 255 × (U, V, 0.25)','纹理坐标从左上角开始。U、V 各在 0 至 1 之间变化，乘以 255 后可作为颜色显示。',
    '在同一表面向下移动，哪个通道随 V 增加？',['绿色','红色','蓝色'],0,
    '本实验把 U 写入红通道，V 写入绿通道。蓝通道只作固定底色。',['resize','light']);
  add('light','让光沿着球面移动','漫反射光照','3d','ball','光源方位角',range(-90,90,'°',5),70,[180,120],
    '让平行光正对球体中心，使中心的漫反射系数大于 0.999。','相机正对球体。把光源从侧面转到相机方向，观察明暗分界如何移动。',
    '漫反射系数 = max(0, N · L)','N 是单位表面法线，L 是指向光源的单位方向。两者同向时点积最大。本实验关闭了高光，固定环境光和光源强度。',
    '若光源与表面法线垂直，漫反射系数是多少？',['1','0.5','0'],2,
    '两个单位向量夹角为 90° 时点积为 0，其他光照分量仍可能让表面可见。',['uv','blend']);

  const find=id=>entries.find(t=>t.id===id);
  const label=(t,v)=>t.options?t.options[v]:v+t.unit;
  const valid=(t,v)=>Number.isInteger(v)&&v>=t.min&&v<=t.max&&(v-t.min)%t.step===0;
  function plan(t,v){
    if(!valid(t,v))throw Error('课程参数超出了范围。');
    if(t.tool==='3d'){
      const s={...space3D.defaults(),shape:t.id==='light'?'sphere':'cube',rx:0,ry:0,rz:0,
        yaw:0,pitch:0,grid:false,material:'coral',lightPitch:0,gloss:0,power:.8,ambient:.16};
      if(t.id==='projection')Object.assign(s,{distance:10,projection:v?'ortho':'perspective',material:'checker',ry:-18,pitch:14});
      if(t.id==='uv')Object.assign(s,{pass:['lit','normal','uv','depth'][v],material:'checker'});
      if(t.id==='light')s.lightYaw=v;
      return s;
    }
    if(t.id==='kernel')return presetKernel(['identity','mean','soft'][v]);
    const p=makeOp(t.tool);
    const fields={
      gray:{amount:v},threshold:{threshold:v},blend:{opacity:v},
      edge:{threshold:v,gain:100},frequency:{method:'ideal',cutoff:v},
      connect:{connect:v?'four':'eight'},holes:{scope:['all','outer','holes'][v]},
      circle:{minRadius:[10,35,45,55][v]},
      resize:{method:['nearest','linear','cubic'][v],mode:'px',width:7,height:5,lock:false},
      affine:{skew:60,angle:45,order:v?'rotateFirst':'shearFirst'},
      rectify:{x0:v,mode:'px',width:420,height:300}
    };
    return Object.assign(p,fields[t.id]);
  }
  const round=(x,n=2)=>Number(x.toFixed(n));
  const report=(pass,metrics,guide)=>({pass,metrics,guide:pass?'实验目标已达成。再回答一道题，看看能否解释这个结果。':guide});
  // Never score a task from the value of the input control alone. Read back
  // the output pixels, geometry or measured components of the actual run.
  function inspect(t,v,{image,info={},left,right}){
    const cell=(x,y)=>Array.from(image.data.slice((y*image.width+x)*4,(y*image.width+x)*4+3));
    const red=(x,y)=>cell(x,y)[0];
    const rgb=t.focus?cell(...t.focus):null;
    const cv=info.cv;
    switch(t.id){
      case 'gray':{
        const delta=Math.max(...rgb)-Math.min(...rgb);
        return report(delta===0&&rgb[0]===117,[['太阳 RGB',rgb.join(' / ')],['通道最大差',delta]],'仍有色差。继续增大混合强度，直到三个值相等。');
      }
      case 'threshold':{
        let n=0;
        for(let i=0;i<image.data.length;i+=4)if(image.data[i]===255)n++;
        const pct=n*100/(image.width*image.height);
        return report(pct===25,[['白色占比',pct+'%'],['白色格数',pct*8/100+' / 8']],pct>25?'白色太多。提高阈值，让较暗的格子变黑。':'白色太少。降低阈值，让更多格子通过。');
      }
      case 'blend':return report(rgb[1]===103&&v===50,[['绿色通道',rgb[1]],['底图权重',100-v+'%']],v>50?'底图贡献不足一半，减小叠加图不透明度。':'底图还占多数，增大叠加图不透明度。');
      case 'kernel':return report(rgb[0]===60&&red(8,4)===30,[['中心灰度',rgb[0]],['正上方灰度',red(8,4)]],rgb[0]===240?'周围没有收到亮度，试试平滑核。':'所有格子的权重相等。找一个中心权重更高的平滑核。');
      case 'edge':{
        const strong=red(239,104),weak=red(159,104);
        return report(!weak&&strong>0&&v===193,[['弱边响应',weak],['强边响应',strong]],weak?'弱边仍在。超过它的响应才能让它消失。':'弱边已消失，试着把阈值降低到刚好消失的整数。');
      }
      case 'frequency':{
        const x=Math.abs(red(0,0)-red(16,0)),y=Math.abs(red(0,0)-red(0,2));
        return report(x===120&&y===0,[['横向差',x],['纵向差',y]],y?'细纹仍在。降低截止频率。':'粗纹也消失了。稍微提高截止频率。');
      }
      case 'connect':return report(cv.stats.count===6,[['有效区域',cv.stats.count+' 个'],['总面积',cv.stats.total+' px²']],'两个方块仍被视为一体。去掉对角方向的邻接。');
      case 'holes':return report(cv.items.length===1&&cv.items[0].hole&&cv.items[0].perimeter===200,
        [['选中轮廓',cv.items.length+' 条'],['选中总长',cv.items.reduce((n,i)=>n+i.perimeter,0)+' px']],'现在还保留了外轮廓。尝试只追踪被前景包围的背景。');
      case 'circle':return report(cv.items.length===1&&Math.abs(cv.items[0].radius-51)<=1,
        [['检测数量',cv.items.length+' 个'],['半径',cv.items.map(i=>round(i.radius,1)).join('、')||'无']],cv.items.length?'小圆仍然满足条件，增大最小半径。':'两个圆都被排除了。把下限调到两个半径之间。');
      case 'resize':return report(rgb[0]===55,[['中心灰度',rgb[0]],['输出尺寸',image.width+' × '+image.height]],rgb[0]>55?'结果只取了右边一格。试试让两格各占一半。':'更远的邻点也参与了计算。试试只在相邻两点间插值。');
      case 'affine':{
        const [x,y]=graphics.project(info.geometry.forward,240,104);
        return report(Math.abs(x-232)<1,[['横坐标',round(x)+' px'],['纵坐标',round(y)+' px']],'错切还没有改变水平位置。试试先把该点旋转到中心线下方。');
      }
      case 'rectify':{
        const p=graphics.project(info.geometry.forward,540*.11,400*.12),error=Math.hypot(...p);
        return report(error<=1,[['角点误差',round(error)+' px'],['校正图',image.width+' × '+image.height]],p[0]<0?'取样角点过于靠右，降低 X。':'取样角点过于靠左，增大 X。');
      }
      case 'projection':{
        const width=f=>Math.abs(f.pixels[1][0]-f.pixels[0][0]);
        const x=width(left),y=width(right);
        return report(Math.abs(x-y)<.01,[['距离 7',round(x,1)+' px'],['距离 10',round(y,1)+' px']],'立方体随距离缩小了。试试让投影不依赖深度。');
      }
      case 'uv':return report(rgb.every((x,i)=>Math.abs(x-[128,128,64][i])<=2),[['中心 RGB',rgb.join(' / ')],['蓝通道',rgb[2]]],'寻找左上偏暗、右下偏黄的视图。');
      case 'light':{
        const d=right.probe.d;
        return report(d>.999,[['漫反射系数',round(d,5)],['中心红色',rgb[0]]],'让光源方向继续靠近相机，点积会逐渐接近 1。');
      }
    }
  }
  const fresh=()=>({version:1,last:null,items:{}});
  const start=t=>({value:t.start,verified:false,answer:null,done:false,note:'',saved:null});
  function restore(raw){
    const state=fresh();
    if(!raw||raw.length>140000)return state;
    let input;
    try{input=JSON.parse(raw)}catch{return state}
    if(input?.version!==1||!input.items||typeof input.items!=='object')return state;
    if(find(input.last))state.last=input.last;
    for(const t of entries){
      const row=input.items[t.id];
      if(!row||!valid(t,row.value))continue;
      const r=start(t);
      r.value=row.value;
      r.note=typeof row.note==='string'?row.note.slice(0,800):'';
      r.verified=row.verified===true;
      if(r.verified&&Number.isInteger(row.answer)&&t.answers[row.answer])r.answer=row.answer;
      if(row.done===true&&valid(t,row.saved)){
        r.done=true;r.saved=row.saved;
      }
      if(r.answer===t.correct&&(!r.done||r.saved!==r.value))r.answer=null;
      state.items[t.id]=r;
    }
    return state;
  }
  function edit(t,r,v){
    if(!valid(t,v))return;
    r.value=v;r.verified=false;r.answer=null;
  }
  function verify(t,r,value,observation){
    if(value!==r.value||!observation?.pass)return false;
    r.verified=true;return true;
  }
  function answer(t,r,i){
    if(!r.verified||!Number.isInteger(i)||!t.answers[i])return false;
    r.answer=i;
    if(i!==t.correct)return false;
    r.done=true;r.saved=r.value;return true;
  }
  function progress(state,group){
    const list=entries.filter(t=>group==null||t.group===group);
    const completed=list.filter(t=>state.items[t.id]?.done).length;
    return {completed,total:list.length,percent:Math.round(100*completed/list.length)};
  }
  function next(state,after){
    const i=(after?.index??-1)+1;
    return entries.slice(i).concat(entries.slice(0,i)).find(t=>!state.items[t.id]?.done);
  }
  return {tracks,entries,find,label,valid,plan,inspect,fresh,start,restore,edit,verify,answer,progress,next};
})();
