import { Client } from '@colyseus/sdk';

const url = process.env.MAYHEM_URL ?? 'https://viber-mayhem-next.onrender.com';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const host = new Client(url);
const room = await host.create('let_them_cook', { game: 'closing-bell' });
let view: any;
let frame: any;
room.onMessage('room', value => { view = value; });
room.onMessage('heist-snapshot', value => { frame = value; });

await wait(900);
const guest = new Client(url);
const guestRoom = await guest.joinById(room.roomId, {});
await wait(700);
guestRoom.send('ready', true);
await wait(700);
room.send('start');
await wait(2000);

const seat = view.you;
for (let i = 0; i < 60; i++) {
  room.send('input', { round: view.round, sequence: i, x: 1, z: 0 });
  await wait(16);
}
await wait(900); // let the 450ms stale-input grace window expire
const stop = { ...frame.view.players[seat].position };
console.log('last input sent; position', stop.x.toFixed(3), stop.z.toFixed(3));

await wait(2500);
const later = { ...frame.view.players[seat].position };
const drift = Math.hypot(later.x - stop.x, later.z - stop.z);
console.log('2.5s with no input; position', later.x.toFixed(3), later.z.toFixed(3), 'drift', drift.toFixed(3));

const ok = drift < 0.1;
console.log(ok ? 'PASS: runner stopped when input stopped' : 'FAIL: runner kept moving without input');

await room.leave();
await guestRoom.leave();
process.exit(ok ? 0 : 1);
