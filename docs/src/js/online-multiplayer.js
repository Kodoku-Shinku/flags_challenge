import { isValidAnswerInput } from './utils.js';

const socket = globalThis.io();
const byId = id => document.getElementById(id);
const elements = {
    setup: byId('lobbySetup'), roomLobby: byId('roomLobby'), gameArea: byId('gameArea'),
    name: byId('playerNameInput'), roomCode: byId('roomCodeInput'),
    create: byId('createRoomButton'), join: byId('joinRoomButton'), start: byId('startButton'),
    leave: byId('leaveRoomButton'), copy: byId('copyRoomCodeButton'), codeDisplay: byId('roomCodeDisplay'),
    roomStatus: byId('roomStatus'), playerList: byId('playerList'), gamePlayerList: byId('gamePlayerList'),
    roundLabel: byId('roundLabel'), queueStatus: byId('queueStatus'), flag: byId('flagImage'),
    roundMessage: byId('roundMessage'), buzz: byId('buzzButton'), answer: byId('answerInput'),
    submit: byId('submitAnswerButton'), next: byId('nextFlagButton'), result: byId('result'),
    flagName: byId('flagName'), connection: byId('connectionMessage')
};

let playerId = null;
let roomCode = null;
let lastRound = 0;
const sessionStorageKey = 'flagquest:sessionToken';

function showMessage(message, type = 'info') {
    elements.connection.textContent = message;
    elements.connection.dataset.type = type;
}

function emitWithAck(event, payload) {
    const args = payload === undefined ? [] : [payload];
    return new Promise(resolve => socket.timeout(7000).emit(event, ...args, (error, response) => {
        if (error) resolve({
            error: 'El servidor no respondió. Comprueba tu conexión e inténtalo de nuevo.',
            timedOut: true
        });
        else resolve(response || {});
    }));
}

async function runAction(event, payload) {
    const response = await emitWithAck(event, payload);
    if (response.error) showMessage(response.error, 'error');
    else showMessage('', '');
    return response;
}

function playerCard(player, index, state) {
    const card = document.createElement('article');
    card.className = 'online-player-card';
    if (state.currentPlayerId === player.id) card.classList.add('is-answering');
    if (state.attemptedPlayerIds.includes(player.id)) card.classList.add('has-attempted');
    const identity = document.createElement('div');
    identity.className = 'online-player-identity';
    const number = document.createElement('span');
    number.className = 'online-player-number';
    number.textContent = String(index + 1).padStart(2, '0');
    const name = document.createElement('strong');
    name.textContent = `${player.name}${player.id === playerId ? ' (tú)' : ''}`;
    identity.append(number, name);
    if (player.isHost) {
        const host = document.createElement('span');
        host.className = 'host-badge';
        host.textContent = 'ANFITRIÓN';
        identity.append(host);
    }
    const score = document.createElement('strong');
    score.className = 'online-score';
    score.textContent = `${player.score} pts`;
    card.append(identity, score);
    if (!player.connected) {
        const status = document.createElement('span');
        status.className = 'muted';
        status.textContent = 'Desconectado · puede volver durante 10 min';
        card.append(status);
    }
    if (state.phase !== 'lobby') {
        const flags = document.createElement('div');
        flags.className = 'online-collected';
        flags.setAttribute('aria-label', `${player.collected.length} banderas ganadas`);
        for (const collected of player.collected.slice(-12)) {
            const image = document.createElement('img');
            image.src = collected.url;
            image.alt = collected.name;
            image.title = collected.name;
            flags.append(image);
        }
        card.append(flags);
    }
    return card;
}

function renderLobby(state) {
    elements.codeDisplay.textContent = state.code;
    elements.playerList.replaceChildren(...state.players.map((player, index) => playerCard(player, index, state)));
    elements.start.hidden = !state.players.some(player => player.id === playerId && player.isHost);
    elements.start.disabled = state.players.length < 2 || state.phase !== 'lobby';
    elements.start.textContent = state.phase === 'lobby' ? `Comenzar (${state.players.length}/6)` : 'Partida iniciada';
    const waitingText = state.players.length < 2 ? 'Esperando al menos otro jugador…' : 'Ya podéis empezar.';
    elements.roomStatus.textContent = state.phase === 'lobby'
        ? `${state.players.length}/6 jugadores. ${waitingText}`
        : 'Partida en curso.';
}

