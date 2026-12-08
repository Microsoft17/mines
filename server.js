const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000;
const ADMIN_LOGIN=process.env.ADMIN_LOGIN||'admin',ADMIN_PASS=process.env.ADMIN_PASS||'admin';
const DB=path.join(__dirname,'data.json');
let S={players:{},feed:[]};
try{S=JSON.parse(fs.readFileSync(DB,'utf8'))}catch(e){}
let dirty=false;const save=()=>{dirty=true};
setInterval(()=>{if(dirty){dirty=false;fs.writeFile(DB,JSON.stringify(S),()=>{})}},3000);
const admins=new Set();
const PROMOS={RUSSELGEY:{bonus:5000}};
const r2=n=>Math.round(n*100)/100;
const mult=(k,m)=>{let x=.97;for(let i=0;i<k;i++)x*=(25-i)/(25-m-i);return x};
const byToken=t=>Object.values(S.players).find(p=>p.token===t);
function pSafe(p){const g=p.game,left=25-g.open.length,q=(25-g.m-g.open.length)/left,L=(p.luck||0)/100;return L>=0?q+(1-q)*L:q*(1+L)}
const pub=(p,full)=>({id:p.id,name:p.name,balance:p.balance,playing:!!p.game,curBet:p.game?p.game.bet:0,...(full?{luck:p.luck||0}:{})});
function snapshot(t){
  const out={feed:S.feed.slice(-20).reverse()};
  if(admins.has(t)){out.admin=true;out.players=Object.values(S.players).map(p=>pub(p,true));return out}
  const p=byToken(t);if(!p)return null;rcheck(p);
  out.players=Object.values(S.players).map(p=>pub(p));
  out.me={id:p.id,name:p.name,balance:p.balance,
    game:p.game?{bet:p.game.bet,m:p.game.m,open:p.game.open,cur:r2(p.game.bet*mult(p.game.open.length,p.game.m)),mult:mult(p.game.open.length,p.game.m),next:mult(p.game.open.length+1,p.game.m)}:null,
    last:p.last||null,...extra(p)};
  return out;
}
function finish(p,won){
  const g=p.game;let payout=0;
  if(won){payout=r2(g.bet*mult(g.open.length,g.m));p.balance=r2(p.balance+payout)}
  const mines=[];
  if(!won){const free=[...Array(25).keys()].filter(x=>!g.open.includes(x)&&x!==g.hit);
    free.sort(()=>Math.random()-.5);mines.push(g.hit,...free.slice(0,g.m-1))}
  p.last={bet:g.bet,m:g.m,open:g.open,mines,won,payout};
  S.feed.push({t:Date.now(),name:p.name,bet:g.bet,m:g.m,won,win:payout});
  if(S.feed.length>100)S.feed=S.feed.slice(-100);
  p.game=null;save();
}

// ===== доп. игры =====
const rnd=Math.random;
const feedAdd=(p,o)=>{S.feed.push({t:Date.now(),name:p.name,...o});if(S.feed.length>100)S.feed=S.feed.slice(-100)};
const rm=ms=>Math.exp(0.00007*ms);
function rpay(p,x,won){const r=p.rocket,payout=won?r2(r.bet*x):0;p.balance=r2(p.balance+payout);
  p.rlast={bet:r.bet,x:r2(x),c:r2(r.c),won,payout};feedAdd(p,{bet:r.bet,game:'🚀 x'+r2(x),won,win:payout});p.rocket=null;save()}
function rcheck(p){const r=p.rocket;if(!r)return;const m=rm(Date.now()-r.t0);
  if(r.auto>1&&r.auto<r.c&&m>=r.auto)rpay(p,r.auto,true);else if(m>=r.c)rpay(p,r.c,false)}
