// Detects a WhatsApp group invite sent to the bot's private chat, native card
// or a pasted chat.whatsapp.com link, so messageHandler.js can refuse it with
// a static notice without ever calling groupAcceptInvite/groupGetInviteInfo
// for an unsolicited invite.
const INVITE_LINK_RE = /chat\.whatsapp\.com\/([A-Za-z0-9]{10,})/i;

/** Whether `message` (with its already-extracted `text`) carries a group invite. */
export function detectGroupInvite(message, text = '') {
    const native = message?.message?.groupInviteMessage;
    if (native)
        return { matched: true, kind: 'native', groupName: native.groupName || '', code: native.inviteCode || '' };
    const match = INVITE_LINK_RE.exec(text || '');
    return match ? { matched: true, kind: 'link', code: match[1] } : { matched: false, kind: null };
}
