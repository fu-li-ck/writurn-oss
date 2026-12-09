import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openStore,createGuest} from '../src/store.mjs';
import {createInterviewSessions,interviewExpiry} from '../src/services/interview-sessions.mjs';

test('interview exit and expiry delete the guest workspace and retain other visitors', () => {
  const db = openStore(':memory:');
  try {
    const guest = createGuest(db).id;
    const idle = createGuest(db).id;
    const other = createGuest(db).id;
    const seed = db.prepare('INSERT INTO sessions VALUES (?,?,?)');
    seed.run('active',guest,interviewExpiry());
    seed.run('expired',idle,'2020-01-01T00:00:00.000Z');
    seed.run('other',other,interviewExpiry());
    db.prepare('INSERT INTO plugins VALUES (?,?,?,1)').run(guest,'plugin','{}');
    db.prepare('INSERT INTO reading_preferences VALUES (?,?)').run(idle,'{}');
    const add = db.prepare('INSERT INTO writing_images VALUES (?,?,?,?,?)');
    add.run('one',guest,'image/png',Buffer.from('a'),'2020-01-01');
    add.run('two',idle,'image/png',Buffer.from('b'),'2020-01-01');
    add.run('three',other,'image/png',Buffer.from('c'),'2020-01-01');
    const sessions = createInterviewSessions(db);
    sessions.sweep();
    assert.equal(sessions.active(),2);
    sessions.leave(guest);
    assert.deepEqual(db.prepare('SELECT id FROM users').all().map(row=>row.id),[other]);
    assert.deepEqual(db.prepare('SELECT id FROM writing_images').all().map(row=>row.id),['three']);
    assert.equal(db.prepare('SELECT count(*) n FROM plugins').get().n,0);
    assert.equal(db.prepare('SELECT count(*) n FROM reading_preferences').get().n,0);
    assert.deepEqual(db.prepare('SELECT hash FROM sessions').all().map(row=>row.hash),['other']);
  } finally {
    db.close();
  }
});
