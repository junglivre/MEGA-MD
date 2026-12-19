// ListenBrainz: keyless scrobbling alternative to Last.fm (whose API now
// requires a paid Pro plan, see lib/lastfm.js). Read endpoints need no API
// key, only a User-Agent (https://listenbrainz.readthedocs.io/en/latest/).
//
// Cover art resolution (resolveImage) ported from PyMouse's Go implementation
// (pymouse/modules/listenbrainz/lb/{utils,coverprovider,coverresolve}.go,
// commits 45c4d62 and e48f8cc as of 2026-12-16): Cover Art Archive -> Deezer
// -> iTunes -> "sound match" (relaxed Deezer/iTunes search with version tags
// stripped and one artist at a time) -> YouTube thumbnail. Not ported: the
// per-user /experiment system, forced cover-provider override and the
// cover-provider watermark — all three default to off even in PyMouse, and
// this bot has no equivalent per-user settings command.
import axios from 'axios';
import { renderScrobbleCard } from './scrobbleCard.js';

const API_URL = 'https://api.listenbrainz.org/1/';
const USER_AGENT = 'MEGA-MD-Bot (+https://github.com/junglivre/MEGA-MD)';

export class ListenBrainzError extends Error {
    constructor(code, message = code) {
        super(message);
        this.name = 'ListenBrainzError';
        this.code = code;
    }
}

function normalizeUsername(username) {
    return String(username).trim().replace(/^@/, '');
}

async function get(path, params) {
    try {
        return await axios.get(`${API_URL}${path}`, { params, headers: { 'User-Agent': USER_AGENT }, timeout: 15000 });
    }
    catch (error) {
        if (error.response)
            return error.response;
        throw new ListenBrainzError('API_ERROR', error.message);
    }
}

export async function validateListenBrainzUsername(username) {
    const normalized = normalizeUsername(username);
    const response = await get(`user/${encodeURIComponent(normalized)}/listen-count`);
    if (response.status !== 200)
        throw new ListenBrainzError('INVALID_USERNAME');
    return normalized;
}

// coverArtURL: the cheapest option (no extra request) — ListenBrainz already
// resolved this listen against MusicBrainz, so the release's Cover Art
// Archive entry is just a URL away.
function coverArtURL(mapping) {
    if (!mapping?.caa_id || !mapping?.caa_release_mbid)
        return '';
    return `https://coverartarchive.org/release/${mapping.caa_release_mbid}/${mapping.caa_id}-250.jpg`;
}

// ---------------------------------------------------------------- matching

