import config from '../config.js';
import { printLog } from './print.js';

const pendingBySocket = new WeakMap();

export function rememberCommandHelp(sock, chatId, sent) {
    if (!config.helpAutoDelete || !sent?.key?.id) return;
    let chats = pendingBySocket.get(sock);
    if (!chats) {
        chats = new Map();
        pendingBySocket.set(sock, chats);
    }
    let pending = chats.get(chatId);
    if (!pending) {
        pending = new Set();
        chats.set(chatId, pending);
    }
    pending.add(sent.key);
}

export async function runCommandWithHelpCleanup(handler, sock, message, args) {
    const chatId = message.key.remoteJid;
    const chats = pendingBySocket.get(sock);
    const pending = chats?.get(chatId);
    // Don't delete a help message sent by this command or while it was running.
    const previous = pending?.size ? [...pending] : null;
    const result = await handler(sock, message, ...args);
    if (!previous) return result;

    for (const key of previous) {
        if (!pending.delete(key)) continue;
        if (!pending.size) chats.delete(chatId);
        try {
            await sock.sendMessage(chatId, { delete: key });
        }
        catch (error) {
            printLog('warning', `Could not delete command help: ${error.message}`);
        }
    }
    return result;
}
