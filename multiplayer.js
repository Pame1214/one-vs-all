'use strict';
const $=id=>document.getElementById(id), canvas=$('arena'), ctx=canvas.getContext('2d');
let pc,channel,role,connected=false,remote=null,local={x:.3,y:.5},keys={},pointer=null,last=performance.now(),lastSend=0;
const status=s=>$('status').textContent=s;
function lock(){ $('host').disabled=$('join').disabled=true; }
function fail(e){status('Erro: '+e.message+' — reinicie para tentar novamente.');}
function setup(r){role=r;lock();local.x=r==='host'?.3:.7;pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});pc.onconnectionstatechange=()=>{status('Conexão: '+pc.connectionState);if(['failed','closed','disconnected'].includes(pc.connectionState)){connected=false;remote=null;}};pc.ondatachannel=e=>bind(e.channel);}
function bind(ch){channel=ch;ch.onopen=()=>{connected=true;$('shop').hidden=false;if(role==='host')resetGame();status('Conectado!');$('setup').hidden=true;};ch.onclose=()=>{connected=false;remote=null;status('Parceiro desconectado. Reinicie para reconectar.');};ch.onerror=()=>status('Erro no canal de dados');ch.onmessage=e=>{try{const m=JSON.parse(e.data);if(role==='host'&&m.type==='input'){guestInput={dx:clamp(Number(m.dx)||0,-1,1),dy:clamp(Number(m.dy)||0,-1,1)};}if(role==='host'&&m.type==='buy'){buy(1,m.item);}if(role==='guest'&&m.type==='state'){game=m.game;lastState=performance.now();}}catch{}};}
async function gather(){if(pc.iceGatheringState==='complete')return;await new Promise((resolve,reject)=>{const done=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',done);resolve();}};const timer=setTimeout(()=>{pc.removeEventListener('icegatheringstatechange',done);reject(new Error('Tempo de coleta ICE excedido'));},20000);pc.addEventListener('icegatheringstatechange',done);done();});}
const sb=window.supabase.createClient('https://lcvbvjlkgtattycrkqon.supabase.co','sb_publishable_OxA-4UicbDrl3kVq6sSzjQ_yKMcSi_W');
let roomChannel,peerId,offer,accepted=false,waitingTimer,sessionId=crypto.randomUUID();
async function signal(event,payload){const result=await roomChannel.send({type:'broadcast',event,payload:{...payload,from:sessionId}});if(result!=='ok')throw Error('Falha na sinalização: '+result);}
async function subscribe(code){roomChannel=sb.channel('ova-v024-'+code,{config:{broadcast:{ack:true,self:false}}});roomChannel.on('broadcast',{event:'hello'},async ({payload:m})=>{if(role!=='host'||!offer||accepted||(peerId&&peerId!==m.from))return;peerId=m.from;try{await signal('offer',{to:peerId,desc:offer});}catch(e){fail(e);}}).on('broadcast',{event:'offer'},async ({payload:m})=>{if(role!=='guest'||m.to!==sessionId||accepted)return;accepted=true;clearInterval(waitingTimer);peerId=m.from;try{await pc.setRemoteDescription(m.desc);await pc.setLocalDescription(await pc.createAnswer());await gather();await signal('answer',{to:peerId,desc:pc.localDescription.toJSON()});status('Conectando...');}catch(e){fail(e);}}).on('broadcast',{event:'answer'},async ({payload:m})=>{if(role!=='host'||m.to!==sessionId||m.from!==peerId||accepted)return;accepted=true;try{await pc.setRemoteDescription(m.desc);status('Conectando...');}catch(e){fail(e);}});await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Supabase não respondeu')),15000);roomChannel.subscribe(s=>{if(s==='SUBSCRIBED'){clearTimeout(timer);resolve();}else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT'){clearTimeout(timer);reject(Error('Realtime: '+s));}});});}
$('host').onclick=async()=>{try{setup('host');const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%10000).padStart(4,'0');$('room').value=code;$('instructions').textContent='Sala '+code+' — envie apenas estes quatro dígitos.';status('Preparando sala...');bind(pc.createDataChannel('game',{ordered:false,maxRetransmits:0}));await pc.setLocalDescription(await pc.createOffer());await gather();offer=pc.localDescription.toJSON();await subscribe(code);status('Sala '+code+' — aguardando jogador');}catch(e){fail(e);}};
$('join').onclick=async()=>{const code=$('room').value.trim();if(!/^\d{4}$/.test(code)){status('Digite quatro dígitos');return;}try{setup('guest');await subscribe(code);status('Procurando sala '+code+'...');let tries=0;const hello=async()=>{if(accepted)return;if(++tries>15){clearInterval(waitingTimer);status('Sala não encontrada. Reinicie para tentar novamente.');return;}try{await signal('hello',{});}catch(e){fail(e);}};waitingTimer=setInterval(hello,2000);await hello();}catch(e){fail(e);}};
addEventListener('keydown',e=>{if(!['INPUT','TEXTAREA'].includes(e.target.tagName))keys[e.key.toLowerCase()]=true;});addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);addEventListener('blur',()=>{keys={};pointer=null;});
function point(e){const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointer=point(e);};canvas.onpointermove=e=>{if(pointer)pointer=point(e);};canvas.onpointerup=canvas.onpointercancel=()=>pointer=null;

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), W=1000,H=650;
let game=null,guestInput={dx:0,dy:0},lastState=0,spawn=0,debug=false;
function soldier(x){return{x,y:325,hp:100,ammo:50,reload:0,cd:0,cash:0,kills:0,god:false,up:{damage:0,rate:0,capacity:0,reload:0,heal:0}};}
function resetGame(){game={players:[soldier(300),soldier(700)],enemies:[],shots:[],wave:1,time:0,over:false};spawn=0;}
function move(p,input,dt){if(p.hp<=0)return;const n=Math.max(1,Math.hypot(input.dx,input.dy));p.x=clamp(p.x+input.dx/n*150*dt,12,W-12);p.y=clamp(p.y+input.dy/n*150*dt,12,H-12);}
function simulate(dt,input){if(!game||game.over)return;const g=game;g.time+=dt;g.wave=1+Math.floor(g.time/20);move(g.players[0],input,dt);move(g.players[1],guestInput,dt);spawn-=dt;if(spawn<=0&&g.enemies.length<100){spawn=Math.max(.18,1.3-g.wave*.07);const edge=Math.floor(Math.random()*4);g.enemies.push({x:edge===0?0:edge===1?W:Math.random()*W,y:edge===2?0:edge===3?H:Math.random()*H,hp:20+g.wave*5});}
for(const p of g.players){if(p.hp<=0)continue;p.cd-=dt;if(p.reload>0){p.reload-=dt;if(p.reload<=0)p.ammo=50+5*p.up.capacity;continue;}if(p.ammo<=0){p.reload=Math.max(.4,2.6-.2*p.up.reload);continue;}let target=null,best=260;for(const e of g.enemies){if(e.hp<=0)continue;const d=Math.hypot(e.x-p.x,e.y-p.y);if(d<best){best=d;target=e;}}if(target&&p.cd<=0){p.cd=1/(1+.1*p.up.rate);p.ammo--;target.hp-=13+4*p.up.damage;g.shots.push({x:p.x,y:p.y,tx:target.x,ty:target.y,life:.15});if(target.hp<=0){p.kills++;p.cash+=5+Math.floor(p.kills/10);}}}
g.enemies=g.enemies.filter(e=>e.hp>0);for(const e of g.enemies){let p=null,best=Infinity;for(const a of g.players){if(a.hp<=0)continue;const d=Math.hypot(a.x-e.x,a.y-e.y);if(d<best){best=d;p=a;}}if(!p)continue;if(best>19){const s=Math.min(best-19,(32+g.wave*3)*dt);e.x+=(p.x-e.x)/best*s;e.y+=(p.y-e.y)/best*s;}else if(!p.god)p.hp=Math.max(0,p.hp-12*dt);}
g.shots=g.shots.filter(s=>(s.life-=dt)>0);g.over=g.players.every(p=>p.hp<=0);}
function frame(t){const dt=Math.min(.05,(t-last)/1000);last=t;const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,2);if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}ctx.setTransform(dpr*w/W,0,0,dpr*h/H,0,0);const me=game?.players[role==='guest'?1:0];let dx=(keys.d||keys.arrowright?1:0)-(keys.a||keys.arrowleft?1:0),dy=(keys.s||keys.arrowdown?1:0)-(keys.w||keys.arrowup?1:0);if(pointer&&me){dx=(pointer.x*W-me.x)/25;dy=(pointer.y*H-me.y)/25;}const input={dx:clamp(dx,-1,1),dy:clamp(dy,-1,1)};if(connected&&role==='host')simulate(dt,input);if(connected&&channel?.readyState==='open'&&t-lastSend>=50&&channel.bufferedAmount<65536){channel.send(JSON.stringify(role==='host'?{type:'state',game}:{type:'input',...input}));lastSend=t;}
ctx.fillStyle='#283b29';ctx.fillRect(0,0,W,H);ctx.strokeStyle='#344936';ctx.lineWidth=1;for(let x=0;x<W;x+=50){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}for(let y=0;y<H;y+=50){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
if(game){for(const e of game.enemies){ctx.fillStyle='#db6555';ctx.beginPath();ctx.arc(e.x,e.y,10,0,Math.PI*2);ctx.fill();ctx.fillStyle='#111';ctx.fillRect(e.x-12,e.y-17,24,3);ctx.fillStyle='#8ee36b';ctx.fillRect(e.x-12,e.y-17,24*clamp(e.hp/(20+game.wave*5),0,1),3);}for(const s of game.shots){ctx.strokeStyle='#ffe59b';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(s.x,s.y);ctx.lineTo(s.tx,s.ty);ctx.stroke();}game.players.forEach((p,i)=>{ctx.fillStyle=p.hp<=0?'#777':i===(role==='guest'?1:0)?'#69baff':'#ffcf68';ctx.beginPath();ctx.arc(p.x,p.y,12,0,Math.PI*2);ctx.fill();ctx.fillStyle='#111';ctx.fillRect(p.x-16,p.y-22,32,5);ctx.fillStyle='#80e681';ctx.fillRect(p.x-16,p.y-22,32*p.hp/100,5);});const p=game.players[role==='guest'?1:0];$('hud').textContent='Onda '+game.wave+' | HP '+Math.ceil(p.hp)+' | '+(p.reload>0?'Recarregando':p.ammo+'/'+(50+5*p.up.capacity))+' | $'+p.cash+' | Kills '+p.kills+' | Próxima kill: ;if(game.over){ctx.fillStyle='#000a';ctx.fillRect(0,0,W,H);ctx.fillStyle='white';ctx.font='bold 38px system-ui';ctx.textAlign='center';ctx.fillText('FIM DA PARTIDA',W/2,H/2);ctx.textAlign='left';}}
requestAnimationFrame(frame);}requestAnimationFrame(frame);
$('debugOpen').onclick=()=>{if(debug||prompt('Senha de debug:')==='1212'){debug=true;$('debugPanel').hidden=!$('debugPanel').hidden;}};
$('debugPanel').onclick=e=>{const a=e.target.dataset.action;if(!a||!debug)return;if(role!=='host'||!game){status('Debug disponível apenas para o anfitrião durante a partida.');return;}if(a==='reset'){resetGame();return;}if(a==='wave'){game.time+=20;game.wave=1+Math.floor(game.time/20);return;}for(const p of [game.players[0]]){if(a==='god')p.god=!p.god;if(a==='heal'){p.hp=100;game.over=false;}if(a==='cash')p.cash+=1000;if(a==='ammo'){p.ammo=50+5*p.up.capacity;p.reload=0;}}};

const items={damage:['Dano +4',25],rate:['Cadência +10% base',25],capacity:['Carregador +5',25],reload:['Recarga -0,2s',25],heal:['Curar +35 HP',20]};
function price(p,k){return Math.ceil(items[k][1]*Math.pow(1.25,p.up[k]));}
function buy(i,k){if(!game||game.over||!Object.hasOwn(items,k))return;const p=game.players[i];if(p.hp<=0||(k==='heal'&&p.hp>=100)||(k==='reload'&&p.up.reload>=11))return;const cost=price(p,k);if(p.cash<cost)return;p.cash-=cost;p.up[k]++;if(k==='heal')p.hp=Math.min(100,p.hp+35);}
const shop=$('shop');
for(const k of Object.keys(items)){
 const b=document.createElement('button');
 b.dataset.item=k;
 b.textContent=items[k][0]+' — $'+items[k][1];
 b.disabled=true;
 b.onclick=()=>{if(role==='host')buy(0,k);else if(channel?.readyState==='open')channel.send(JSON.stringify({type:'buy',item:k}));};
 shop.append(b);
}
setInterval(()=>{const p=game?.players[role==='guest'?1:0];if(!p)return;for(const b of shop.querySelectorAll('button')){const k=b.dataset.item,c=price(p,k);b.textContent=items[k][0]+' — $'+c+' (Nv. '+p.up[k]+')';b.disabled=!connected||game.over||p.hp<=0||p.cash<c||(k==='heal'&&p.hp>=100)||(k==='reload'&&p.up.reload>=11);}},150);
+(5+Math.floor((p.kills+1)/10));if(game.over){ctx.fillStyle='#000a';ctx.fillRect(0,0,W,H);ctx.fillStyle='white';ctx.font='bold 38px system-ui';ctx.textAlign='center';ctx.fillText('FIM DA PARTIDA',W/2,H/2);ctx.textAlign='left';}}
requestAnimationFrame(frame);}requestAnimationFrame(frame);
$('debugOpen').onclick=()=>{if(debug||prompt('Senha de debug:')==='1212'){debug=true;$('debugPanel').hidden=!$('debugPanel').hidden;}};
$('debugPanel').onclick=e=>{const a=e.target.dataset.action;if(!a||!debug)return;if(role!=='host'||!game){status('Debug disponível apenas para o anfitrião durante a partida.');return;}if(a==='reset'){resetGame();return;}if(a==='wave'){game.time+=20;game.wave=1+Math.floor(game.time/20);return;}for(const p of [game.players[0]]){if(a==='god')p.god=!p.god;if(a==='heal'){p.hp=100;game.over=false;}if(a==='cash')p.cash+=1000;if(a==='ammo'){p.ammo=50+5*p.up.capacity;p.reload=0;}}};

