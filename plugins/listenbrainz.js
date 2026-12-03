import store from '../lib/lightweight_store.js';
import { getListenBrainzTrack, ListenBrainzError, renderListenBrainzCard } from '../lib/listenbrainz.js';

export default {
    command: 'listenbrainz',
    aliases: ['lb'],
    category: 'music',
    description: 'Show your latest ListenBrainz scrobble',
    usage: '.listenbrainz',
    async handler(sock, message, args, context) {
        const { chatId, senderId, channelInfo, t } = context;
        const username = await store.getUserSetting(senderId, 'listenBrainzUsername');
        if (!username)
            return sock.sendMessage(chatId, { text: `📝 ${t('p.listenbrainz.noUsername')}`, ...channelInfo }, { quoted: message });
        try {
            const track = await getListenBrainzTrack(username);
            const image = await renderListenBrainzCard(track, {
                nowPlaying: t('p.listenbrainz.isListening'),
                lastPlayed: t('p.listenbrainz.wasListening')
            });
            await sock.sendMessage(chatId, { image, ...channelInfo }, { quoted: message });
        }
        catch (error) {
            console.error('[LISTENBRAINZ]', error.message);
            const key = error instanceof ListenBrainzError && error.code === 'NO_SCROBBLES' ? 'noScrobbles'
                : error instanceof ListenBrainzError && error.code === 'INVALID_USERNAME' ? 'invalidUsername'
                    : 'failed';
            await sock.sendMessage(chatId, { text: `❌ ${t(`p.listenbrainz.${key}`)}`, ...channelInfo }, { quoted: message });
        }
    }
};
