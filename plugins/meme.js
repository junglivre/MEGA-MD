export default {
    command: 'meme',
    aliases: ['cheems', 'memes'],
    category: 'fun',
    description: 'Get a random cheems meme',
    usage: '.meme',
    async handler(sock, message, args, context) {
        const chatId = context.chatId || message.key.remoteJid;
        const { t } = context;
        try {
            const res = await fetch('https://shizoapi.onrender.com/api/memes/cheems?apikey=shizo');
            if (!res.ok)
                throw new Error(`API request failed with status ${res.status}`);
            const contentType = res.headers.get('content-type');
            if (contentType && contentType.includes('image')) {
                const imageBuffer = Buffer.from(await res.arrayBuffer());
                const prefix = context.config?.prefix || '.';
                await sock.sendMessage(chatId, {
                    image: imageBuffer,
                    caption: `🐕 > ${t('p.meme.caption')}\n\n` +
                        `🎭 ${t('p.meme.anotherMemeBtn')}: \`${prefix}meme\`\n` +
                        `😄 ${t('p.meme.jokeBtn')}: \`${prefix}joke\``
                }, { quoted: message });
            }
            else {
                await sock.sendMessage(chatId, {
                    text: `❌ ${t('p.meme.invalidImage')}`,
                    quoted: message
                });
            }
        }
        catch (error) {
            console.error('Meme Command Error:', error);
            await sock.sendMessage(chatId, {
                text: `❌ ${t('p.meme.fetchFailed')}`,
                quoted: message
            });
        }
    }
};