const items={damage:['Dano +4',25],rate:['Cadência +10% base',25],capacity:['Carregador +5',25],reload:['Recarga -0,2s',25],heal:['Curar +35 HP',20]};
function price(p,k){return Math.ceil(items[k][1]*Math.pow(1.25,p.up[k]));}
function buy(i,k){if(!game||game.over||!Object.hasOwn(items,k))return;const p=game.players[i];if(p.hp<=0||(k==='heal'&&p.hp>=100)||(k==='reload'&&p.up.reload>=11))return;const cost=price(p,k);if(p.cash<cost)return;p.cash-=cost;p.up[k]++;if(k==='heal')p.hp=Math.min(100,p.hp+35);}
const shop=$('shop');
for(const k of Object.keys(items)){
 const b=document.createElement('button');
 b.dataset.item=k;
 b.textContent=items[k][0]+' — $'+items[k][1];
 b.disabled=true;
 b.onclick=()=>{if(role==='host')buy(0,k);else if(channel?.readyState==='open')channel.send(JSON.stringify({type:'buy',item:k}));};
 shop.append(b);
}
setInterval(()=>{const p=game?.players[role==='guest'?1:0];if(!p)return;for(const b of shop.querySelectorAll('button')){const k=b.dataset.item,c=price(p,k);b.textContent=items[k][0]+' — $'+c+' (Nv. '+p.up[k]+')';b.disabled=!connected||game.over||p.hp<=0||p.cash<c||(k==='heal'&&p.hp>=100)||(k==='reload'&&p.up.reload>=11);}},150);