const PLW={low:[5,2.5,1.5,1.1,.9,.7,.5,.7,.9,1.1,1.5,2.5,5],med:[20,8,3,1.5,.8,.5,.3,.5,.8,1.5,3,8,20],high:[100,25,6,2,.5,.2,.1,.2,.5,2,6,25,100]};
const BIN=[1,12,66,220,495,792,924,792,495,220,66,12,1].map(x=>x/4096);
const PM={};for(const k in PLW){const ev=PLW[k].reduce((a,w,i)=>a+w*BIN[i],0),sc=.97/ev;PM[k]=PLW[k].map(w=>Math.round(w*sc*100)/100)}
const CI=[[.2,'🪨',.42],[.5,'🥉',.33],[1,'🎟',.15],[2,'🥈',.07],[5,'🥇',.02],[20,'💎',.0075],[100,'👑',.0025]];
const CSC=.96/CI.reduce((a,i)=>a+i[0]*i[2],0);
const CASE=CI.map(i=>({x:Math.round(i[0]*CSC*100)/100,e:i[1],w:i[2]}));
const bjv=c=>c===0?11:c<9?c+1:10;
function bjt(h){let t=0,a=0;for(const c of h){t+=bjv(c[0]);if(c[0]===0)a++}while(t>21&&a){t-=10;a--}return t}
const bjc=()=>[Math.floor(rnd()*13),Math.floor(rnd()*4)];
function bjend(p,res){const b=p.bj,k={bj:2.5,win:2,push:1,lose:0}[res],payout=r2(b.bet*k);p.balance=r2(p.balance+payout);
  p.blast={bet:b.bet,pl:b.pl,de:b.de,plT:bjt(b.pl),deT:bjt(b.de),res,payout};
  feedAdd(p,{bet:b.bet,game:'🃏 Блэкджек',won:payout>=b.bet,win:payout});p.bj=null;save()}
function bdealer(p){const b=p.bj;while(bjt(b.de)<17)b.de.push(bjc());const pt=bjt(b.pl),dt=bjt(b.de);bjend(p,dt>21||pt>dt?'win':pt===dt?'push':'lose')}
const LAD={doors:{q:2/3,max:10,n:'🚪 Особняк'},cow:{q:.8,max:12,n:'🐄 Коровка'}};
const lm=(k,s)=>r2(.97/Math.pow(LAD[k].q,s));
function lend(p,won,trap){const l=p.lad,payout=won?r2(l.bet*lm(l.kind,l.step)):0;p.balance=r2(p.balance+payout);
  p.llast={kind:l.kind,bet:l.bet,step:l.step,won,payout,trap};feedAdd(p,{bet:l.bet,game:LAD[l.kind].n+' x'+lm(l.kind,l.step),won,win:payout});p.lad=null;save()}
function extra(p){const o={plm:PM,cases:CASE};
  if(p.rocket)o.rocket={bet:p.rocket.bet,auto:p.rocket.auto,el:Date.now()-p.rocket.t0};
  o.rlast=p.rlast||null;
  if(p.bj){const b=p.bj;o.bj={bet:b.bet,pl:b.pl,de:[b.de[0]],plT:bjt(b.pl),dbl:b.pl.length===2&&p.balance>=b.bet}}
  o.blast=p.blast||null;
  if(p.lad){const l=p.lad,L=LAD[l.kind];o.lad={kind:l.kind,bet:l.bet,step:l.step,max:L.max,mult:lm(l.kind,l.step),next:lm(l.kind,l.step+1)}}
  o.llast=p.llast||null;return o}
