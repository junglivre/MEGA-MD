import store from '../lib/lightweight_store.js';

export default {
    command: 'unsetlistenbrainz',
    aliases: ['lbunset'],
    category: 'music',
    description: 'Remove your ListenBrainz username',
    usage: '.unsetlistenbrainz',
    async handler(sock, message, args, context) {
        const { chatId, senderId, channelInfo, t } = context;
        const current = await store.getUserSetting(senderId, 'listenBrainzUsername');
        if (!current)
            return sock.sendMessage(chatId, { text: `ℹ️ ${t('p.listenbrainz.notConfigured')}`, ...channelInfo }, { quoted: message });
        await store.saveUserSetting(senderId, 'listenBrainzUsername', null);
        return sock.sendMessage(chatId, { text: `✅ ${t('p.listenbrainz.unsetSuccess')}`, ...channelInfo }, { quoted: message });
    }
};
