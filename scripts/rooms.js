import { flags } from '../docs/src/js/flags.js';
import { isValidAnswerInput, normalizeAnswer } from '../docs/src/js/utils.js';

const MAX_PLAYERS = 6;
const MIN_PLAYERS = 2;
const ROOM_CODE_CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function cleanName(value) {
    return String(value || '').trim().replace(/\s+/g, ' ').slice(0, 24);
}

function createCode() {
    let code = '';
    for (let index = 0; index < 5; index += 1) {
        code += ROOM_CODE_CHARACTERS[Math.floor(Math.random() * ROOM_CODE_CHARACTERS.length)];
    }
    return code;
}

function shuffledFlags(sourceFlags) {
    const deck = [...sourceFlags];
    for (let index = deck.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [deck[index], deck[swapIndex]] = [deck[swapIndex], deck[index]];
    }
    return deck;
}

export class RoomManager {
    constructor(sourceFlags = flags) {
        this.sourceFlags = sourceFlags;
        this.rooms = new Map();
    }

    createRoom({ name, socketId }) {
        const playerName = cleanName(name);
        if (!playerName) return { error: 'Escribe tu nombre para crear la sala.' };
        let code = createCode();
        while (this.rooms.has(code)) code = createCode();
        const room = {
            code,
            hostId: socketId,
            players: [{ id: socketId, name: playerName, score: 0, collected: [], connected: true }],
            phase: 'lobby',
            deck: [],
            round: 0,
            currentFlag: null,
            buzzQueue: [],
            attempted: new Set(),
            roundMessage: ''
        };
        this.rooms.set(code, room);
        return { room: this.publicRoom(room), playerId: socketId };
    }

    joinRoom({ code, name, socketId }) {
        const room = this.rooms.get(String(code || '').trim().toUpperCase());
        const playerName = cleanName(name);
        if (!playerName) return { error: 'Escribe tu nombre para entrar en la sala.' };
        if (!room) return { error: 'No encontramos esa sala. Revisa el código.' };
        if (room.phase !== 'lobby') return { error: 'La partida ya comenzó; no se pueden añadir jugadores.' };
        if (room.players.length >= MAX_PLAYERS) return { error: 'La sala está completa (máximo 6 jugadores).' };
        if (room.players.some(player => player.name.toLocaleLowerCase() === playerName.toLocaleLowerCase())) {
            return { error: 'Ya hay alguien en la sala con ese nombre.' };
        }
        room.players.push({ id: socketId, name: playerName, score: 0, collected: [], connected: true });
        return { room: this.publicRoom(room), playerId: socketId };
    }

    startRoom({ code, socketId }) {
        const room = this.rooms.get(code);
        if (!room || room.hostId !== socketId) return { error: 'Solo quien creó la sala puede iniciar la partida.' };
        if (room.phase !== 'lobby') return { error: 'La partida ya está en curso.' };
        if (room.players.length < MIN_PLAYERS) return { error: 'Se necesitan al menos 2 jugadores para empezar.' };
        room.deck = shuffledFlags(this.sourceFlags);
        room.players.forEach(player => { player.score = 0; player.collected = []; });
        room.round = 0;
        this.openRound(room);
        return { room: this.publicRoom(room) };
    }

    buzz({ code, socketId }) {
        const room = this.rooms.get(code);
        const player = room?.players.find(item => item.id === socketId);
        if (room?.phase !== 'playing') return { error: 'No hay una ronda activa.' };
        if (!player) return { error: 'No formas parte de esta sala.' };
        if (room.attempted.has(socketId) || room.buzzQueue.includes(socketId)) {
            return { error: 'Ya tomaste turno o estás en la cola de esta bandera.' };
        }
        room.buzzQueue.push(socketId);
        return { room: this.publicRoom(room) };
    }

