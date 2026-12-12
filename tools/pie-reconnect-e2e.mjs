// Verifies that a reconnected browser client can start sending inputs again.
// Start the server first (`npm run online`), then run `npm run test:pie-reconnect-e2e`.
import { Client } from '@colyseus/sdk';
import { ROOM_TYPE } from '../src/online-protocol.ts';

const url = process.env.E2E_URL ?? 'ws://127.0.0.1:2567';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitUntil = (label, test, timeout = 20000) => new Promise((resolve, reject) => {
  const start = Date.now();
  const poll = () => {
    if (test()) return resolve();
    if (Date.now() - start > timeout) return reject(new Error('Timed out: ' + label));
    setTimeout(poll, 25);
  };
  poll();
});
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const first = new Client(url);
const second = new Client(url);
const host = await first.create(ROOM_TYPE, { viber: 0, game: 'pie-in-the-face', pizza: true, pie: true });
const guest = await second.joinById(host.id ?? host.roomId, { viber: 1, pizza: true, pie: true });
const views = { host: null, guest: null };
const snapshots = [];
host.onMessage('room', view => { views.host = view; });
guest.onMessage('room', view => { views.guest = view; });
host.onMessage('pie-snapshot', snapshot => snapshots.push(snapshot));
host.send('sync');
guest.send('sync');

await waitUntil('both seats joined', () => views.host?.seats.filter(seat => seat.kind === 'human').length === 2);
host.send('ready', true);
guest.send('ready', true);
await waitUntil('ready', () => views.host.seats[0].ready && views.host.seats[1].ready);
host.send('start');
await waitUntil('playing', () => views.host.phase === 'playing');
const round = views.host.round;
host.send('pie-loaded', round);
guest.send('pie-loaded', round);
host.send('sync');
guest.send('sync');
await waitUntil('play phase', () => snapshots.at(-1)?.view.phase === 'play');

for (let sequence = 0; sequence < 20; sequence++) {
  guest.send('input', { round, sequence, x: 1, z: 0, toss: false });
  await sleep(20);
}
await sleep(300);
const token = guest.reconnectionToken;
await guest.leave(false);
await waitUntil('seat held', () => ['away', 'left'].includes(views.host.seats[1].kind));

const rejoined = await second.reconnect(token);
const rejoinView = { current: null };
rejoined.onMessage('room', view => { rejoinView.current = view; });
rejoined.send('sync');
await waitUntil('seat restored', () => rejoinView.current?.seats[1].kind === 'human');
const before = snapshots.at(-1).view.players[1].pos;
for (let sequence = 0; sequence < 25; sequence++) {
  rejoined.send('input', { round, sequence, x: 0, z: -1, toss: false });
  await sleep(20);
}
await waitUntil('input accepted after reconnect', () => {
  const current = snapshots.at(-1)?.view.players[1].pos;
  return current && distance(current, before) > .3;
});
console.log('pie reconnect e2e: seat restored, sequence reset accepted');
await host.leave();
await rejoined.leave();