function renderGame(state) {
    elements.gamePlayerList.replaceChildren(...state.players.map((player, index) => playerCard(player, index, state)));
    elements.roundLabel.textContent = state.phase === 'finished'
        ? `PARTIDA TERMINADA · ${state.totalRounds} BANDERAS`
        : `RONDA ${state.round} DE ${state.totalRounds}`;
    elements.flag.hidden = !state.flag;
    if (state.flag) elements.flag.src = state.flag.url;
    elements.roundMessage.textContent = state.roundMessage;
    const ownTurn = state.currentPlayerId === playerId;
    const alreadyTried = state.attemptedPlayerIds.includes(playerId);
    elements.buzz.hidden = state.phase !== 'playing';
    elements.buzz.disabled = state.phase !== 'playing' || alreadyTried || state.queue.some(item => item.playerId === playerId);
    const queuedPlayer = state.queue.find(item => item.playerId === playerId);
    let buzzLabel = '⚡ Tomar turno';
    if (queuedPlayer) buzzLabel = `En cola · posición ${queuedPlayer.position}`;
    else if (alreadyTried) buzzLabel = 'Ya respondiste esta bandera';
    elements.buzz.textContent = buzzLabel;
    elements.answer.disabled = !ownTurn;
    elements.submit.disabled = !ownTurn;
    if (ownTurn) elements.answer.focus({ preventScroll: true });
    const queueNames = state.queue.map(item => `${item.position}. ${item.name}`).join(' → ');
    let queueStatus = '';
    if (queueNames) queueStatus = `Cola: ${queueNames}`;
    else if (state.phase === 'playing') queueStatus = 'Aún no hay jugadores en la cola';
    elements.queueStatus.textContent = queueStatus;
    elements.next.hidden = !(state.phase === 'round-result' && state.hostId === playerId);
    elements.next.textContent = state.round >= state.totalRounds ? 'Ver resultado final →' : 'Siguiente bandera →';
    elements.result.textContent = state.phase === 'round-result' ? state.roundMessage : '';
    elements.flagName.textContent = state.answer ? `Respuesta: ${state.answer}` : '';

    if (state.round !== lastRound) {
        lastRound = state.round;
        elements.answer.value = '';
    }
}

function renderRoom(state) {
    elements.setup.hidden = true;
    elements.roomLobby.hidden = false;
    elements.gameArea.hidden = state.phase === 'lobby';
    renderLobby(state);
    if (state.phase !== 'lobby') renderGame(state);
}

function joinSuccessful(response) {
    if (response.error) return showMessage(response.error, 'error');
    playerId = response.playerId;
    roomCode = response.room.code;
    localStorage.setItem(sessionStorageKey, response.sessionToken);
    elements.setup.hidden = true;
    showMessage('Sala conectada. Comparte el código con tus amigos.', 'success');
    renderRoom(response.room);
}

async function leaveRoom() {
    const response = await emitWithAck('room:leave');
    if (response.error) {
        showMessage(response.error, 'error');
        return false;
    }
    localStorage.removeItem(sessionStorageKey);
    playerId = null;
    roomCode = null;
    return true;
}

async function resumeSavedSession() {
    const token = localStorage.getItem(sessionStorageKey);
    if (!token) return;
    const response = await emitWithAck('room:resume', { token });
    if (response.error) {
        if (!response.timedOut) localStorage.removeItem(sessionStorageKey);
        showMessage(response.error, 'error');
        return;
    }
    joinSuccessful(response);
    showMessage('Sesión recuperada. Ya estás de vuelta en la partida.', 'success');
}

elements.create.addEventListener('click', async () => {
    const response = await emitWithAck('room:create', { name: elements.name.value });
    joinSuccessful(response);
});
elements.join.addEventListener('click', async () => {
    const response = await emitWithAck('room:join', { name: elements.name.value, code: elements.roomCode.value });
    joinSuccessful(response);
});
elements.roomCode.addEventListener('input', () => {
    elements.roomCode.value = elements.roomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
});
elements.name.addEventListener('keydown', event => {
    if (event.key === 'Enter') elements.create.click();
});
elements.roomCode.addEventListener('keydown', event => {
    if (event.key === 'Enter') elements.join.click();
});
elements.start.addEventListener('click', () => runAction('game:start'));
elements.buzz.addEventListener('click', () => runAction('game:buzz'));
elements.submit.addEventListener('click', async () => {
    const answer = elements.answer.value;
    if (!isValidAnswerInput(answer)) return showMessage('Usa solo letras, espacios, guiones y apóstrofes.', 'error');
    const response = await runAction('game:answer', answer);
    if (!response.error) elements.answer.value = '';
});
elements.answer.addEventListener('keydown', event => {
    if (event.key === 'Enter') elements.submit.click();
});
elements.next.addEventListener('click', () => runAction('game:next'));
elements.leave.addEventListener('click', async () => {
    if (await leaveRoom()) globalThis.location.reload();
});
document.addEventListener('click', event => {
    if (!(event.target instanceof Element) || event.button !== 0
        || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || link.target === '_blank' || link.hasAttribute('download') || !playerId) return;
    const destination = new URL(link.href, globalThis.location.href);
    if (destination.origin !== globalThis.location.origin
        || destination.pathname === globalThis.location.pathname) return;
    event.preventDefault();
    void leaveRoom().then(left => {
        if (left) globalThis.location.assign(destination.href);
    });
});
elements.copy.addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(roomCode);
        showMessage('Código copiado al portapapeles.', 'success');
    } catch {
        showMessage(`Comparte este código: ${roomCode}`, 'info');
    }
});

socket.on('connect', () => {
    if (localStorage.getItem(sessionStorageKey)) resumeSavedSession();
    else showMessage('Conectado al servidor multijugador.', 'success');
});
socket.on('disconnect', () => showMessage('Conexión interrumpida. Volveremos a intentar recuperar tu partida.', 'error'));
socket.on('connect_error', () => showMessage('No se pudo conectar al servidor. Verifica la dirección y que esté en línea.', 'error'));
socket.on('room:update', state => {
    if (!state) {
        localStorage.removeItem(sessionStorageKey);
        return showMessage('La sala se cerró porque no quedan jugadores.', 'error');
    }
    renderRoom(state);
});

if (socket.connected) {
    if (localStorage.getItem(sessionStorageKey)) resumeSavedSession();
    else showMessage('Conectado al servidor multijugador.', 'success');
}
