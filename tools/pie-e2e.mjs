// Two-client smoke test for the online Pie in the Face room.
// Start the server first (`npm run online`), then run `npm run test:pie-e2e`.
import { Client } from '@colyseus/sdk';
import { ROOM_TYPE } from '../src/online-protocol.ts';

const url = process.env.E2E_URL ?? 'ws://127.0.0.1:2567';
const waitUntil = (label, test, timeout = 15000) => new Promise((resolve, reject) => {
  const start = Date.now();
  const poll = () => {
    if (test()) return resolve();
    if (Date.now() - start > timeout) return reject(new Error('Timed out: ' + label));
    setTimeout(poll, 25);
  };
  poll();
});

const clientA = new Client(url);
const clientB = new Client(url);
const a = await clientA.create(ROOM_TYPE, {
  viber: 0, game: 'pie-in-the-face', pizza: true, pie: true,
});
const roomId = a.id ?? a.roomId;
if (!roomId) throw new Error('Room id missing');
const b = await clientB.joinById(roomId, { viber: 1, pizza: true, pie: true });

const room = { a: null, b: null };
const snapshots = { a: [], b: [] };
a.onMessage('room', view => { room.a = view; });
b.onMessage('room', view => { room.b = view; });
a.onMessage('pie-snapshot', snapshot => snapshots.a.push(snapshot));
b.onMessage('pie-snapshot', snapshot => snapshots.b.push(snapshot));
a.send('sync');
b.send('sync');

await waitUntil('two human seats', () => room.a?.seats?.filter(seat => seat.kind === 'human').length === 2 &&
  room.b?.seats?.filter(seat => seat.kind === 'human').length === 2);
if (room.a.game !== 'pie-in-the-face') throw new Error('Wrong room game: ' + room.a.game);
a.send('ready', true);
b.send('ready', true);
await waitUntil('both ready', () => room.a.seats[0].ready && room.a.seats[1].ready);
a.send('start');
await waitUntil('playing', () => room.a.phase === 'playing' && room.b.phase === 'playing');
a.send('sync');
b.send('sync');
a.send('pie-loaded', room.a.round);
b.send('pie-loaded', room.b.round);
await waitUntil('snapshots', () => snapshots.a.length > 3 && snapshots.b.length > 3);
await waitUntil('play phase', () => snapshots.a.at(-1).view.phase === 'play', 15000);

const before = snapshots.a.at(-1).view.players.map(player => ({ ...player.pos }));
let sequence = 0;
for (let i = 0; i < 35; i++) {
  a.send('input', { round: room.a.round, sequence: sequence++, x: 1, z: 0, toss: false });
}
await waitUntil('seat 0 authority', () => snapshots.a.at(-1).view.players[0].pos.x - before[0].x > .5);
await waitUntil('seat 0 acknowledgements', () => (snapshots.a.at(-1).acknowledgments?.[0] ?? -1) >= sequence - 1);
const afterA = snapshots.a.at(-1).view.players[0].pos.x;
const afterB = snapshots.b.at(-1).view.players[0].pos.x;
if (afterB - before[0].x <= .5) throw new Error('Second client did not see seat 0 move');
if (snapshots.a.at(-1).view.tick !== snapshots.b.at(-1).view.tick) throw new Error('Clients diverged');

sequence = 0;
for (let i = 0; i < 35; i++) {
  b.send('input', { round: room.b.round, sequence: sequence++, x: 0, z: -1, toss: false });
}
await waitUntil('seat 1 authority', () => snapshots.b.at(-1).view.players[1].pos.z - before[1].z < -.5);
await waitUntil('seat 1 acknowledgements', () => (snapshots.b.at(-1).acknowledgments?.[1] ?? -1) >= sequence - 1);
console.log('pie room e2e: joined, readied, started, snapshots synced, both seats authoritative and acknowledged');
await a.leave();
await b.leave();
