import { Client } from '@colyseus/sdk';

const url = process.env.MAYHEM_URL ?? 'http://127.0.0.1:2599';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const hostClient = new Client(url);
const guestClient = new Client(url);

const room = await hostClient.create('let_them_cook', { game: 'closing-bell' });
let hostView: any;
let guestView: any;
let latest: any;

room.onMessage('room', view => { hostView = view; });
room.onMessage('heist-snapshot', snapshot => { latest = snapshot; });
room.onMessage('notice', message => { console.log('notice:', message); });

await wait(400);
const guest = await guestClient.joinById(room.roomId, {});
guest.onMessage('room', view => { guestView = view; });
guest.onMessage('notice', message => { console.log('guest notice:', message); });
await wait(400);

if (!hostView || !guestView) throw new Error('room views never arrived');
console.log('seats:', 'host=' + hostView.you, 'guest=' + guestView.you, 'game=' + hostView.game);

guest.send('ready', true);
await wait(300);

room.send('start');
await wait(2200);

const start = latest?.view?.players?.map((p: any) => ({ x: p.position.x, z: p.position.z }));
if (!start) throw new Error('no snapshot after start');

for (let sequence = 0; sequence < 70; sequence++) {
  room.send('input', { round: hostView.round, sequence, x: 1, z: 0 });
  guest.send('input', { round: guestView.round, sequence, x: -1, z: 0 });
  await wait(16);
}
await wait(250);

const end = latest.view.players.map((p: any) => ({ x: p.position.x, z: p.position.z }));
const hostSeat = hostView.you;
const guestSeat = guestView.you;
const hostDx = end[hostSeat].x - start[hostSeat].x;
const guestDx = end[guestSeat].x - start[guestSeat].x;

console.log('host seat', hostSeat, 'moved x by', hostDx.toFixed(3));
console.log('guest seat', guestSeat, 'moved x by', guestDx.toFixed(3));

const ok = Math.abs(hostDx) > 0.05 && Math.abs(guestDx) > 0.05 && Math.sign(hostDx) !== Math.sign(guestDx);
console.log(ok ? 'PASS: two humans moved in opposite directions' : 'FAIL: inputs did not diverge');

await room.leave();
await guest.leave();
process.exit(ok ? 0 : 1);
