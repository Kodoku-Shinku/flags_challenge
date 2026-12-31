import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager } from '../scripts/rooms.js';

const testFlags = [
    { name: 'España', url: '/flags/es.webp' },
    { name: 'Japón', url: '/flags/jp.webp' }
];

function createPlayers(manager, count) {
    const host = manager.createRoom({ name: 'Ana', socketId: 'p1' });
    assert.ok(host.room);
    const players = [host];
    for (let index = 2; index <= count; index += 1) {
        players.push(manager.joinRoom({ code: host.room.code, name: `Jugador ${index}`, socketId: `p${index}` }));
    }
    return { code: host.room.code, players };
}

test('creates coded rooms, requires two players, and caps the room at six', () => {
    const manager = new RoomManager(testFlags);
    const host = manager.createRoom({ name: 'Ana', socketId: 'p1' });
    assert.match(host.room.code, /^[A-HJ-NP-Z2-9]{5}$/);
    assert.match(manager.startRoom({ code: host.room.code, socketId: 'p1' }).error, /2 jugadores/);
    for (let index = 2; index <= 6; index += 1) {
        assert.ok(manager.joinRoom({ code: host.room.code, name: `P${index}`, socketId: `p${index}` }).room);
    }
    assert.match(manager.joinRoom({ code: host.room.code, name: 'Séptimo', socketId: 'p7' }).error, /completa/);
    assert.ok(manager.startRoom({ code: host.room.code, socketId: 'p1' }).room);
});

test('explicitly leaving removes the room when its last player leaves', () => {
    const manager = new RoomManager(testFlags);
    const host = manager.createRoom({ name: 'Ana', socketId: 'p1' });
    const guest = manager.joinRoom({ code: host.room.code, name: 'Luis', socketId: 'p2' });
    const code = host.room.code;

    assert.ok(manager.leave('p1').room);
    assert.equal(manager.leave('p2').room, null);
    assert.equal(manager.rooms.has(code), false);
    assert.match(manager.resumeRoom({ token: guest.sessionToken, socketId: 'p2-new' }).error, /No se encontró/);
});

test('orders buzzers by server arrival and advances after wrong answers until a correct one', () => {
    const manager = new RoomManager(testFlags);
    const { code, players } = createPlayers(manager, 3);
    assert.ok(manager.startRoom({ code, socketId: 'p1' }).room);
    const correctAnswer = manager.rooms.get(code).currentFlag.name;
    for (const id of ['p2', 'p1', 'p3']) assert.ok(manager.buzz({ code, socketId: id }).room);
    assert.deepEqual(manager.publicRoom(manager.rooms.get(code)).queue.map(item => item.playerId), ['p2', 'p1', 'p3']);
    const firstWrong = manager.submitAnswer({ code, socketId: 'p2', answer: 'Respuesta equivocada' });
    assert.equal(firstWrong.correct, false);
    assert.equal(firstWrong.room.currentPlayerId, 'p1');
    const secondWrong = manager.submitAnswer({ code, socketId: 'p1', answer: 'Tampoco' });
    assert.equal(secondWrong.room.currentPlayerId, 'p3');
    const winner = manager.submitAnswer({ code, socketId: 'p3', answer: correctAnswer.toUpperCase() });
    assert.equal(winner.correct, true);
    assert.equal(winner.room.players.find(player => player.id === 'p3').score, 1);
    assert.equal(winner.room.phase, 'round-result');
    assert.equal(players.length, 3);
});

test('rejects unauthorized submissions, duplicate buzzes, and invalid answer characters', () => {
    const manager = new RoomManager(testFlags);
    const { code } = createPlayers(manager, 2);
    manager.startRoom({ code, socketId: 'p1' });
    manager.buzz({ code, socketId: 'p1' });
    assert.match(manager.submitAnswer({ code, socketId: 'p2', answer: 'x' }).error, /Espera/);
    assert.match(manager.buzz({ code, socketId: 'p1' }).error, /cola/);
    assert.match(manager.submitAnswer({ code, socketId: 'p1', answer: 'España123' }).error, /letras/);
});

test('keeps a disconnected player during the grace period and restores the same session', () => {
    const manager = new RoomManager(testFlags);
    const { code, players } = createPlayers(manager, 2);
    const token = players[1].sessionToken;
    manager.startRoom({ code, socketId: 'p1' });
    manager.buzz({ code, socketId: 'p2' });

    const disconnected = manager.disconnect('p2');
    assert.equal(disconnected.room.players[1].connected, false);
    assert.equal(disconnected.room.players.length, 2);

    const resumed = manager.resumeRoom({ token, socketId: 'p2-new' });
    assert.equal(resumed.room.players.length, 2);
    assert.equal(resumed.room.players[1].id, 'p2-new');
    assert.equal(resumed.room.players[1].connected, true);
    assert.equal(resumed.room.attemptedPlayerIds.includes('p2-new'), false);
    assert.ok(manager.buzz({ code, socketId: 'p2-new' }).room);
    assert.equal(manager.buzz({ code, socketId: 'p2' }).error, 'No formas parte de esta sala.');
});

test('preserves an answer attempt when the player reconnects', () => {
    const manager = new RoomManager(testFlags);
    const { code, players } = createPlayers(manager, 2);
    manager.startRoom({ code, socketId: 'p1' });
    manager.buzz({ code, socketId: 'p2' });
    manager.submitAnswer({ code, socketId: 'p2', answer: 'Respuesta incorrecta' });
    manager.disconnect('p2');

    const resumed = manager.resumeRoom({ token: players[1].sessionToken, socketId: 'p2-new' });
    assert.equal(resumed.room.attemptedPlayerIds.includes('p2-new'), true);
    assert.match(manager.buzz({ code, socketId: 'p2-new' }).error, /cola/);
});

test('removes disconnected sessions after the grace period expires', async () => {
    const manager = new RoomManager(testFlags, { reconnectGraceMs: 15 });
    const host = manager.createRoom({ name: 'Ana', socketId: 'p1' });
    const { code, sessionToken } = host;

    manager.disconnect('p1');
    await new Promise(resolve => setTimeout(resolve, 30));

    assert.equal(manager.rooms.has(code), false);
    assert.match(manager.resumeRoom({ token: sessionToken, socketId: 'p1-new' }).error, /No se encontró/);
});

test('moves host on disconnect and reports the final winner', () => {
    const manager = new RoomManager([{ name: 'España', url: '/flags/es.webp' }]);
    const { code } = createPlayers(manager, 3);
    manager.disconnect('p1');
    assert.equal(manager.rooms.get(code).hostId, 'p2');
    assert.equal(manager.rooms.get(code).players[0].connected, false);
    manager.startRoom({ code, socketId: 'p2' });
    manager.buzz({ code, socketId: 'p2' });
    manager.submitAnswer({ code, socketId: 'p2', answer: 'España' });
    const finished = manager.nextRound({ code, socketId: 'p2' });
    assert.equal(finished.room.phase, 'finished');
    assert.match(finished.room.roundMessage, /Jugador 2 gana/);
});
