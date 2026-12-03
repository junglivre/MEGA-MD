import store from '../lib/lightweight_store.js';
import { StatsFmError, validateStatsFmUsername } from '../lib/statsfm.js';

export default {
    command: 'setstatsfm',
    aliases: ['sfset'],
    category: 'music',
    description: 'Set your stats.fm username',
    usage: '.setstatsfm <username>',
    async handler(sock, message, args, context) {
        const { chatId, senderId, channelInfo, t } = context;
        const username = args[0]?.trim().replace(/^@/, '');
        if (!username)
            return sock.sendMessage(chatId, { text: `📝 ${t('p.statsfm.setUsage')}`, ...channelInfo }, { quoted: message });
        try {
            const verified = await validateStatsFmUsername(username);
            await store.saveUserSetting(senderId, 'statsFmUsername', verified);
            await sock.sendMessage(chatId, { text: `✅ ${t('p.statsfm.setSuccess', { username: verified })}`, ...channelInfo }, { quoted: message });
        }
        catch (error) {
            const key = error instanceof StatsFmError && error.code === 'INVALID_USERNAME' ? 'invalidUsername' : 'failed';
            await sock.sendMessage(chatId, { text: `❌ ${t(`p.statsfm.${key}`)}`, ...channelInfo }, { quoted: message });
        }
    }
};
