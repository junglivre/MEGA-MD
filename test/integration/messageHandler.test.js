import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { createMockSock, createMockMessage } from '../mocks/baileys.js';

vi.mock('../../lib/print.js', () => ({ printMessage: vi.fn(async () => {}), printLog: vi.fn(() => {}) }));
vi.mock('../../lib/lightweight_store.js', () => ({ default: { getSetting: vi.fn(async () => null), getUserSetting: vi.fn(async () => null), saveSetting: vi.fn(async () => {}), getBotMode: vi.fn(async () => 'public'), incrementMessageCount: vi.fn(async () => {}), messages: {} } }));
vi.mock('../../lib/logger.js', () => ({ writeErrorLog: vi.fn(() => {}) }));
vi.mock('../../lib/reactions.js', () => ({ addCommandReaction: vi.fn(async () => {}) }));
vi.mock('../../plugins/autoread.js', () => ({ handleAutoread: vi.fn(async () => {}) }));
vi.mock('../../plugins/autotyping.js', () => ({ handleAutotypingForMessage: vi.fn(async () => {}), showTypingAfterCommand: vi.fn(async () => {}) }));
vi.mock('../../plugins/antidelete.js', () => ({ storeMessage: vi.fn(async () => {}), handleMessageRevocation: vi.fn(async () => {}) }));
vi.mock('../../lib/antibadword.js', () => ({ handleBadwordDetection: vi.fn(async () => {}) }));
vi.mock('../../plugins/antilink.js', () => ({ handleLinkDetection: vi.fn(async () => {}) }));
vi.mock('../../plugins/antitag.js', () => ({ handleTagDetection: vi.fn(async () => {}) }));
vi.mock('../../plugins/mention.js', () => ({ handleMentionDetection: vi.fn(async () => {}) }));
vi.mock('../../plugins/chatbot.js', async (importOriginal) => ({
    ...await importOriginal(),
    handleChatbotResponse: vi.fn(async () => {})
}));
vi.mock('../../plugins/tictactoe.js', () => ({ handleTicTacToeMove: vi.fn(async () => {}), default: { command: 'tictactoe', handler: vi.fn(), aliases: ['ttt'], category: 'games', description: 'test' } }));
vi.mock('../../plugins/autoreply.js', () => ({ handleAutoReply: vi.fn(async () => false) }));
vi.mock('../../plugins/antispam.js', () => ({ handleAntiSpam: vi.fn(async () => false), invalidateGroupCache: vi.fn(() => {}) }));
vi.mock('../../plugins/schedule.js', () => ({ startSchedulerEngine: vi.fn(() => {}) }));
vi.mock('../../lib/isBanned.js', () => ({ isBanned: vi.fn(async () => false) }));
vi.mock('../../lib/index.js', () => ({ isSudo: vi.fn(async () => false) }));
vi.mock('../../config.js', () => ({ default: { ownerNumber: '923001234567@s.whatsapp.net', prefixes: ['.'], botName: 'MEGA Bot', botMode: 'public', helpAutoDelete: true } }));
vi.mock('../../plugins/welcome.js', () => ({ handleJoinEvent: vi.fn(async () => {}), handleWelcome: vi.fn(async () => {}) }));
vi.mock('../../plugins/goodbye.js', () => ({ default: { handleLeaveEvent: vi.fn(async () => {}) } }));
vi.mock('../../plugins/promote.js', () => ({ default: { handlePromotionEvent: vi.fn(async () => {}) } }));
vi.mock('../../plugins/demote.js', () => ({ default: { handleDemotionEvent: vi.fn(async () => {}) } }));
vi.mock('../../plugins/autostatus.js', () => ({ default: { handleStatusUpdate: vi.fn(async () => {}) } }));
vi.mock('../../plugins/anticall.js', () => ({ default: { readState: vi.fn(async () => ({ enabled: true })) } }));

