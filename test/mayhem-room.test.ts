import assert from 'node:assert/strict';
import test from 'node:test';
import { MayhemRoom } from '../server/mayhem-room.ts';

test('a host can start the next round without a disconnected seat blocking it', () => {
  const room = new MayhemRoom() as any;
  room.host = 0;
  room.phase = 'results';
  room.seats[0].session = 'host';
  room.seats[0].connected = true;
  room.seats[1].session = 'guest';
  room.seats[1].connected = false;
  room.seats[1].resumeToken = 'late-drop-token';
  room.seats[1].eraseTimer = setTimeout(() => {}, 60_000);

  room.startRound({ sessionId: 'host' });

  assert.equal(room.phase, 'playing');
  assert.equal(room.seats[1].session, null, 'the away seat is released for the next round');
  assert.equal(room.seats[1].resumeToken, '', 'the old resume key is invalidated');
});
