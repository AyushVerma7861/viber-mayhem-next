import { Client } from '@colyseus/sdk';

const url = process.env.MAYHEM_URL ?? 'https://viber-mayhem-next.onrender.com';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const host = new Client(url);
const room = await host.create('let_them_cook', { game: 'closing-bell' });
let view: any;
let frame: any;

room.onMessage('room', value => { view = value; });
room.onMessage('heist-snapshot', value => { frame = value; });
room.onMessage('notice', message => { console.log('notice:', message); });

await wait(1000);
const guest = new Client(url);
const guestRoom = await guest.joinById(room.roomId, {});
guestRoom.onMessage('room', () => {});
await wait(800);
guestRoom.send('ready', true);
await wait(800);
room.send('start');

const started = Date.now();
while (Date.now() - started < 100000) {
  if (frame?.view?.phase === 'result') break;
  await wait(250);
}
if (frame?.view?.phase !== 'result') throw new Error('first round never finished');
console.log('round 1 finished: tick', frame.view.tick, 'round', frame.round);

guestRoom.send('ready', true);
await wait(600);
room.send('start');
await wait(2500);

const ok = frame?.round === 2 && frame.view.phase !== 'result' && view?.round === 2;
console.log('after rematch: round', frame?.round, 'phase', frame?.view?.phase, 'room round', view?.round);
console.log(ok ? 'PASS: rematch started a fresh server round' : 'FAIL: rematch did not restart');

await room.leave();
await guestRoom.leave();
process.exit(ok ? 0 : 1);
