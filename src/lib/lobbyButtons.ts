import { ButtonInteraction } from 'discord.js';
import { lobbyManager } from './LobbyManager';

// Serialize mutations and message edits so an older roster cannot overwrite a newer one.
const pending = new Map<string, Promise<void>>();

export async function handleButton(interaction: ButtonInteraction): Promise<void> {
  try {
    const [action, lobbyId] = interaction.customId.split(':');
    if (!lobbyId || (action !== 'join' && action !== 'leave')) return;
    await interaction.deferUpdate();
    const previous = pending.get(lobbyId) ?? Promise.resolve();
    const current = previous.catch(() => {}).then(async () => {
      const lobby = lobbyManager.get(lobbyId);
      const respond = (content: string) => interaction.followUp({ content, ephemeral: true });
      if (!lobby) { await respond('This lobby is no longer active.'); return; }
      const joined = lobby.players.includes(interaction.user.id);
      if (action === 'join' && joined) { await respond('You are already in this lobby.'); return; }
      if (action === 'join' && lobby.players.length >= lobby.size) { await respond('This lobby is full.'); return; }
      if (action === 'leave' && !joined) { await respond('You are not in this lobby.'); return; }

      const channel = await interaction.client.channels.fetch(lobby.channelId);
      if (!channel?.isTextBased()) throw new Error('Lobby channel is unavailable');
      const msg = await channel.messages.fetch(lobby.id);
      if (lobbyManager.get(lobbyId) !== lobby) { await respond('This lobby is no longer active.'); return; }
      const players = action === 'join'
        ? [...lobby.players, interaction.user.id]
        : lobby.players.filter(id => id !== interaction.user.id);
      const becameFull = action === 'join' && lobby.players.length < lobby.size && players.length === lobby.size;
      const embed = msg.embeds[0].toJSON();
      embed.title = `${lobby.game.toUpperCase()} lobby (${players.length}/${lobby.size})`;
      embed.description = players.map(id => `<@${id}>${id === lobby.creatorId ? ' *(creator)*' : ''}`).join('\n') || '*Empty*';
      // Commit state only after the visible roster update succeeds.
      await msg.edit({ embeds: [embed], allowedMentions: { parse: [] } });
      if (lobbyManager.get(lobbyId) !== lobby) return;
      lobby.players = players;
      if (becameFull && channel.isSendable()) {
        await channel.send({
          content: `🚀  Lobby full! ${players.map(id => `<@${id}>`).join(' ')}`,
          allowedMentions: { parse: [], users: players },
        });
      }
    });
    pending.set(lobbyId, current);
    try { await current; }
    finally { if (pending.get(lobbyId) === current) pending.delete(lobbyId); }
  } catch (error) {
    console.error('Button handler error:', error);
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: 'Could not complete the lobby update. Please check the roster and try again.', ephemeral: true })
        .catch(error => console.error('Button error response failed:', error));
    }
  }
}
