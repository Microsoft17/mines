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
  const p=byToken(t);if(!p)return null;
  out.players=Object.values(S.players).map(p=>pub(p));
  out.me={id:p.id,name:p.name,balance:p.balance,
    game:p.game?{bet:p.game.bet,m:p.game.m,open:p.game.open,cur:r2(p.game.bet*mult(p.game.open.length,p.game.m)),mult:mult(p.game.open.length,p.game.m),next:mult(p.game.open.length+1,p.game.m)}:null,
    last:p.last||null};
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
