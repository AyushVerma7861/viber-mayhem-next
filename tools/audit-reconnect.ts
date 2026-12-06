import { Client } from '@colyseus/sdk';

const url = process.env.MAYHEM_URL ?? 'https://viber-mayhem-next.onrender.com';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const game = process.env.GAME ?? 'let-them-cook';

const hostClient = new Client(url);
const room = await hostClient.create('let_them_cook', game === 'closing-bell' ? { game } : {});
let hostView: any;
room.onMessage('room', value => { hostView = value; });

await wait(900);
const guestClient = new Client(url);
const guestRoom = await guestClient.joinById(room.roomId, {});
let guestView: any;
guestRoom.onMessage('room', value => { guestView = value; });
await wait(700);
guestRoom.send('ready', true);
await wait(700);
room.send('start');
await wait(1200);

const token = guestRoom.reconnectionToken;
const seat = guestView.you;
console.log('before drop: guest seat', seat, 'kind', hostView.seats[seat].kind);

guestRoom.connection.close();
await wait(2500);
console.log('after drop:  guest seat kind', hostView.seats[seat].kind);

const reconnectClient = new Client(url);
const restored = await reconnectClient.reconnect(token);
let restoredView: any;
restored.onMessage('room', value => { restoredView = value; });
await wait(1200);

const ok = restoredView?.you === seat && hostView.seats[seat].kind === 'human';
console.log('after reconnect: you', restoredView?.you, 'seat kind', hostView.seats[seat].kind);
console.log(ok ? 'PASS: seat held and restored' : 'FAIL: reconnect did not restore the seat');

await room.leave();
await restored.leave();
process.exit(ok ? 0 : 1);
