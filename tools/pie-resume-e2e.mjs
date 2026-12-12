// Verifies seat resume by room code plus server-issued token during an active round.
// Start the server first (`npm run online`), then run `npm run test:pie-resume-e2e`.
import { Client } from '@colyseus/sdk';
import { ROOM_TYPE } from '../src/online-protocol.ts';
const url = process.env.E2E_URL ?? 'ws://127.0.0.1:2567';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(l,t,timeout=20000)=>{const s=Date.now();while(Date.now()-s<timeout){if(t())return;await sleep(25);}throw new Error('timeout '+l);};
const ca=new Client(url), cb=new Client(url);
const a=await ca.create(ROOM_TYPE,{viber:0,game:'pie-in-the-face',pizza:true,pie:true});
const id=a.id??a.roomId;
const b=await cb.joinById(id,{viber:1,pizza:true,pie:true});
const views={a:null,b:null}, snaps=[];
a.onMessage('room',v=>views.a=v); b.onMessage('room',v=>views.b=v);
a.onMessage('pie-snapshot',s=>snaps.push(s));
a.send('sync'); b.send('sync');
await wait('join',()=>views.a?.seats.filter(s=>s.kind==='human').length===2);
const resume=views.b.resumeToken;
a.send('ready',true); b.send('ready',true);
await wait('ready',()=>views.a.seats[0].ready&&views.a.seats[1].ready);
a.send('start'); await wait('playing',()=>views.a.phase==='playing');
const round=views.a.round; a.send('pie-loaded',round); b.send('pie-loaded',round); a.send('sync'); b.send('sync');
await wait('play',()=>snaps.at(-1)?.view.phase==='play');
await b.leave(false);
await wait('away',()=>['away','left'].includes(views.a.seats[1].kind));
const cc=new Client(url);
const resumed=await cc.joinById(id,{viber:1,pizza:true,pie:true,resume});
let rv=null; resumed.onMessage('room',v=>rv=v); resumed.send('sync');
await wait('resumed',()=>rv?.seats[1].kind==='human');
const before=snaps.at(-1).view.players[1].pos;
for(let i=0;i<25;i++){resumed.send('input',{round,sequence:i,x:0,z:-1,toss:false});await sleep(20);}
await wait('moved',()=>{const p=snaps.at(-1)?.view.players[1].pos;return p&&Math.hypot(p.x-before.x,p.z-before.z)>.3;});
console.log('RESUME_HANDOFF',{phase:rv.phase,seat:rv.seats[1].kind,newToken:rv.resumeToken!==resume});
await a.leave(); await resumed.leave();