const BRACKETS_RE = /\([^)]*\)|\[[^\]]*\]/g;
const DASH_SUFFIX_RE = /\s+-\s+.*$/;
const FEAT_RE = /\s+(?:feat\.?|ft\.?|featuring|with)\s+.*$/i;
const ARTIST_SEP_RE = /\s*(?:,|&|;|\/|\+|\s+x\s+|\s+e\s+|\s+and\s+|\s+feat\.?\s+|\s+ft\.?\s+|\s+featuring\s+|\s+with\s+)\s*/i;
// "with" only counts as a feature credit inside brackets ("Song (with A)") —
// unlike feat./ft./featuring, it is an ordinary English word, so a bare
// "\s+with" would also match titles like "Alone With You".
const FEATURED_ARTISTS_RE = /(?:(?:\(|\[|\s)(?:feat\.?|ft\.?|featuring)|(?:\(|\[)with)\s+([^)\]]+)/gi;

// normalizeStrict lowercases, removes accents and turns punctuation into
// spaces, so "Não É Nada" and "nao e nada!" compare equal.
function normalizeStrict(value) {
    return String(value || '')
        .toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

// normalizeForMatch: the looser normalization looseContains uses (lowercase +
// trim only, no accent stripping) for the default chain's cheap tier.
function normalizeForMatch(value) {
    return String(value || '').toLowerCase().trim();
}

// looseContains reports whether a and b overlap enough to call them the same
// title/artist: equal, or one contains the other (handles "Tabuleiro" vs.
// "Tabuleiro (Ao Vivo)", or a single-artist Deezer/iTunes credit like
// "Supernova" vs. a multi-artist ListenBrainz scrobble like "Supernova Ent,
// Veigh, NandaTsunami e Ghard"). Guards against a single short common word
// matching everything by requiring at least 3 characters.
function looseContains(a, b) {
    a = normalizeForMatch(a);
    b = normalizeForMatch(b);
    if (!a || !b)
        return false;
    if (a.length < 3 || b.length < 3)
        return a === b;
    return a === b || a.includes(b) || b.includes(a);
}

// baseTitle drops version decorations: "(Ao Vivo)", "[Remastered]",
// " - Radio Edit", " feat. X".
function baseTitle(value) {
    let s = String(value || '').replace(BRACKETS_RE, ' ');
    s = s.replace(DASH_SUFFIX_RE, '');
    s = s.replace(FEAT_RE, '');
    return normalizeStrict(s);
}

// containsWords reports whether needle appears in haystack as whole words,
// so "ana" does not match "banana".
function containsWords(haystack, needle) {
    return ` ${haystack} `.includes(` ${needle} `);
}

// titleMatchScore: 3 = same title, 2 = same title without decorations,
// 1 = one base title contains the other, 0 = different song.
function titleMatchScore(candidate, want) {
    const c = normalizeStrict(candidate);
    const w = normalizeStrict(want);
    if (!c || !w)
        return 0;
    if (c === w)
        return 3;
    const cb = baseTitle(candidate);
    const wb = baseTitle(want);
    if (cb && cb === wb)
        return 2;
    if (cb.length >= 3 && wb.length >= 3 && (containsWords(cb, wb) || containsWords(wb, cb)))
        return 1;
    return 0;
}

// splitArtists splits a multi-artist credit on common separators ("," "&"
// "feat." " e " ...), normalized strictly (for scoring, not search queries).
function splitArtists(value) {
    return String(value || '').split(ARTIST_SEP_RE).map(normalizeStrict).filter(Boolean);
}

// rawArtists is the same split, keeping the original spelling (for search queries).
function rawArtists(value) {
    return String(value || '').split(ARTIST_SEP_RE).map((part) => part.trim()).filter(Boolean);
}

// featuredArtists returns the normalized guest artists credited in a title
// ("Song (feat. A, B & C)", "Song [ft. A]", "Song feat. A").
function featuredArtists(title) {
    const out = [];
    for (const match of String(title || '').matchAll(FEATURED_ARTISTS_RE))
        out.push(...splitArtists(match[1]));
    return out;
}

function sharedArtists(a, b) {
    let n = 0;
    for (const x of a) {
        if (b.includes(x))
            n++;
    }
    return n;
}

// strippedTitle removes version tags from a title, keeping its original
// spelling for the search query.
function strippedTitle(value) {
    let s = String(value || '').replace(BRACKETS_RE, ' ');
    s = s.replace(DASH_SUFFIX_RE, '');
    s = s.replace(FEAT_RE, '');
    return s.split(/\s+/).filter(Boolean).join(' ');
}

// ---------------------------------------------------------------- search

async function deezerSearch(artist, track, limit) {
    if (!track)
        return [];
    const { data } = await axios.get('https://api.deezer.com/search', {
        params: { q: `${track} ${artist}`.trim(), limit },
        timeout: 10000
    });
    return (data?.data || [])
        .filter((d) => d.album?.cover_big)
        .map((d) => ({ title: d.title, artist: d.artist?.name || '', cover: d.album.cover_big }));
}

const ITUNES_ARTWORK_SIZE_RE = /\d+x\d+bb(?:-\d+)?\.(jpg|png)$/;

async function itunesSearch(artist, track, limit, country) {
    if (!track)
        return [];
    const params = { term: `${track} ${artist}`.trim(), entity: 'song', limit };
    if (country)
        params.country = country;
    const { data } = await axios.get('https://itunes.apple.com/search', { params, timeout: 10000 });
    return (data?.results || [])
        .filter((r) => r.artworkUrl100)
        .map((r) => ({ title: r.trackName, artist: r.artistName, cover: r.artworkUrl100.replace(ITUNES_ARTWORK_SIZE_RE, '600x600bb.$1') }));
}

// youtubeThumbnail: last-resort fallback only (16:9, letterboxed on the
// 600x250 card) — matches a YouTube/YouTube Music watch link the listen's
// origin_url may carry.
const YOUTUBE_VIDEO_ID_RE = /(?:[?&]v=|youtu\.be\/)([\w-]{11})/;
function youtubeThumbnail(originUrl) {
    const match = YOUTUBE_VIDEO_ID_RE.exec(originUrl || '');
    return match ? `https://img.youtube.com/vi/${match[1]}/hqdefault.jpg` : '';
}

// firstLooseMatch is the default chain's matcher: the first result whose
// title and artist loosely contain the listen's.
function firstLooseMatch(candidates, artist, track) {
    for (const c of candidates) {
        if (looseContains(c.title, track) && looseContains(c.artist, artist))
            return c.cover;
    }
    return '';
}

const NORMAL_SEARCH_LIMIT = 5;
const FORCED_SEARCH_LIMIT = 25; // used by the sound-match tier, to pick the best of many
const SOUND_MATCH_MAX_ARTISTS = 3;
const SOUND_MATCH_ITUNES_COUNTRY = 'BR';
const SOUND_MATCH_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const soundMatchCache = new Map();

// bestSoundMatch: the title's base form must match (score >= 2, not just
// overlap), and enough artists must be shared — counting guests credited
// inline in the candidate's own title ("Song (feat. X)") as candidate
// artists too, since that is often where the YouTube Music scrobble's extra
// names actually live.
function bestSoundMatch(candidates, artist, track) {
    const want = splitArtists(artist);
    let best = '';
    let bestScore = 0;
    for (const c of candidates) {
        const titleScore = titleMatchScore(c.title, track);
        if (titleScore < 2)
            continue;
        const have = [...splitArtists(c.artist), ...featuredArtists(c.title)];
        const shared = sharedArtists(have, want);
        const need = Math.min(2, have.length, want.length);
        if (need === 0 || shared < need)
            continue;
        const score = titleScore * 10 + shared;
        if (score > bestScore) {
            best = c.cover;
            bestScore = score;
        }
    }
    return best;
}

// soundMatchSearch: the relaxed search on one provider, for listens the
// normal search could not find — e.g. a title with a version tag credited to
// several artists, where a query with the full title and every artist name
// finds nothing. Searches the title without version tags, first together
// with each of the first few artists and then alone, accepting a result only
// when the base titles match and enough artists are shared. Cached for 6h,
// since a miss can cost several HTTP requests and the same card is often
// re-rendered right away (e.g. .lb called again for the same track).
async function soundMatchSearch(provider, artist, track) {
    if (!String(track || '').trim())
        return '';
    const cacheKey = `${provider}|${artist}|${track}`;
    const cached = soundMatchCache.get(cacheKey);
    if (cached && cached.expires > Date.now())
        return cached.cover;

    const title = strippedTitle(track) || track;
    const artists = rawArtists(artist).slice(0, SOUND_MATCH_MAX_ARTISTS);
    const queries = [...artists, '']; // '' = title only, no artist in the query

    let cover = '';
    let errors = 0;
    for (const queryArtist of queries) {
        let candidates = [];
        try {
            candidates = provider === 'deezer'
                ? await deezerSearch(queryArtist, title, FORCED_SEARCH_LIMIT)
                : await itunesSearch(queryArtist, title, FORCED_SEARCH_LIMIT, SOUND_MATCH_ITUNES_COUNTRY);
        }
        catch {
            errors++;
            continue;
        }
        cover = bestSoundMatch(candidates, artist, track);
        if (cover)
            break;
    }
    if (errors === queries.length)
        return ''; // every request failed: do not cache, try again next time
    soundMatchCache.set(cacheKey, { cover, expires: Date.now() + SOUND_MATCH_CACHE_TTL_MS });
    return cover;
}

// resolveImage tries, in order: the mbid_mapping ListenBrainz already
// resolved against MusicBrainz (Cover Art Archive), a plain Deezer search, a
// plain iTunes search (both validated with looseContains on title and
// artist), a relaxed "sound match" search on both (version tags stripped,
// one artist at a time, see soundMatchSearch), and finally the source
// YouTube video's thumbnail.
async function resolveImage(metadata) {
    const fromArchive = coverArtURL(metadata.mbid_mapping);
    if (fromArchive)
        return fromArchive;

    const artist = metadata.artist_name || '';
    const track = metadata.track_name || '';

    try {
        const fromDeezer = firstLooseMatch(await deezerSearch(artist, track, NORMAL_SEARCH_LIMIT), artist, track);
        if (fromDeezer)
            return fromDeezer;
    }
    catch {
        // fall through to the next tier
    }
    try {
        const fromItunes = firstLooseMatch(await itunesSearch(artist, track, NORMAL_SEARCH_LIMIT, ''), artist, track);
        if (fromItunes)
            return fromItunes;
    }
    catch {
        // fall through
    }
    const fromSoundMatchDeezer = await soundMatchSearch('deezer', artist, track).catch(() => '');
    if (fromSoundMatchDeezer)
        return fromSoundMatchDeezer;
    const fromSoundMatchItunes = await soundMatchSearch('itunes', artist, track).catch(() => '');
    if (fromSoundMatchItunes)
        return fromSoundMatchItunes;

    return youtubeThumbnail(metadata.additional_info?.origin_url);
}

async function toTrackInfo(listen, now) {
    const metadata = listen.track_metadata;
    return {
        artist: metadata.artist_name || 'Unknown artist',
        name: metadata.track_name || 'Unknown track',
        image: await resolveImage(metadata),
        nowPlaying: now
    };
}

export async function getListenBrainzTrack(username) {
    const normalized = normalizeUsername(username);
    const escaped = encodeURIComponent(normalized);

    const nowResponse = await get(`user/${escaped}/playing-now`);
    if (nowResponse.status === 404)
        throw new ListenBrainzError('INVALID_USERNAME');
    const nowListen = nowResponse.status === 200 ? nowResponse.data?.payload?.listens?.[0] : null;
    if (nowListen)
        return { username: normalized, ...(await toTrackInfo(nowListen, true)) };

    const recentResponse = await get(`user/${escaped}/listens`, { count: 1 });
    if (recentResponse.status === 404)
        throw new ListenBrainzError('INVALID_USERNAME');
    const recentListen = recentResponse.status === 200 ? recentResponse.data?.payload?.listens?.[0] : null;
    if (!recentListen)
        throw new ListenBrainzError('NO_SCROBBLES');
    return { username: normalized, ...(await toTrackInfo(recentListen, false)) };
}

export async function renderListenBrainzCard(track, labels = {}) {
    return renderScrobbleCard({
        username: track.username,
        artist: track.artist,
        name: track.name,
        image: track.image,
        statusLabel: track.nowPlaying ? (labels.nowPlaying || 'Is listening') : (labels.lastPlayed || 'Was listening')
    });
}
