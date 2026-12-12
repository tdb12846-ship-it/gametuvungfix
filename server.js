const express=require('express'),http=require('http'),fs=require('fs'),path=require('path');
const {Server}=require('socket.io');
const app=express(),srv=http.createServer(app),io=new Server(srv);
app.use(express.static(path.join(__dirname,'public')));
app.use('/sprites',express.static(path.join(__dirname,'sprites')));
app.get('/',(q,r)=>{const p=[path.join(__dirname,'public','index.html'),path.join(__dirname,'index.html')].find(fs.existsSync);p?r.sendFile(p):r.status(404).send('Thiếu file index.html')});
const DIR=path.join(__dirname,'data');
fs.mkdirSync(DIR,{recursive:true});
if(!fs.readdirSync(DIR).some(f=>/\.(txt|csv|tsv)$/i.test(f)))fs.writeFileSync(path.join(DIR,'tu-vung-mau.txt'),['chậm rãi = slowly','may mắn = fortunately','ở nước ngoài = abroad','ngay lập tức = immediately','thường xuyên = frequently','gần đây = recently','hoàn toàn = completely','cuối cùng = eventually','cẩn thận = carefully','chính xác = exactly','đặc biệt = especially','hiếm khi = rarely'].join('\n'));
// Đọc mọi file .txt/.csv/.tsv trong thư mục data/. Mỗi dòng: "tiếng Việt = English"
function load(){const out={};for(const f of fs.readdirSync(DIR)){
  if(!/\.(txt|csv|tsv)$/i.test(f))continue;const w=[];
  for(const l of fs.readFileSync(path.join(DIR,f),'utf8').replace(/^\uFEFF/,'').split(/\r?\n/)){
    const s=['=','\t','|',';',','].find(c=>l.includes(c));if(!s)continue;
    const i=l.indexOf(s),a=l.slice(0,i).trim(),b=l.slice(i+1).trim();if(a&&b)w.push([a,b]);}
  if(w.length>=4)out[f]=w;}return out}
let VOC=load();
const EVO_AT=5,EVO_BONUS=10; // đúng liên tiếp EVO_AT câu -> dạng 2, +EVO_BONUS sát thương vĩnh viễn
const R={},rnd=a=>a[Math.floor(Math.random()*a.length)];
const sh=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const clamp=(v,a,b,d)=>Math.max(a,Math.min(b,Math.round(+v)||d));
function bc(r){const files=Object.fromEntries(Object.entries(VOC).map(([k,v])=>[k,v.length]));
  r.p.forEach((p,i)=>io.to(p.id).emit('room',{code:r.code,cfg:r.cfg,files,state:r.state,me:i,rules:{evoAt:EVO_AT,evoBonus:EVO_BONUS},players:r.p.map(x=>({name:x.name,hp:x.hp,ch:x.ch,lv:x.lv,sk:x.sk}))}))}
const norm=x=>String(x||'').trim().toLowerCase().replace(/\s+/g,' ');
function build(r){const words=VOC[r.cfg.file];return sh(words).slice(0,r.cfg.n).map(w=>{
  const ans=w[0],used=new Set([ans]);let o=[ans];
  while(o.length<4&&used.size<words.length){const x=rnd(words)[0];if(!used.has(x)){used.add(x);o.push(x)}}
  o=sh(o);return{w:w[1],o,c:o.indexOf(ans)}})}
function next(r){r.idx++;r.ans=[null,null];const q=r.Q[r.idx];
  io.to(r.code).emit('q',{i:r.idx,n:r.Q.length,w:q.w,o:q.o,secs:r.cfg.secs});
  clearTimeout(r.t);r.t=setTimeout(()=>resolve(r),r.cfg.secs*1000+1000)}
function resolve(r){if(r.state!=='play'||r.busy)return;r.busy=true;clearTimeout(r.t);
  const q=r.Q[r.idx],sp=r.ans.map(a=>!!a&&norm(a.t)===norm(q.w)),mn=r.ans.map(a=>!!a&&a.k===q.c),ok=[sp[0]&&mn[0],sp[1]&&mn[1]];
  r.st=r.st||[0,0];let atk=-1,dmg=0,dbl=false,ult=false,cb=0;
  // chuỗi trả lời đúng liên tiếp (gõ đúng + chọn đúng nghĩa, không cần nhanh hơn) -> tiến hoá
  const evo=[false,false];
  r.p.forEach((p,i)=>{if(p.lv>=2)return;if(ok[i]){p.sk++;if(p.sk>=EVO_AT){p.lv=2;p.sk=0;evo[i]=true}}else p.sk=0});
  if(ok[0]||ok[1]){atk=ok[0]&&ok[1]?(r.ans[0].at<=r.ans[1].at?0:1):ok[0]?0:1;const o=1-atk,ao=r.ans[o];
    dbl=!ao||ao.k<0;r.st[atk]++;r.st[o]=0;cb=r.st[atk];if(cb>=3){ult=true;r.st[atk]=0}
    dmg=(r.cfg.dmg+(r.p[atk].lv>=2?EVO_BONUS:0))*(ult?3:1)*(dbl?2:1);r.p[o].hp=Math.max(0,r.p[o].hp-dmg)}else r.st=[0,0];
  const fatal=r.p.some(x=>x.hp<=0);
  io.to(r.code).emit('res',{c:q.c,w:q.w,sp,mn,ok,atk,ult,dbl,cb,fatal,dmg,hp:r.p.map(x=>x.hp),evo,lv:r.p.map(x=>x.lv),sk:r.p.map(x=>x.sk)});
  r.t=setTimeout(()=>{r.busy=false;
    if(r.p.some(x=>x.hp<=0)||r.idx+1>=r.Q.length)finish(r);else next(r)},(ult?11500:fatal?8500:5800)+evo.filter(Boolean).length*3600)}
