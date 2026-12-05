import { Client } from '@colyseus/sdk';

const url = process.env.MAYHEM_URL ?? 'https://viber-mayhem-next.onrender.com';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const rand = (min: number, max: number) => min + Math.random() * (max - min);

type Peer = {
  client: Client;
  room: any;
  view: any;
  frame: any;
  sequence: number;
  rtt: number[];
  pingAt: number;
  alive: boolean;
};

const peers: Peer[] = [];
const hostClient = new Client(url);
const hostRoom = await hostClient.create('let_them_cook', { game: 'closing-bell' });

function attach(room: any, peer: Peer): void {
  room.onMessage('room', view => {
    peer.view = view;
    if (peer.pingAt) {
      peer.rtt.push(performance.now() - peer.pingAt);
      peer.pingAt = 0;
    }
  });
  room.onMessage('heist-snapshot', snapshot => { peer.frame = snapshot; });
  room.onMessage('notice', () => {});
}

const host: Peer = { client: hostClient, room: hostRoom, view: undefined, frame: undefined, sequence: 0, rtt: [], pingAt: 0, alive: true };
attach(hostRoom, host);
peers.push(host);

await wait(1200);
for (let seat = 1; seat < 4; seat++) {
  const client = new Client(url);
  const room = await client.joinById(hostRoom.roomId, {});
  const peer: Peer = { client, room, view: undefined, frame: undefined, sequence: 0, rtt: [], pingAt: 0, alive: true };
  attach(room, peer);
  peers.push(peer);
  await wait(400);
}

for (const peer of peers.slice(1)) peer.room.send('ready', true);
await wait(1200);
hostRoom.send('start');
await wait(1500);

console.log('connected:', peers.map(p => p.view?.you).join(','), 'game:', host.view?.game);

const delayMs = 150;
const lossRate = 0.2;
let dropAt = Date.now() + 12000;
let dropped = false;
let lastPhase = '';
const started = Date.now();

while (Date.now() - started < 105000) {
  for (const peer of peers) {
    if (!peer.alive || !peer.view || peer.view.phase !== 'playing') continue;

    if (!peer.pingAt) {
      peer.pingAt = performance.now();
      peer.room.send('sync');
    }

    if (Math.random() > lossRate) {
      const seq = peer.sequence++;
      const x = peer.view.you % 2 === 0 ? 1 : -1;
      setTimeout(() => {
        if (peer.alive) peer.room.send('input', { round: peer.view.round, sequence: seq, x, z: 0 });
      }, rand(delayMs * 0.6, delayMs * 1.4));
    }
  }

  if (!dropped && Date.now() > dropAt) {
    peers[3].alive = false;
    peers[3].room.leave();
    dropped = true;
    console.log('dropped seat', peers[3].view?.you, 'at', Math.round((Date.now() - started) / 1000) + 's');
  }

  const phase = host.frame?.view?.phase;
  if (phase && phase !== lastPhase) {
    lastPhase = phase;
    console.log('phase:', phase, 'tick:', host.frame.view.tick, 'at', Math.round((Date.now() - started) / 1000) + 's');
  }
  if (phase === 'result') break;
  await wait(50);
}

const rtts = peers.flatMap(p => p.rtt).sort((a, b) => a - b);
const p50 = rtts[Math.floor(rtts.length * 0.5)] ?? 0;
const p95 = rtts[Math.floor(rtts.length * 0.95)] ?? 0;
const frame = host.frame;
const ok = lastPhase === 'result' && !!frame && frame.view.players.length === 4 && rtts.length > 5;

console.log('rtt samples:', rtts.length, 'p50:', p50.toFixed(1) + 'ms', 'p95:', p95.toFixed(1) + 'ms');
console.log('final phase:', lastPhase, 'players reported:', frame?.view?.players?.length ?? 0);
console.log('conditions: +' + delayMs + 'ms jitter, ' + Math.round(lossRate * 100) + '% input loss, 1 disconnect');
console.log(ok ? 'PASS: round completed through instability' : 'FAIL: round did not complete cleanly');

for (const peer of peers) {
  if (peer.alive) peer.room.leave();
  peer.client.close();
}
process.exit(ok ? 0 : 1);
