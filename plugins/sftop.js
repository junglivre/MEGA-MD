import store from '../lib/lightweight_store.js';
import { getStatsFmTop, StatsFmError } from '../lib/statsfm.js';

const CATEGORY_ALIASES = {
    tracks: 'tracks', faixas: 'tracks', musicas: 'tracks', musica: 'tracks', songs: 'tracks', track: 'tracks', song: 'tracks',
    artists: 'artists', artistas: 'artists', artista: 'artists', artist: 'artists',
    albums: 'albums', albuns: 'albums', album: 'albums',
    genres: 'genres', generos: 'genres', genero: 'genres', genre: 'genres'
};

const RANGE_ALIASES = {
    today: 'today', hoje: 'today',
    days: 'days', semana: 'days', '7dias': 'days', '7d': 'days', week: 'days',
    weeks: 'weeks', mes: 'weeks', '4semanas': 'weeks', month: 'weeks',
    months: 'months', meses: 'months', '6meses': 'months', '6m': 'months',
    life: 'life', lifetime: 'life', sempre: 'life', vidatoda: 'life', all: 'life', total: 'life'
};

function fold(value) {
    return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** `.sftop [faixas|artistas|albuns|generos] [hoje|semana|mes|6meses|sempre]`, any order. */
export function parseSfTopArgs(args) {
    let category = 'tracks';
    let range = 'life';
    for (const token of args) {
        const folded = fold(token);
        if (CATEGORY_ALIASES[folded])
            category = CATEGORY_ALIASES[folded];
        else if (RANGE_ALIASES[folded])
            range = RANGE_ALIASES[folded];
    }
    return { category, range };
}

const TOP_LIMIT = 10;

export default {
    command: 'sftop',
    aliases: ['topsf'],
    category: 'music',
    description: 'Show your stats.fm top tracks/artists/albums/genres',
    usage: '.sftop [faixas|artistas|albuns|generos] [hoje|semana|mes|6meses|sempre]',
    async handler(sock, message, args, context) {
        const { chatId, senderId, channelInfo, t } = context;
        const username = await store.getUserSetting(senderId, 'statsFmUsername');
        if (!username)
            return sock.sendMessage(chatId, { text: `📝 ${t('p.statsfm.noUsername')}`, ...channelInfo }, { quoted: message });
        const { category, range } = parseSfTopArgs(args);
        try {
            const entries = await getStatsFmTop(username, category, range, TOP_LIMIT);
            if (!entries.length)
                return sock.sendMessage(chatId, { text: `❌ ${t('p.sftop.empty')}`, ...channelInfo }, { quoted: message });
            const header = t('p.sftop.header', { category: t(`p.sftop.category.${category}`), range: t(`p.sftop.range.${range}`), username });
            const lines = entries.map((entry, index) => {
                const secondary = entry.secondary ? ` — ${entry.secondary}` : '';
                return `${index + 1}. ${entry.label}${secondary} (${entry.streams} ${t('p.sftop.plays')})`;
            });
            await sock.sendMessage(chatId, { text: `${header}\n\n${lines.join('\n')}`, ...channelInfo }, { quoted: message });
        }
        catch (error) {
            console.error('[SFTOP]', error.message);
            const key = error instanceof StatsFmError && error.code === 'INVALID_USERNAME' ? 'invalidUsername' : 'failed';
            await sock.sendMessage(chatId, { text: `❌ ${t(`p.statsfm.${key}`)}`, ...channelInfo }, { quoted: message });
        }
    }
};
