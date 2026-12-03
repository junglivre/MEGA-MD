import store from '../lib/lightweight_store.js';

export default {
    command: 'unsetstatsfm',
    aliases: ['sfunset'],
    category: 'music',
    description: 'Remove your stats.fm username',
    usage: '.unsetstatsfm',
    async handler(sock, message, args, context) {
        const { chatId, senderId, channelInfo, t } = context;
        const current = await store.getUserSetting(senderId, 'statsFmUsername');
        if (!current)
            return sock.sendMessage(chatId, { text: `ℹ️ ${t('p.statsfm.notConfigured')}`, ...channelInfo }, { quoted: message });
        await store.saveUserSetting(senderId, 'statsFmUsername', null);
        return sock.sendMessage(chatId, { text: `✅ ${t('p.statsfm.unsetSuccess')}`, ...channelInfo }, { quoted: message });
    }
};
