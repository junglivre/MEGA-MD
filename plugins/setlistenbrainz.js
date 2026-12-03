import store from '../lib/lightweight_store.js';
import { ListenBrainzError, validateListenBrainzUsername } from '../lib/listenbrainz.js';

export default {
    command: 'setlistenbrainz',
    aliases: ['lbset'],
    category: 'music',
    description: 'Set your ListenBrainz username',
    usage: '.setlistenbrainz <username>',
    async handler(sock, message, args, context) {
        const { chatId, senderId, channelInfo, t } = context;
        const username = args[0]?.trim().replace(/^@/, '');
        if (!username)
            return sock.sendMessage(chatId, { text: `📝 ${t('p.listenbrainz.setUsage')}`, ...channelInfo }, { quoted: message });
        try {
            const verified = await validateListenBrainzUsername(username);
            await store.saveUserSetting(senderId, 'listenBrainzUsername', verified);
            await sock.sendMessage(chatId, { text: `✅ ${t('p.listenbrainz.setSuccess', { username: verified })}`, ...channelInfo }, { quoted: message });
        }
        catch (error) {
            const key = error instanceof ListenBrainzError && error.code === 'INVALID_USERNAME' ? 'invalidUsername' : 'failed';
            await sock.sendMessage(chatId, { text: `❌ ${t(`p.listenbrainz.${key}`)}`, ...channelInfo }, { quoted: message });
        }
    }
};