function finish(r){r.state='end';const [a,b]=[r.p[0].hp,r.p[1].hp];
  io.to(r.code).emit('end',{w:a===b?-1:a>b?0:1,hp:[a,b]});bc(r)}
function join(s,r,name){s.join(r.code);s.rc=r.code;r.p.push({id:s.id,name:String(name||'Chiến binh').slice(0,14),hp:r.cfg.hp,ch:r.p.length%4,lv:1,sk:0});bc(r)}
io.on('connection',s=>{
  s.on('create',({name})=>{VOC=load();const files=Object.keys(VOC);
    if(!files.length)return s.emit('err','Chưa có file từ vựng nào trong thư mục data/');
    const code=Math.random().toString(36).slice(2,7);
    R[code]={code,p:[],state:'lobby',idx:-1,cfg:{n:20,secs:20,hp:100,dmg:20,dir:'vi',file:files[0]}};join(s,R[code],name)});
  s.on('join',({code,name})=>{const r=R[String(code).toLowerCase()];
    if(!r)return s.emit('err','Phòng không tồn tại hoặc đã đóng.');
    if(r.p.length>=2||r.state!=='lobby')return s.emit('err','Phòng đã đủ người hoặc đang thi đấu.');join(s,r,name)});
  s.on('cfg',c=>{const r=R[s.rc];if(!r||r.state!=='lobby'||r.p[0].id!==s.id)return;
    const f=VOC[c.file]?c.file:r.cfg.file;
    r.cfg={n:clamp(c.n,3,200,20),secs:clamp(c.secs,5,90,20),hp:clamp(c.hp,20,1000,100),dmg:clamp(c.dmg,5,200,20),dir:['vi','en','mix'].includes(c.dir)?c.dir:'vi',file:f};
    r.p.forEach(x=>x.hp=r.cfg.hp);bc(r)});
  s.on('pick',({ch})=>{const r=R[s.rc];if(!r||r.state!=='lobby')return;const p=r.p.find(x=>x.id===s.id);if(p){p.ch=clamp(ch,0,3,0);bc(r)}});
  s.on('start',()=>{const r=R[s.rc];if(!r||r.state!=='lobby'||r.p[0].id!==s.id||r.p.length<2)return;
    r.cfg.n=Math.min(r.cfg.n,VOC[r.cfg.file].length);r.Q=build(r);r.idx=-1;r.st=[0,0];r.busy=false;r.p.forEach(x=>{x.hp=r.cfg.hp;x.lv=1;x.sk=0});
    r.state='play';bc(r);next(r)});
  s.on('ans',({i,t,k})=>{const r=R[s.rc];if(!r||r.state!=='play'||i!==r.idx||r.busy)return;
    const pi=r.p.findIndex(x=>x.id===s.id);if(pi<0||r.ans[pi]!==null)return;
    r.ans[pi]={at:Date.now(),t:String(t||'').slice(0,40),k:Number.isInteger(k)&&k>=0&&k<4?k:-1};s.to(r.code).emit('got');if(r.ans[0]!==null&&r.ans[1]!==null)resolve(r)});
  s.on('again',()=>{const r=R[s.rc];if(!r||r.state!=='end'||r.p[0].id!==s.id)return;
    r.state='lobby';r.p.forEach(x=>{x.hp=r.cfg.hp;x.lv=1;x.sk=0});bc(r)});
  s.on('disconnect',()=>{const r=R[s.rc];if(!r)return;const i=r.p.findIndex(x=>x.id===s.id);if(i<0)return;r.p.splice(i,1);
    clearTimeout(r.t);
    if(!r.p.length){delete R[r.code];return}
    if(r.state==='play'){r.state='end';io.to(r.code).emit('end',{w:0,left:true,hp:[r.p[0].hp,0]})}
    else r.state='lobby';
    r.p[0].hp=r.cfg.hp;r.p[0].lv=1;r.p[0].sk=0;bc(r)});
});
srv.listen(process.env.PORT||3000,()=>console.log('Chạy tại http://localhost:'+(process.env.PORT||3000)));
