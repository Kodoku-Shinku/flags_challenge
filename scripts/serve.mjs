import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { RoomManager } from './rooms.js';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const docsRoot = resolve(projectRoot, 'docs');
const host = process.env.HOST || '0.0.0.0';
const requestedPort = Number.parseInt(process.env.PORT || '4173', 10);

if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) {
    throw new Error('PORT debe ser un número entre 0 y 65535.');
}

const contentTypes = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.jpg': 'image/jpeg',
    '.js': 'text/javascript; charset=utf-8',
    '.mp3': 'audio/mpeg',
    '.png': 'image/png',
    '.webp': 'image/webp'
};

const server = createServer(async (request, response) => {
    if (new URL(request.url, 'http://localhost').pathname.startsWith('/socket.io/')) return;
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { Allow: 'GET, HEAD' }).end('Método no permitido');
        return;
    }

    let pathname;
    try {
        pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
        response.writeHead(400).end('URL no válida');
        return;
    }

    if (pathname === '/') pathname = '/index.html';
    const filePath = resolve(docsRoot, `.${pathname}`);
    if (filePath !== docsRoot && !filePath.startsWith(`${docsRoot}${sep}`)) {
        response.writeHead(403).end('Acceso denegado');
        return;
    }

    try {
        const fileInfo = await stat(filePath);
        if (!fileInfo.isFile()) throw new Error('No es un archivo');
        response.writeHead(200, {
            'Content-Length': fileInfo.size,
            'Content-Type': contentTypes[extname(filePath).toLowerCase()] || 'application/octet-stream',
            'X-Content-Type-Options': 'nosniff'
        });
        if (request.method === 'HEAD') response.end();
        else createReadStream(filePath).pipe(response);
    } catch {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado');
    }
});

const io = new Server(server, { maxHttpBufferSize: 10_000 });
const rooms = new RoomManager();

function sendRoomUpdate(code) {
    const room = rooms.rooms.get(code);
    if (room) io.to(code).emit('room:update', rooms.publicRoom(room));
}

rooms.onDisconnectExpired = code => {
    const room = rooms.rooms.get(code);
    io.to(code).emit('room:update', room ? rooms.publicRoom(room) : null);
};

io.on('connection', socket => {
    socket.on('room:create', (payload, callback = () => {}) => {
        const result = rooms.createRoom({ name: payload?.name, socketId: socket.id });
        if (result.error) return callback({ error: result.error });
        socket.data.roomCode = result.room.code;
        socket.join(result.room.code);
        callback({ room: result.room, playerId: socket.id, sessionToken: result.sessionToken });
        sendRoomUpdate(result.room.code);
    });

    socket.on('room:join', (payload, callback = () => {}) => {
        const result = rooms.joinRoom({ code: payload?.code, name: payload?.name, socketId: socket.id });
        if (result.error) return callback({ error: result.error });
        socket.data.roomCode = result.room.code;
        socket.join(result.room.code);
        callback({ room: result.room, playerId: socket.id, sessionToken: result.sessionToken });
        sendRoomUpdate(result.room.code);
    });

    socket.on('room:resume', (payload, callback = () => {}) => {
        const result = rooms.resumeRoom({ token: payload?.token, socketId: socket.id });
        if (result.error) return callback({ error: result.error });
        socket.data.roomCode = result.room.code;
        socket.join(result.room.code);
        callback({ room: result.room, playerId: socket.id, sessionToken: result.sessionToken });
        sendRoomUpdate(result.room.code);
    });

    socket.on('room:leave', (callback = () => {}) => {
        const result = rooms.leave(socket.id);
        if (!result) return callback({ error: 'No formas parte de una sala.' });
        socket.leave(result.code);
        delete socket.data.roomCode;
        callback({ ok: true });
        if (result.room) io.to(result.code).emit('room:update', result.room);
    });

    socket.on('game:start', (callback = () => {}) => {
        const result = rooms.startRoom({ code: socket.data.roomCode, socketId: socket.id });
        if (result.error) return callback({ error: result.error });
        callback({ ok: true });
        sendRoomUpdate(socket.data.roomCode);
    });

    socket.on('game:buzz', (callback = () => {}) => {
        const result = rooms.buzz({ code: socket.data.roomCode, socketId: socket.id });
        if (result.error) return callback({ error: result.error });
        callback({ ok: true });
        sendRoomUpdate(socket.data.roomCode);
    });

    socket.on('game:answer', (answer, callback = () => {}) => {
        const result = rooms.submitAnswer({ code: socket.data.roomCode, socketId: socket.id, answer });
        if (result.error) return callback({ error: result.error });
        callback({ ok: true, correct: result.correct });
        sendRoomUpdate(socket.data.roomCode);
    });

    socket.on('game:next', (callback = () => {}) => {
        const result = rooms.nextRound({ code: socket.data.roomCode, socketId: socket.id });
        if (result.error) return callback({ error: result.error });
        callback({ ok: true });
        sendRoomUpdate(socket.data.roomCode);
    });

    socket.on('disconnect', () => {
        const result = rooms.disconnect(socket.id);
        if (!result) return;
        if (result.room) io.to(result.code).emit('room:update', result.room);
    });
});

server.listen(requestedPort, host, () => {
    const address = server.address();
    console.log(`Juego disponible en http://127.0.0.1:${address.port}/`);
    console.log('Para otros dispositivos de tu red local, usa la IP de esta computadora.');
    console.log('Presiona Ctrl+C para detener el servidor.');
});
