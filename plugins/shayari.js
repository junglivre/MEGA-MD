export default {
    command: 'shayari',
    aliases: ['poetry', 'shayar'],
    category: 'quotes',
    description: 'Get a random shayari',
    usage: '.shayari',
    async handler(sock, message, args, context) {
        const chatId = context.chatId || message.key.remoteJid;
        const { t } = context;
        try {
            const response = await fetch('https://shizoapi.onrender.com/api/texts/shayari?apikey=shizo');
            const data = await response.json();
            if (!data || !data.result) {
                throw new Error('Invalid response from API');
            }
            const prefix = context.config?.prefix || '.';
            await sock.sendMessage(chatId, {
                text: `${data.result}\n\n${t('p.shayari.buttonShayari')}: \`${prefix}shayari\`\n` +
                    `${t('p.shayari.buttonRoseDay')}: \`${prefix}roseday\``
            }, { quoted: message });
        }
        catch (error) {
            console.error('Shayari Command Error:', error);
            await sock.sendMessage(chatId, {
                text: `❌ ${t('p.shayari.failed')}`,
            }, { quoted: message });
        }
    }
};