function api(name,b){
  const t=b.token;
  if(name==='join'){
    const n=String(b.name||'').trim().slice(0,20);if(!n)return{err:'Введите ник'};
    let p=Object.values(S.players).find(x=>x.name.toLowerCase()===n.toLowerCase());
    if(p&&b.token&&p.token===b.token)return{token:p.token};
    if(p)return{err:'Ник занят'};
    const id=crypto.randomBytes(4).toString('hex'),token=crypto.randomBytes(16).toString('hex');
    S.players[id]={id,token,name:n,balance:10000,luck:0,game:null,last:null};save();
    return{token};
  }
  if(name==='admin'){
    if(b.login===ADMIN_LOGIN&&b.pass===ADMIN_PASS){const tk=crypto.randomBytes(16).toString('hex');admins.add(tk);return{token:tk}}
    return{err:'Неверный логин или пароль'};
  }
  if(name==='state'){const s=snapshot(t);return s||{err:'auth'}}
  if(admins.has(t)){
    const p=S.players[b.id];
    if(name==='adjust'&&p){p.balance=Math.max(0,r2(p.balance+(+b.delta||0)));save()}
    else if(name==='setbal'&&p){p.balance=Math.max(0,r2(+b.balance||0));save()}
    else if(name==='luck'&&p){p.luck=Math.max(-50,Math.min(50,Math.round(+b.luck||0)));save()}
    else if(name==='addpromo'){S.promos=S.promos||{};const c=String(b.code||'').trim().toUpperCase();if(c&&+b.amount>0){S.promos[c]={bonus:+b.amount};save()}}
    else if(name==='delete'&&p){delete S.players[b.id];save()}
    return snapshot(t);
  }
  const p=byToken(t);if(!p)return{err:'auth'};
  if(name==='promo'){
    const code=String(b.code||'').trim().toUpperCase(),pr=(S.promos||{})[code]||PROMOS[code];
    if(!pr)return{err:'Промокод не найден'};
    p.used=p.used||[];if(p.used.includes(code))return{err:'Промокод уже использован'};
    p.used.push(code);p.balance=r2(p.balance+pr.bonus);save();
    return{...snapshot(t),note:'🎁 Промокод активирован: +'+pr.bonus+' ₽'};
  }
  const chk=()=>{const bet=Math.floor(+b.bet);return !(bet>=1)?'Введите ставку':bet>p.balance?'Недостаточно средств':null};
  if(name==='rstart'){const e=chk();if(e)return{err:e};if(p.rocket)return{err:'Ракета уже летит'};
    const bet=Math.floor(+b.bet),L=(p.luck||0)/100;let U=rnd();U=L>=0?U+(1-U)*L*.6:U*(1+L*.6);
    const c=Math.max(1,Math.floor(97/(1-U))/100);
    p.balance=r2(p.balance-bet);p.rocket={bet,auto:+b.auto>1?+b.auto:0,c,t0:Date.now()};p.rlast=null;save();return snapshot(t)}
  if(name==='rcash'){rcheck(p);if(p.rocket)rpay(p,rm(Date.now()-p.rocket.t0),true);return snapshot(t)}
  if(name==='drop'){const e=chk();if(e)return{err:e};const risk=PM[b.risk]?b.risk:'med',bet=Math.floor(+b.bet);
    const roll=()=>{const path=Array.from({length:12},()=>rnd()<.5?1:0);return{path,slot:path.reduce((a,x)=>a+x,0)}};
    let r=roll();const L=(p.luck||0)/100,m0=PM[risk][r.slot];
    if((L>0&&m0<1&&rnd()<L)||(L<0&&m0>=1&&rnd()<-L))r=roll();
    const mult=PM[risk][r.slot],payout=r2(bet*mult);p.balance=r2(p.balance-bet+payout);
    feedAdd(p,{bet,game:'🔻 Plinko x'+mult,won:payout>=bet,win:payout});save();
    return{...snapshot(t),pl:{path:r.path,slot:r.slot,mult,payout,bet}}}
  if(name==='copen'){const e=chk();if(e)return{err:e};const bet=Math.floor(+b.bet);
    const pick=()=>{let u=rnd();for(const i of CASE){if(u<i.w)return i;u-=i.w}return CASE[CASE.length-1]};
    let it=pick();const L=(p.luck||0)/100;
    if((L>0&&it.x<1&&rnd()<L)||(L<0&&it.x>=1&&rnd()<-L))it=pick();
    const payout=r2(bet*it.x);p.balance=r2(p.balance-bet+payout);
    feedAdd(p,{bet,game:'🎁 Кейс '+it.e+' x'+it.x,won:payout>=bet,win:payout});save();
    return{...snapshot(t),cs:{x:it.x,e:it.e,payout,bet}}}
  if(name==='bstart'){const e=chk();if(e)return{err:e};if(p.bj)return{err:'Раздача уже идёт'};
    const bet=Math.floor(+b.bet);p.balance=r2(p.balance-bet);p.blast=null;
    p.bj={bet,pl:[bjc(),bjc()],de:[bjc(),bjc()]};const pt=bjt(p.bj.pl),dt=bjt(p.bj.de);
    if(pt===21||dt===21)bjend(p,pt===21&&dt===21?'push':pt===21?'bj':'lose');else save();return snapshot(t)}
  if(name==='bhit'||name==='bstand'||name==='bdouble'){if(!p.bj)return{err:'Нет раздачи'};const bj=p.bj;
    if(name==='bstand')bdealer(p);
    else if(name==='bhit'){bj.pl.push(bjc());const v=bjt(bj.pl);if(v>21)bjend(p,'lose');else if(v===21)bdealer(p);else save()}
    else{if(bj.pl.length!==2||p.balance<bj.bet)return{err:'Дубль недоступен'};p.balance=r2(p.balance-bj.bet);bj.bet*=2;bj.pl.push(bjc());
      if(bjt(bj.pl)>21)bjend(p,'lose');else bdealer(p)}
    return snapshot(t)}
  if(name==='lstart'){const e=chk();if(e)return{err:e};if(p.lad)return{err:'Игра уже идёт'};if(!LAD[b.kind])return{err:'?'};
    const bet=Math.floor(+b.bet);p.balance=r2(p.balance-bet);p.lad={kind:b.kind,bet,step:0};p.llast=null;save();return snapshot(t)}
  if(name==='lstep'){if(!p.lad)return{err:'Нет игры'};const L=LAD[p.lad.kind],q=(()=>{const Lk=(p.luck||0)/100;return Lk>=0?L.q+(1-L.q)*Lk:L.q*(1+Lk)})();
    if(rnd()<q){p.lad.step++;if(p.lad.step>=L.max)lend(p,true);else save()}else lend(p,false,Math.floor(+b.i)||0);
    return snapshot(t)}
  if(name==='lcash'){if(p.lad&&p.lad.step>0)lend(p,true);return snapshot(t)}
  if(name==='upgrade'){
    if(p.game)return{err:'Сначала закончите игру'};
    const bet=Math.floor(+b.bet),x=+b.x;
    if(![1.5,2,3,5,10].includes(x))return{err:'Неверный множитель'};
    if(!(bet>=1))return{err:'Введите ставку'};
    if(bet>p.balance)return{err:'Недостаточно средств'};
    const base=0.97/x,L=(p.luck||0)/100,ch=L>=0?base+(1-base)*L:base*(1+L);
    const win=Math.random()<ch,pos=win?Math.random()*base:base+Math.random()*(1-base);
    const payout=win?r2(bet*x):0;p.balance=r2(p.balance-bet+payout);
    S.feed.push({t:Date.now(),name:p.name,bet,up:x,won:win,win:payout});
    if(S.feed.length>100)S.feed=S.feed.slice(-100);save();
    return{...snapshot(t),up:{win,pos,x,bet,payout}};
  }
  if(name==='start'){
    if(p.game)return{err:'Игра уже идёт'};
    const bet=Math.floor(+b.bet),m=Math.floor(+b.mines);
    if(!(bet>=1))return{err:'Введите ставку'};
    if(!(m>=1&&m<=24))return{err:'Мин от 1 до 24'};
    if(bet>p.balance)return{err:'Недостаточно средств'};
    p.balance=r2(p.balance-bet);p.game={bet,m,open:[]};p.last=null;save();
    return snapshot(t);
  }
  if(!p.game)return{err:'Нет активной игры',...snapshot(t)};
  if(name==='pick'){
    const i=Math.floor(+b.i);
    if(!(i>=0&&i<25)||p.game.open.includes(i))return snapshot(t);
    if(Math.random()<pSafe(p)){p.game.open.push(i);if(p.game.open.length===25-p.game.m)finish(p,true);else save()}
    else{p.game.hit=i;finish(p,false)}
    return snapshot(t);
  }
  if(name==='cash'){if(p.game.open.length)finish(p,true);return snapshot(t)}
  return{err:'?'};
}
http.createServer((req,res)=>{
  if(req.method==='GET'){
    fs.readFile(path.join(__dirname,'index.html'),(e,d)=>{res.writeHead(e?404:200,{'Content-Type':'text/html; charset=utf-8'});res.end(d||'not found')});return;
  }
  let body='';req.on('data',c=>{body+=c;if(body.length>1e4)req.destroy()});
  req.on('end',()=>{
    let out;try{out=api(req.url.replace('/api/',''),JSON.parse(body||'{}'))}catch(e){out={err:'server error'}}
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(out));
  });
}).listen(PORT,()=>console.log('Mines on :'+PORT));
