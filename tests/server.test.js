import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { io as createClient } from 'socket.io-client';
import { flags } from '../docs/src/js/flags.js';

function waitForServer(child) {
    return new Promise((resolve, reject) => {
        let output = '';
        const timeout = setTimeout(() => reject(new Error('El servidor no inició a tiempo.')), 8000);
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', chunk => {
            output += chunk;
            const match = /http:\/\/127\.0\.0\.1:(\d+)/.exec(output);
            if (!match) return;
            clearTimeout(timeout);
            resolve(Number(match[1]));
        });
        child.once('error', error => {
            clearTimeout(timeout);
            reject(error);
        });
        child.stderr.on('data', chunk => { output += chunk; });
    });
}

function emitAck(socket, event, ...args) {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Timeout en ${event}`)), 4000);
        socket.emit(event, ...args, response => {
            clearTimeout(timeout);
            resolve(response);
        });
    });
}

test('Socket.IO conecta clientes separados y mantiene el turno y respuesta en servidor', async t => {
    const child = spawn(process.execPath, ['scripts/serve.mjs'], {
        env: { ...process.env, HOST: '127.0.0.1', PORT: '0' },
        stdio: ['ignore', 'pipe', 'pipe']
    });
    const port = await waitForServer(child);
    const clients = [createClient(`http://127.0.0.1:${port}`), createClient(`http://127.0.0.1:${port}`)];
    t.after(() => {
        clients.forEach(client => client.close());
        child.kill();
    });
    await Promise.all(clients.map(client => once(client, 'connect')));

    const host = await emitAck(clients[0], 'room:create', { name: 'Anfitrión' });
    assert.ok(host.room.code);
    assert.ok(host.sessionToken);
    const guest = await emitAck(clients[1], 'room:join', { code: host.room.code, name: 'Invitado' });
    assert.equal(guest.room.players.length, 2);
    assert.ok(guest.sessionToken);
    const statePromise = new Promise(resolve => {
        const timer = setTimeout(() => resolve(null), 3000);
        clients[0].on('room:update', function onUpdate(state) {
            if (state.phase !== 'playing') return;
            clearTimeout(timer);
            clients[0].off('room:update', onUpdate);
            resolve(state);
        });
    });
    assert.equal((await emitAck(clients[0], 'game:start')).ok, true);
    const runningState = await statePromise;
    assert.ok(runningState);
    const answer = flags.find(flag => flag.url === runningState.flag.url)?.name;
    assert.ok(answer);
    assert.equal((await emitAck(clients[0], 'game:buzz')).ok, true);
    assert.equal((await emitAck(clients[1], 'game:buzz')).ok, true);
    assert.equal((await emitAck(clients[0], 'game:answer', 'Respuesta equivocada')).correct, false);
    assert.equal((await emitAck(clients[1], 'game:answer', answer)).correct, true);

    const disconnectedState = new Promise(resolve => {
        const timer = setTimeout(() => resolve(null), 3000);
        clients[0].on('room:update', function onUpdate(state) {
            const guestPlayer = state.players.find(player => player.name === 'Invitado');
            if (guestPlayer?.connected !== false) return;
            clearTimeout(timer);
            clients[0].off('room:update', onUpdate);
            resolve(state);
        });
    });
    clients[1].disconnect();
    const afterDisconnect = await disconnectedState;
    assert.ok(afterDisconnect);
    assert.equal(afterDisconnect.players.length, 2);

    const returningClient = createClient(`http://127.0.0.1:${port}`);
    clients.push(returningClient);
    await once(returningClient, 'connect');
    const resumed = await emitAck(returningClient, 'room:resume', { token: guest.sessionToken });
    assert.equal(resumed.room.players.length, 2);
    assert.equal(resumed.room.players.find(player => player.name === 'Invitado').connected, true);

    assert.equal((await emitAck(clients[0], 'room:leave')).ok, true);
    assert.equal((await emitAck(returningClient, 'room:leave')).ok, true);
    const staleSession = await emitAck(clients[0], 'room:resume', { token: guest.sessionToken });
    assert.match(staleSession.error, /No se encontró/);
});
