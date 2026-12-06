import { Client } from '@colyseus/sdk';

const url = process.env.MAYHEM_URL ?? 'https://viber-mayhem-next.onrender.com';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const codeOk = (code: string) => /^[A-Za-z0-9_-]{12}$/.test(code);

async function cook(): Promise<boolean> {
  const host = new Client(url);
  const room = await host.create('let_them_cook', {});
  let view: any;
  let frame: any;
  room.onMessage('room', value => { view = value; });
  room.onMessage('snapshot', value => { frame = value; });
  await wait(900);
  const guest = new Client(url);
  const guestRoom = await guest.joinById(room.roomId, {});
  await wait(700);
  guestRoom.send('ready', true);
  await wait(700);
  room.send('start');
  await wait(2200);

  const before = frame?.view?.players?.[view.you]?.position;
  let sequence = 0;
  for (let i = 0; i < 45; i++) {
    room.send('input', { round: view.round, sequence: sequence++, x: 1, z: 0 });
    await wait(20);
  }
  await wait(300);
  const after = frame?.view?.players?.[view.you]?.position;
  const moved = before && after ? Math.hypot(after.x - before.x, after.z - before.z) : 0;
  const ok = codeOk(room.roomId) && frame?.view?.phase === 'play' && frame.view.tick > 60 && moved > 0.05;
  console.log('LET THEM COOK  code:', room.roomId, 'phase:', frame?.view?.phase, 'tick:', frame?.view?.tick, 'moved:', moved.toFixed(3), ok ? 'PASS' : 'FAIL');
  await room.leave(); await guestRoom.leave();
  return ok;
}

async function pizza(): Promise<boolean> {
  const host = new Client(url);
  const room = await host.create('let_them_cook', { game: 'pizza-party', pizza: true });
  let view: any;
  let frame: any;
  room.onMessage('room', value => { view = value; });
  room.onMessage('pizza-snapshot', value => { frame = value; });
  await wait(900);
  const guest = new Client(url);
  const guestRoom = await guest.joinById(room.roomId, { pizza: true });
  await wait(700);
  guestRoom.send('ready', true);
  await wait(700);
  room.send('start');
  await wait(800);
  room.send('pizza-loaded', view.round);
  guestRoom.send('pizza-loaded', view.round);
  await wait(2200);

  const firstTick = frame?.view?.tick;
  const before = frame?.view?.players?.[view.you]?.position;
  let sequence = 0;
  for (let i = 0; i < 45; i++) {
    const tick = (frame?.view?.tick ?? firstTick) + 2;
    room.send('input', { round: view.round, sequence: sequence++, tick, x: 1, z: 0 });
    await wait(20);
  }
  await wait(300);
  const after = frame?.view?.players?.[view.you]?.position;
  const moved = before && after ? Math.hypot(after.x - before.x, after.z - before.z) : 0;
  const ok = codeOk(room.roomId) && frame?.view?.tick > firstTick && moved > 0.05;
  console.log('PIZZA PARTY    code:', room.roomId, 'phase:', frame?.view?.phase, 'tick:', frame?.view?.tick, 'moved:', moved.toFixed(3), ok ? 'PASS' : 'FAIL');
  await room.leave(); await guestRoom.leave();
  return ok;
}

const a = await cook();
const b = await pizza();
console.log(a && b ? 'ALL EXISTING ONLINE GAMES OK' : 'REGRESSION FOUND');
process.exit(a && b ? 0 : 1);
