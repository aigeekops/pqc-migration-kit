const white = '#f2f6ff';
const dim = '#a9bbd2';
const faint = '#425976';
const blue = '#8cbaff';
const gold = '#ffbc7b';
const mint = '#71e5c5';
const violet = '#cbafff';
export const colors = [mint, blue, gold, violet];

function stroke(c, points, color, width = 2, dashed = false) {
  c.beginPath();
  c.setLineDash(dashed ? [4, 6] : []);
  c.strokeStyle = color; c.lineWidth = width;
  points.forEach(([x,y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  c.stroke(); c.setLineDash([]);
}

function box(c, x, y, w, h, color, fill = '#16273e', radius = 6) {
  c.beginPath(); c.roundRect(x, y, w, h, radius);
  c.fillStyle = fill; c.fill(); c.strokeStyle = color; c.lineWidth = 1.8; c.stroke();
}

function dot(c, x, y, r, color) {
  c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fill();
}

function label(c, text, x, y, color = white, size = 16, mono = false) {
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = color;
  c.font = '600 ' + size + 'px ' + (mono ? 'ui-monospace, Menlo, Consolas, ' : '') + '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  c.fillText(text, x, y);
}

function signal(c, x1, y1, x2, y2, progress, color) {
  stroke(c, [[x1,y1],[x2,y2]], faint, 1.4, true);
  const p = Math.min(1, Math.max(0, progress));
  const dx = x2 - x1, dy = y2 - y1;
  const x = x1 + dx*p, y = y1 + dy*p;
  stroke(c, [[x1,y1],[x,y]], color, 2.2);
  c.save(); c.shadowColor = color; c.shadowBlur = 10;
  dot(c, x, y, 3.8, color); c.restore();
}

function focus(c, x, y, phase, color) {
  const radius = 31 + 12 * phase;
  c.save(); c.strokeStyle = color; c.lineWidth = 1.5; c.globalAlpha = .32 * (1 - phase) + .12;
  c.beginPath(); c.arc(x, y, radius, 0, 2*Math.PI); c.stroke(); c.restore();
}

function device(c, kind, x, y, color) {
  c.save(); c.translate(x,y); c.strokeStyle=color; c.fillStyle='#15243a'; c.lineWidth=2.5;
  if (kind === 'browser') {
    box(c,-26,-21,52,41,color); stroke(c,[[-26,-10],[26,-10]],color,1.4);
    [-19,-13,-7].forEach(n=>dot(c,n,-16,1.3,color));
    stroke(c,[[-12,4],[-6,8],[-12,12]],color); stroke(c,[[-2,12],[10,12]],color);
  } else if (kind === 'server') {
    for (const row of [-18,1]) {
      box(c,-24,row,48,16,color); dot(c,-16,row+8,2.2,color); stroke(c,[[6,row+8],[17,row+8]],color);
    }
  } else if (kind === 'cert') {
    box(c,-17,-20,34,39,color); stroke(c,[[-10,-10],[10,-10]],color);
    stroke(c,[[-10,-4],[4,-4]],color,1.3);
    c.beginPath(); c.arc(4,8,5,0,2*Math.PI); c.stroke();
    stroke(c,[[1,13],[0,19],[4,17],[7,19],[6,13]],color,1.5);
  } else if (kind === 'trust') {
    c.beginPath(); c.moveTo(0,-23); c.lineTo(22,-14); c.lineTo(19,8);
    c.quadraticCurveTo(13,20,0,24); c.quadraticCurveTo(-13,20,-19,8); c.lineTo(-22,-14); c.closePath(); c.fill(); c.stroke();
    stroke(c,[[-9,1],[-2,8],[10,-7]],color,2.5);
  } else if (kind === 'bucket') {
    c.beginPath(); c.moveTo(-22,-13); c.lineTo(-17,15); c.bezierCurveTo(-14,25,14,25,17,15); c.lineTo(22,-13); c.fill(); c.stroke();
    c.beginPath(); c.ellipse(0,-13,22,7,0,0,2*Math.PI); c.fill(); c.stroke();
  } else if (kind === 'file') {
    c.beginPath(); c.moveTo(-16,-23); c.lineTo(5,-23); c.lineTo(17,-11); c.lineTo(17,22); c.lineTo(-16,22); c.closePath(); c.fill(); c.stroke();
    stroke(c,[[5,-23],[5,-11],[17,-11]],color); stroke(c,[[-9,2],[9,2]],color); stroke(c,[[-9,9],[4,9]],color);
  } else if (kind === 'key') {
    c.beginPath(); c.arc(-10,-6,9,0,2*Math.PI); c.fill(); c.stroke();
    stroke(c,[[-3,1],[13,17],[18,12],[13,7],[9,10]],color,2.8);
  } else if (kind === 'tx') {
    box(c,-21,-22,42,44,color); stroke(c,[[-13,-10],[13,-10]],color,2);
    stroke(c,[[-13,0],[3,0]],color,1.7); stroke(c,[[-13,9],[9,9]],color,1.7);
  }
  c.restore();
}

function handshake(c, w, step, p, option) {
  const retry = option === 1, accent = retry ? gold : mint;
  const a = w < 500 ? 50 : 65, b = w-a;
  device(c,'browser',a,103,blue); device(c,'server',b,103,mint);
  label(c,'探针',a,149); label(c,'网站',b,149);
  label(c,'ClientHello',w/2,48,blue,15,true);
  signal(c,a+24,69,b-24,69,step === 0 ? p : 1,blue);
  if (step > 0) {
    signal(c,b-24,132,a+24,132,step === 1 ? p : 1,accent);
    label(c,retry ? 'HelloRetryRequest' : 'ServerHello',w/2,155,accent,14,true);
  } else {
    stroke(c,[[b-24,132],[a+24,132]],faint,1.4,true);
    label(c,'等待服务端回复',w/2,155,dim,13);
  }
  if (step === 2) {
    focus(c,a,103,p,accent);
    label(c,retry ? '需补交该组的密钥材料' : '选中 X25519MLKEM768',w/2,194,accent,15);
  } else if (step === 0) focus(c,a,103,p,blue);
}

function identity(c,w,step,p) {
  const xs = [w*.15,w*.5,w*.85], cy=101;
  stroke(c,[[xs[0]+26,cy],[xs[2]-26,cy]],faint,1.6,true);
  if (step === 0) signal(c,xs[0]+26,cy,xs[1]-26,cy,p,blue);
  if (step === 1) signal(c,xs[0]+26,cy,xs[1]-26,cy,1,blue);
  if (step === 2) signal(c,xs[1]+26,cy,xs[2]-26,cy,p,blue);
  const active = step===0 ? 0 : step===1 ? 1 : 2;
  ['server','cert','trust'].forEach((kind,i)=>{focus(c,xs[i],cy,i===active?p:1,i===active?blue:faint);device(c,kind,xs[i],cy,i===active?blue:dim);});
  ['网站','叶证书','探针信任库'].forEach((v,i)=>label(c,v,xs[i],158,i===active?white:dim,15));
  label(c,['另建证书连接','公钥算法 · 签发算法','核对域名与证书链'][step],w/2,42,blue,16);
  if (step===2) label(c,'握手签名算法需另取证据',w/2,195,dim,13);
}

function storage(c,w,step,p) {
  const xs=[w*.16,w*.5,w*.84], cy=102;
  const activeX=xs[step], radius=w<500?44:56;
  box(c,activeX-radius,48,radius*2,110,'#977449','#253042',8);
  const scan=61+77*p;
  const light=c.createLinearGradient(activeX-radius,scan,activeX+radius,scan);
  light.addColorStop(0,'transparent'); light.addColorStop(.5,'#ffd49b'); light.addColorStop(1,'transparent');
  stroke(c,[[activeX-radius+2,scan],[activeX+radius-2,scan]],light,2);
  ['bucket','file','key'].forEach((kind,i)=>device(c,kind,xs[i],cy,i===step?gold:dim));
  ['桶默认设置','对象记录','密钥能力'].forEach((v,i)=>label(c,v,xs[i],178,i===step?gold:dim,15));
  label(c,['GetBucketEncryption','HeadObject','DescribeKey'][step],w/2,27,gold,15,true);
}

function bitcoin(c,w,step,p,option) {
  const start=w*.15, mid=w*.40, end=w*.74;
  device(c,'tx',start,102,violet); label(c,'区块 170',start,150,white,14);
  stroke(c,[[start+22,102],[mid,102]],violet,2);
  const names=['#0  ·  10 BTC','#1  ·  40 BTC'];
  [60,145].forEach((y,i)=>{
    const chosen=option===0||option===i+1, col=chosen?violet:faint;
    stroke(c,[[mid,102],[mid,y]],col,2);
    signal(c,mid,y,end-45,y,step===0?p:1,col);
    box(c,end-44,y-17,89,34,col,chosen?'#242b46':'#182236');
    label(c,step===0?names[i]:step===1?'P2PK':chosen?'已花费':'P2PK',end,y,chosen?white:dim,13,true);
    if (step===1 && chosen) { focus(c,end+58,y,p,col); device(c,'key',end+58,y,col); }
    if (step===2 && chosen) label(c,i===0?'区块 92,240':'区块 181',end,y+34,col,13);
  });
  if (step===2) label(c,'当前未花费输出  0',w/2,205,violet,15);
}

const scenes=[handshake,identity,storage,bitcoin];
export function drawLesson(canvas, chapter, step, phase, option = 0, renderWidth, pixelRatio = 1) {
  const c=canvas.getContext('2d');
  if (!c) return;
  const width=Math.max(1,renderWidth||canvas.clientWidth||640);
  const w=width<465?400:640, h=220;
  const pixelW=Math.round(width*pixelRatio),pixelH=Math.round(width*h/w*pixelRatio);
  if(canvas.width!==pixelW||canvas.height!==pixelH) {canvas.width=pixelW;canvas.height=pixelH;}
  c.setTransform(pixelW/w,0,0,pixelH/h,0,0); c.clearRect(0,0,w,h);
  c.lineJoin='round'; c.lineCap='round';
  scenes[chapter](c,w,step,Math.min(1,Math.max(0,phase)),option);
}
