import { describe, expect, it } from 'vitest';
import { detectGroupInvite } from '../../lib/groupInviteGuard.js';

describe('detectGroupInvite', () => {
    it('matches a native group invite card', () => {
        const message = { message: { groupInviteMessage: { groupJid: '123@g.us', inviteCode: 'ABC123', groupName: 'Test Group' } } };
        expect(detectGroupInvite(message, '')).toEqual({ matched: true, kind: 'native', groupName: 'Test Group', code: 'ABC123' });
    });

    it('matches a plain chat.whatsapp.com link pasted as text', () => {
        const result = detectGroupInvite({ message: { conversation: 'entra aqui: https://chat.whatsapp.com/AbCdEfGhIjKlMn' } }, 'entra aqui: https://chat.whatsapp.com/AbCdEfGhIjKlMn');
        expect(result).toEqual({ matched: true, kind: 'link', code: 'AbCdEfGhIjKlMn' });
    });

    it('ignores a short/invalid-looking code', () => {
        expect(detectGroupInvite({}, 'https://chat.whatsapp.com/abc').matched).toBe(false);
    });

    it('does not match ordinary text or unrelated links', () => {
        expect(detectGroupInvite({}, 'bom dia, tudo bem?').matched).toBe(false);
        expect(detectGroupInvite({}, 'https://wa.me/5511999999999').matched).toBe(false);
    });

    it('does not match when there is neither a native card nor matching text', () => {
        expect(detectGroupInvite({ message: {} }, '')).toEqual({ matched: false, kind: null });
    });
});
