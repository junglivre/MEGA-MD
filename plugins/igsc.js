import { normalizeInstagramUrl, withInstagramMedia } from '../lib/instagramDownload.js';
import fs from 'fs';
import crypto from 'crypto';
import { stickercropFromBuffer } from './sticker.js';
export default {
    command: 'igsc',
    aliases: ['igstickercrop', 'instacrop'],
    category: 'stickers',
    description: 'Convert Instagram post/reel to cropped sticker',
    usage: '.igsc <instagram URL>',
    async handler(sock, message, args, context) {
        const { chatId, channelInfo, t } = context;
        try {
            const text = message.message?.conversation || message.message?.extendedTextMessage?.text || '';
            const urlMatch = text.match(/https?:\/\/\S+/);
            if (!urlMatch) {
                await sock.sendMessage(chatId, {
                    text: t('p.igsc.usage'),
                    ...channelInfo
                }, { quoted: message });
                return;
            }
            let instagramUrl;
            try {
                instagramUrl = normalizeInstagramUrl(urlMatch[0]);
            }
            catch {
                await sock.sendMessage(chatId, {
                    text: t('p.igsc.usage'),
                    ...channelInfo
                }, { quoted: message });
                return;
            }
            await sock.sendMessage(chatId, { react: { text: '🔄', key: message.key } });
            try {
                await withInstagramMedia(instagramUrl, { maxItems: 10 }, async (mediaList) => {
                    const seenHashes = new Set();
                    for (let i = 0; i < mediaList.length; i++) {
                        try {
                            const media = mediaList[i];
                            const buffer = await fs.promises.readFile(media.path);
                            const hash = crypto.createHash('sha1').update(buffer).digest('hex');
                            if (seenHashes.has(hash))
                                continue;
                            seenHashes.add(hash);
                            const stickerBuffer = await stickercropFromBuffer(buffer, media.type === 'video');
                            await sock.sendMessage(chatId, {
                                sticker: stickerBuffer,
                                ...channelInfo
                            }, { quoted: message });
                            if (i < mediaList.length - 1) {
                                await new Promise(r => setTimeout(r, 800));
                            }
                        }
                        catch (perItemErr) {
                            console.error('IGSC item error:', perItemErr);
                        }
                    }
                });
            }
            catch (fetchErr) {
                console.error('IGSC fetch error:', fetchErr.message);
                await sock.sendMessage(chatId, {
                    text: `❌ ${t('p.igsc.fetchFailed')}`,
                    ...channelInfo
                }, { quoted: message });
            }
        }
        catch (err) {
            console.error('Error in igsc command:', err);
            await sock.sendMessage(chatId, {
                text: t('p.igsc.createFailed'),
                ...channelInfo
            }, { quoted: message });
        }
    }
};
