import config from '../config.js';
import { downloadViewOnce, resolveQuotedViewOnce, resolveQuotedViewOnceText, ViewOnceExpiredError } from '../lib/viewOnce.js';

// Only a mobile companion (DEVICE_TYPE=mobile) receives view-once media at all;
// on desktop WhatsApp withholds it. View-once text has no such restriction —
// it carries the text inline, nothing to download — so the command itself
// always shows in the menu now.
const mediaSupported = config.deviceType === 'mobile';

export default {
    command: 'viewonce',
    aliases: ['vo', 'obtainvo', 'visunica', 'visuunica', 'viewmedia', 'vv'],
    category: 'general',
    description: 'Re-send a view-once photo, video, audio or text',
    usage: '.vo (reply to a view-once photo, video, audio or text)',
    async handler(sock, message, args, context) {
        const { t } = context;
        const chatId = context.chatId || message.key.remoteJid;
        try {
            const foundText = await resolveQuotedViewOnceText(sock, message, chatId);
            if (foundText.status === 'ok') {
                return sock.sendMessage(chatId, { text: `*📝 ${t('p.viewonce.textHeader')}:*\n\n${foundText.text}` }, { quoted: message });
            }
            if (foundText.status === 'expired') {
                return sock.sendMessage(chatId, { text: `⌛ ${t('p.viewonce.expired')}` }, { quoted: message });
            }
            if (!mediaSupported) {
                return sock.sendMessage(chatId, { text: `⚠️ ${t('p.viewonce.desktopMode')}` }, { quoted: message });
            }
            const found = await resolveQuotedViewOnce(sock, message, chatId);
            if (found.status !== 'ok') {
                const key = found.status === 'none' ? 'noMedia' : found.status;
                const prefix = found.status === 'expired' ? '⌛' : '⚠️';
                return sock.sendMessage(chatId, { text: `${prefix} ${t(`p.viewonce.${key}`)}` }, { quoted: message });
            }
            // Original bytes, re-sent untouched: the highest quality WhatsApp delivered.
            const buffer = await downloadViewOnce(sock, found);
            const { media } = found;
            if (found.type === 'image') {
                await sock.sendMessage(chatId, { image: buffer, mimetype: media.mimetype, caption: media.caption || undefined }, { quoted: message });
            }
            else if (found.type === 'video') {
                await sock.sendMessage(chatId, {
                    video: buffer,
                    mimetype: media.mimetype,
                    caption: media.caption || undefined,
                    gifPlayback: !!media.gifPlayback
                }, { quoted: message });
            }
            else {
                await sock.sendMessage(chatId, { audio: buffer, mimetype: media.mimetype || 'audio/ogg; codecs=opus', ptt: !!media.ptt }, { quoted: message });
            }
        }
        catch (error) {
            if (error instanceof ViewOnceExpiredError) {
                return sock.sendMessage(chatId, { text: `⌛ ${t('p.viewonce.expired')}` }, { quoted: message });
            }
            console.error('Error in viewonce command:', error.message);
            await sock.sendMessage(chatId, { text: `❌ ${t('p.viewonce.failed')}` }, { quoted: message });
        }
    }
};