describe('handleMessages', () => {
    let handleMessages;
    let sock;

    beforeAll(async () => {
        const mod = await import('../../lib/messageHandler.js');
        handleMessages = mod.handleMessages;
    });

    beforeEach(() => { sock = createMockSock(); vi.clearAllMocks(); });

    it('ignores non-notify events', async () => {
        await handleMessages(sock, { messages: [], type: 'append' });
        expect(sock.sendMessage).not.toHaveBeenCalled();
    });

    it('ignores null messages', async () => {
        await handleMessages(sock, { messages: [null], type: 'notify' });
        expect(sock.sendMessage).not.toHaveBeenCalled();
    });

    it('ignores messages without message field', async () => {
        const msg = createMockMessage({ text: 'hello' });
        delete (msg).message;
        await handleMessages(sock, { messages: [msg], type: 'notify' });
        expect(sock.sendMessage).not.toHaveBeenCalled();
    });

    it('processes a valid message without crashing', async () => {
        const msg = createMockMessage({ text: 'hello', isGroup: false });
        await expect(handleMessages(sock, { messages: [msg], type: 'notify' })).resolves.not.toThrow();
    });

    it('calls storeMessage for every valid message', async () => {
        const { storeMessage } = await import('../../plugins/antidelete.js');
        const msg = createMockMessage({ text: 'hello' });
        await handleMessages(sock, { messages: [msg], type: 'notify' });
        expect(storeMessage).toHaveBeenCalled();
    });

    it('calls handleAutoread for every valid message', async () => {
        const { handleAutoread } = await import('../../plugins/autoread.js');
        const msg = createMockMessage({ text: 'hello' });
        await handleMessages(sock, { messages: [msg], type: 'notify' });
        expect(handleAutoread).toHaveBeenCalled();
    });

    it('sends error response when command handler throws', async () => {
        const commandHandler = await import('../../lib/commandHandler.js');
        commandHandler.default.registerCommand({
            command: 'crashtest',
            aliases: [],
            category: 'test',
            description: 'test',
            async handler() { throw new Error('Intentional crash'); }
        });
        const msg = createMockMessage({ text: '.crashtest', isGroup: true, senderId: '923001234567@s.whatsapp.net' });
        await handleMessages(sock, { messages: [msg], type: 'notify' });
        const last = sock._lastMessage();
        expect(last?.content?.text).toBeTruthy();
    });

    it('does not respond to banned users with commands', async () => {
        const { isBanned } = await import('../../lib/isBanned.js');
        vi.mocked(isBanned).mockResolvedValueOnce(true);
        const msg = createMockMessage({ text: '.ping', isGroup: false });
        await handleMessages(sock, { messages: [msg], type: 'notify' });
        const cmdReplies = sock._sent.filter((s) => s.content?.text?.toLowerCase().includes('pong'));
        expect(cmdReplies).toHaveLength(0);
    });

    it('does not crash on malformed message structure', async () => {
        await expect(handleMessages(sock, { messages: [{ key: {} }], type: 'notify' })).resolves.not.toThrow();
    });

    describe('.chatbot permissions', () => {
        const owner = '923001234567@s.whatsapp.net';
        const admin = '923009999999@s.whatsapp.net';
        const member = '923001111111@s.whatsapp.net';
        const bot = '923000000000@s.whatsapp.net';
        const run = vi.fn(async () => {});

        beforeAll(async () => {
            const { default: chatbot } = await import('../../plugins/chatbot.js');
            const { default: dispatcher } = await import('../../lib/commandHandler.js');
            dispatcher.registerCommand({ ...chatbot, handler: run });
        });

        it.each([
            ['allows the owner with neither account a group admin', owner, false, true],
            ['still allows a group admin when the bot is admin', admin, true, true],
            ['still requires bot admin for other group admins', admin, false, false],
            ['rejects ordinary members even when the bot is admin', member, true, false]
        ])('%s', async (_name, senderId, botAdmin, allowed) => {
            sock.groupMetadata.mockResolvedValue({
                participants: [
                    { id: owner, admin: null },
                    { id: admin, admin: 'admin' },
                    { id: member, admin: null },
                    { id: bot, admin: botAdmin ? 'admin' : null }
                ]
            });
            const message = createMockMessage({ text: '.chatbot on', senderId });
            await handleMessages(sock, { messages: [message], type: 'notify' });

            if (allowed)
                expect(run).toHaveBeenCalledWith(sock, message, ['on'], expect.objectContaining({ senderId }));
            else
                expect(run).not.toHaveBeenCalled();
        });
    });

    describe('.help cleanup', () => {
        const group = '120363000000000001@g.us';
        const otherGroup = '120363000000000002@g.us';
        const owner = '923001234567@s.whatsapp.net';
        const send = (text, chatId = group, senderId = owner, fromMe = false) => handleMessages(sock, {
            messages: [createMockMessage({ text, chatId, senderId, fromMe })],
            type: 'notify'
        });

        beforeAll(async () => {
            const { default: chatbot } = await import('../../plugins/chatbot.js');
            const { default: menu } = await import('../../plugins/list.js');
            const { default: dispatcher } = await import('../../lib/commandHandler.js');
            dispatcher.registerCommand(chatbot);
            dispatcher.registerCommand(menu);
            dispatcher.registerCommand({
                command: 'helpcleanupnext',
                description: 'Test command',
                async handler(socket, _message, _args, { chatId }) {
                    await socket.sendMessage(chatId, { text: 'Command complete' });
                }
            });
        });

        const menuKey = { remoteJid: group, fromMe: true, id: 'full-help' };
        async function sendHelp(senderId) {
            sock.sendMessage.mockResolvedValueOnce({ key: menuKey });
            await send('.help', group, senderId);
            expect(sock.sendMessage).toHaveBeenCalledWith(group, expect.objectContaining({
                text: expect.stringContaining('.helpcleanupnext')
            }), expect.anything());
        }

        it('deletes the full menu after the next successful command in its group', async () => {
            await sendHelp('923003333333@s.whatsapp.net');
            await send('mensagem comum');
            await send('.unknownhelpcommand');
            await send('.chatbot on', group, '923001111111@s.whatsapp.net');
            await send('.helpcleanupnext', otherGroup);
            await send('.helpcleanupnext'); // Same user is still on cooldown.
            expect(sock._sent.some(({ content }) => content.delete)).toBe(false);

            await send('.helpcleanupnext', group, '923001111111@s.whatsapp.net');
            const commandResult = { jid: group, content: { text: 'Command complete' }, opts: undefined };
            expect(sock._sent.slice(-2)).toEqual([
                commandResult,
                { jid: group, content: { delete: menuKey }, opts: undefined }
            ]);
            await send('.helpcleanupnext', group, '923002222222@s.whatsapp.net');
            expect(sock._sent.filter(({ content }) => content.delete)).toHaveLength(1);
        });

        it('keeps the help when auto-delete is off', async () => {
            const { default: config } = await import('../../config.js');
            config.helpAutoDelete = false;
            try {
                await sendHelp('923004444444@s.whatsapp.net');
                await send('.helpcleanupnext', group, '923004444444@s.whatsapp.net');
                expect(sock._lastMessage()?.content.text).toBe('Command complete');
                expect(sock._sent.some(({ content }) => content.delete)).toBe(false);
            }
            finally {
                config.helpAutoDelete = true;
            }
        });

        it('retains the chatbot setup and single-command help', async () => {
            const senderId = '923005555555@s.whatsapp.net';
            vi.useFakeTimers();
            try {
                sock.presenceSubscribe = vi.fn(async () => {});
                sock.sendPresenceUpdate = vi.fn(async () => {});
                const dispatch = send('.chatbot', group, senderId, true);
                await vi.runAllTimersAsync();
                await dispatch;
                expect(sock._lastMessage()?.content.text).toContain('.chatbot on');
            }
            finally {
                vi.useRealTimers();
            }
            await send('.help helpcleanupnext', group, senderId);
            expect(sock._lastMessage()?.content.text).toContain('INFORMAÇÕES DO COMANDO');
            expect(sock._lastMessage()?.content.text).toContain('.helpcleanupnext');
            await send('.helpcleanupnext', group, senderId);
            expect(sock._lastMessage()?.content.text).toBe('Command complete');
            expect(sock._sent.some(({ content }) => content.delete)).toBe(false);
        });
    });

    describe('adminOnly commands when the bot is not a group admin', () => {
        // In the mock group the bot (923000000000) is not a participant, so it is not admin.
        const OWNER = '923001234567@s.whatsapp.net';
        const GROUP_ADMIN = '923009999999@s.whatsapp.net';
        let ran;

        beforeAll(async () => {
            const { default: handler } = await import('../../lib/commandHandler.js');
            for (const [command, ownerBypassesBotAdmin] of [['waivedtag', true], ['strictadmin', false]]) {
                handler.registerCommand({
                    command, aliases: [], category: 'test', description: 'test',
                    groupOnly: true, adminOnly: true, ownerBypassesBotAdmin,
                    async handler() { ran.push(command); }
                });
            }
        });
        beforeEach(() => { ran = []; });

        const send = (text, senderId) => handleMessages(sock, { messages: [createMockMessage({ text, isGroup: true, senderId })], type: 'notify' });

        it('lets the owner run a command that waives the bot-admin requirement', async () => {
            await send('.waivedtag', OWNER);
            expect(ran).toEqual(['waivedtag']);
        });

        it('still requires bot admin for a group admin who is not the owner', async () => {
            await send('.waivedtag', GROUP_ADMIN);
            expect(ran).toEqual([]);
            expect(sock._lastMessage()?.content?.text).toBeTruthy();
        });

        it('still requires bot admin from the owner on commands without the waiver', async () => {
            await send('.strictadmin', OWNER);
            expect(ran).toEqual([]);
        });
    });
});

