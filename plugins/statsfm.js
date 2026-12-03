import store from '../lib/lightweight_store.js';
import { getStatsFmTrack, renderStatsFmCard, StatsFmError } from '../lib/statsfm.js';

export default {
    command: 'statsfm',
    aliases: ['sf'],
    category: 'music',
    description: 'Show your latest stats.fm scrobble',
    usage: '.statsfm',
    async handler(sock, message, args, context) {
        const { chatId, senderId, channelInfo, t } = context;
        const username = await store.getUserSetting(senderId, 'statsFmUsername');
        if (!username)
            return sock.sendMessage(chatId, { text: `📝 ${t('p.statsfm.noUsername')}`, ...channelInfo }, { quoted: message });
        try {
            const track = await getStatsFmTrack(username);
            const image = await renderStatsFmCard(track, {
                nowPlaying: t('p.statsfm.isListening'),
                lastPlayed: t('p.statsfm.wasListening'),
                plays: t('p.statsfm.plays')
            });
            await sock.sendMessage(chatId, { image, ...channelInfo }, { quoted: message });
        }
        catch (error) {
            console.error('[STATSFM]', error.message);
            const key = error instanceof StatsFmError && error.code === 'NO_SCROBBLES' ? 'noScrobbles'
                : error instanceof StatsFmError && error.code === 'INVALID_USERNAME' ? 'invalidUsername'
                    : 'failed';
            await sock.sendMessage(chatId, { text: `❌ ${t(`p.statsfm.${key}`)}`, ...channelInfo }, { quoted: message });
        }
    }
};