    submitAnswer({ code, socketId, answer }) {
        const room = this.rooms.get(code);
        if (room?.phase !== 'playing') return { error: 'No hay una ronda activa.' };
        if (room.buzzQueue[0] !== socketId) return { error: 'Espera a que sea tu turno para responder.' };
        const rawAnswer = String(answer ?? '').slice(0, 100);
        if (!isValidAnswerInput(rawAnswer)) return { error: 'Usa solo letras, espacios, guiones y apóstrofes.' };

        room.buzzQueue.shift();
        room.attempted.add(socketId);
        const player = room.players.find(item => item.id === socketId);
        const correct = normalizeAnswer(rawAnswer) === normalizeAnswer(room.currentFlag.name);
        if (correct) {
            player.score += 1;
            player.collected.push({ name: room.currentFlag.name, url: room.currentFlag.url });
            room.buzzQueue = [];
            room.phase = 'round-result';
            room.roundMessage = `¡${player.name} acertó!`;
        } else if (room.buzzQueue.length) {
            const nextPlayer = room.players.find(item => item.id === room.buzzQueue[0]);
            room.roundMessage = `Respuesta incorrecta. Ahora responde ${nextPlayer?.name || 'el siguiente jugador'}.`;
        } else if (room.attempted.size === room.players.length) {
            room.phase = 'round-result';
            room.roundMessage = `Se agotaron los intentos. La respuesta era ${room.currentFlag.name}.`;
        } else {
            room.roundMessage = 'Respuesta incorrecta. La bandera sigue abierta: ¡quien no haya respondido puede pulsar!';
        }
        return { correct, room: this.publicRoom(room), error: null };
    }

    nextRound({ code, socketId }) {
        const room = this.rooms.get(code);
        if (!room || room.hostId !== socketId) return { error: 'Solo quien creó la sala puede avanzar la partida.' };
        if (room.phase !== 'round-result') return { error: 'La ronda actual aún no ha terminado.' };
        if (room.round >= room.deck.length) {
            room.phase = 'finished';
            const highestScore = Math.max(...room.players.map(player => player.score));
            const winners = room.players.filter(player => player.score === highestScore).map(player => player.name);
            room.roundMessage = winners.length === 1
                ? `¡Partida terminada! ${winners[0]} gana con ${highestScore} aciertos.`
                : `¡Empate! ${winners.join(', ')} terminan con ${highestScore} aciertos.`;
            return { room: this.publicRoom(room) };
        }
        this.openRound(room);
        return { room: this.publicRoom(room) };
    }

    disconnect(socketId) {
        for (const [code, room] of this.rooms) {
            const index = room.players.findIndex(player => player.id === socketId);
            if (index === -1) continue;
            room.players.splice(index, 1);
            room.buzzQueue = room.buzzQueue.filter(id => id !== socketId);
            room.attempted.delete(socketId);
            if (room.hostId === socketId && room.players.length) room.hostId = room.players[0].id;
            if (room.players.length === 0) {
                this.rooms.delete(code);
                return { code, room: null };
            }
            if (room.phase === 'playing' && room.attempted.size === room.players.length && room.buzzQueue.length === 0) {
                room.phase = 'round-result';
                room.roundMessage = `Se agotaron los intentos. La respuesta era ${room.currentFlag.name}.`;
            }
            return { code, room: this.publicRoom(room) };
        }
        return null;
    }

    roomCodeFor(socketId) {
        for (const room of this.rooms.values()) {
            if (room.players.some(player => player.id === socketId)) return room.code;
        }
        return null;
    }

    publicRoom(room) {
        const currentPlayerId = room.buzzQueue[0] || null;
        return {
            code: room.code,
            hostId: room.hostId,
            phase: room.phase,
            round: room.round,
            totalRounds: room.deck.length,
            currentPlayerId,
            queue: room.buzzQueue.map((id, index) => ({
                playerId: id,
                name: room.players.find(player => player.id === id)?.name || 'Jugador',
                position: index + 1
            })),
            attemptedPlayerIds: [...room.attempted],
            roundMessage: room.roundMessage,
            flag: room.currentFlag ? { url: room.currentFlag.url } : null,
            answer: room.phase === 'round-result' || room.phase === 'finished' ? room.currentFlag?.name || null : null,
            players: room.players.map(player => ({
                id: player.id,
                name: player.name,
                score: player.score,
                collected: player.collected,
                isHost: player.id === room.hostId
            }))
        };
    }

    openRound(room) {
        room.currentFlag = room.deck[room.round];
        room.round += 1;
        room.phase = 'playing';
        room.buzzQueue = [];
        room.attempted = new Set();
        room.roundMessage = 'Pulsa “Tomar turno” para entrar en la cola de respuesta.';
    }
}
