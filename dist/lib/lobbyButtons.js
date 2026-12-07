"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleButton = handleButton;
const LobbyManager_1 = require("./LobbyManager");
// Serialize mutations and message edits so an older roster cannot overwrite a newer one.
const pending = new Map();
function handleButton(interaction) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        try {
            const [action, lobbyId] = interaction.customId.split(':');
            if (!lobbyId || (action !== 'join' && action !== 'leave'))
                return;
            yield interaction.deferUpdate();
            const previous = (_a = pending.get(lobbyId)) !== null && _a !== void 0 ? _a : Promise.resolve();
            const current = previous.catch(() => { }).then(() => __awaiter(this, void 0, void 0, function* () {
                const lobby = LobbyManager_1.lobbyManager.get(lobbyId);
                const respond = (content) => interaction.followUp({ content, ephemeral: true });
                if (!lobby) {
                    yield respond('This lobby is no longer active.');
                    return;
                }
                const joined = lobby.players.includes(interaction.user.id);
                if (action === 'join' && joined) {
                    yield respond('You are already in this lobby.');
                    return;
                }
                if (action === 'join' && lobby.players.length >= lobby.size) {
                    yield respond('This lobby is full.');
                    return;
                }
                if (action === 'leave' && !joined) {
                    yield respond('You are not in this lobby.');
                    return;
                }
                const channel = yield interaction.client.channels.fetch(lobby.channelId);
                if (!(channel === null || channel === void 0 ? void 0 : channel.isTextBased()))
                    throw new Error('Lobby channel is unavailable');
                const msg = yield channel.messages.fetch(lobby.id);
                if (LobbyManager_1.lobbyManager.get(lobbyId) !== lobby) {
                    yield respond('This lobby is no longer active.');
                    return;
                }
                const players = action === 'join'
                    ? [...lobby.players, interaction.user.id]
                    : lobby.players.filter(id => id !== interaction.user.id);
                const becameFull = action === 'join' && lobby.players.length < lobby.size && players.length === lobby.size;
                const embed = msg.embeds[0].toJSON();
                embed.title = `${lobby.game.toUpperCase()} lobby (${players.length}/${lobby.size})`;
                embed.description = players.map(id => `<@${id}>${id === lobby.creatorId ? ' *(creator)*' : ''}`).join('\n') || '*Empty*';
                // Commit state only after the visible roster update succeeds.
                yield msg.edit({ embeds: [embed], allowedMentions: { parse: [] } });
                if (LobbyManager_1.lobbyManager.get(lobbyId) !== lobby)
                    return;
                lobby.players = players;
                if (becameFull && channel.isSendable()) {
                    yield channel.send({
                        content: `🚀  Lobby full! ${players.map(id => `<@${id}>`).join(' ')}`,
                        allowedMentions: { parse: [], users: players },
                    });
                }
            }));
            pending.set(lobbyId, current);
            try {
                yield current;
            }
            finally {
                if (pending.get(lobbyId) === current)
                    pending.delete(lobbyId);
            }
        }
        catch (error) {
            console.error('Button handler error:', error);
            if (interaction.deferred || interaction.replied) {
                yield interaction.followUp({ content: 'Could not complete the lobby update. Please check the roster and try again.', ephemeral: true })
                    .catch(error => console.error('Button error response failed:', error));
            }
        }
    });
}