describe('handleGroupParticipantUpdate', () => {
    let handleGroupParticipantUpdate;
    let sock;

    beforeAll(async () => {
        const mod = await import('../../lib/messageHandler.js');
        handleGroupParticipantUpdate = mod.handleGroupParticipantUpdate;
    });

    beforeEach(() => { sock = createMockSock(); vi.clearAllMocks(); });

    it('handles add without crashing', async () => {
        await expect(handleGroupParticipantUpdate(sock, {
            id: '120363000000000001@g.us', participants: ['923001111111@s.whatsapp.net'],
            action: 'add', author: '923009999999@s.whatsapp.net',
        })).resolves.not.toThrow();
    });

    it('handles remove without crashing', async () => {
        await expect(handleGroupParticipantUpdate(sock, {
            id: '120363000000000001@g.us', participants: ['923001111111@s.whatsapp.net'],
            action: 'remove', author: '923009999999@s.whatsapp.net',
        })).resolves.not.toThrow();
    });

    it('handles promote without crashing', async () => {
        await expect(handleGroupParticipantUpdate(sock, {
            id: '120363000000000001@g.us', participants: ['923001111111@s.whatsapp.net'],
            action: 'promote', author: '923009999999@s.whatsapp.net',
        })).resolves.not.toThrow();
    });

    it('handles demote without crashing', async () => {
        await expect(handleGroupParticipantUpdate(sock, {
            id: '120363000000000001@g.us', participants: ['923001111111@s.whatsapp.net'],
            action: 'demote', author: '923009999999@s.whatsapp.net',
        })).resolves.not.toThrow();
    });

    it('invalidates group cache on any update', async () => {
        const { invalidateGroupCache } = await import('../../plugins/antispam.js');
        await handleGroupParticipantUpdate(sock, {
            id: '120363000000000001@g.us', participants: [], action: 'add', author: '',
        });
        expect(invalidateGroupCache).toHaveBeenCalledWith('120363000000000001@g.us');
    });
});

describe('handleCall', () => {
    let handleCall;
    let sock;

    beforeAll(async () => {
        const mod = await import('../../lib/messageHandler.js');
        handleCall = mod.handleCall;
    });

    beforeEach(() => { sock = createMockSock(); vi.clearAllMocks(); });

    it('warns caller when anticall enabled', async () => {
        await handleCall(sock, [{ id: 'call-1', from: '923001111111@s.whatsapp.net' }]);
        expect(sock.sendMessage).toHaveBeenCalledWith(
            '923001111111@s.whatsapp.net',
            expect.objectContaining({ text: expect.stringContaining('Anticall') })
        );
    });

    it('rejects call via rejectCall', async () => {
        await handleCall(sock, [{ id: 'call-1', from: '923001111111@s.whatsapp.net' }]);
        expect(sock.rejectCall).toHaveBeenCalledWith('call-1', '923001111111@s.whatsapp.net');
    });

    it('does not crash on empty calls array', async () => {
        await expect(handleCall(sock, [])).resolves.not.toThrow();
    });

    it('handles call without id gracefully', async () => {
        await expect(handleCall(sock, [{ from: '923001111111@s.whatsapp.net' }])).resolves.not.toThrow();
    });
});
