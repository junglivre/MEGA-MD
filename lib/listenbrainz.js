// ListenBrainz: keyless scrobbling alternative to Last.fm (whose API now
// requires a paid Pro plan, see lib/lastfm.js). Read endpoints need no API
// key, only a User-Agent (https://listenbrainz.readthedocs.io/en/latest/).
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

// deezerCoverURL: fallback for listens MusicBrainz has no mapping for (very
// common for streaming-service imports without MBIDs, e.g. most Brazilian
// funk/trap YouTube Music scrobbles). Deezer's search is public and keyless.
// Strips a trailing "(feat. X)"/"(part. X)" annotation before searching and
// comparing: the same track often carries a different feature credit across
// sources (seen live: ListenBrainz's "Tabuleiro (part. Niink e G.A)" vs.
// Deezer's plain "Tabuleiro"), and leaving it in the search query itself
// returns zero results on both Deezer and Apple Music.
const FEATURE_SUFFIX_RE = /\s*[([]\s*(feat\.?|ft\.?|part\.?|com)\b.*?[)\]]\s*$/i;
function stripFeatureSuffix(value) {
    return String(value || '').replace(FEATURE_SUFFIX_RE, '').trim();
}
function normalizeTitle(value) {
    return stripFeatureSuffix(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
async function deezerSearchOnce(query) {
    const { data } = await axios.get('https://api.deezer.com/search', { params: { q: query, limit: 1 }, timeout: 10000 });
    return data?.data?.[0] || null;
}
async function deezerCoverURL(artist, track) {
    if (!artist || !track)
        return '';
    const searchTrack = stripFeatureSuffix(track) || track;
    const escape = (value) => String(value).replace(/"/g, "'");
    try {
        // Exact quoted filter: precise, but Deezer's own artist field rarely
        // contains a full multi-artist credit line verbatim (e.g. YouTube
        // Music's "Supernova Ent, Veigh, Nanda e Ghard" vs. Deezer's plain
        // "Supernova"), so it often comes back empty for those.
        const exact = await deezerSearchOnce(`artist:"${escape(artist)}" track:"${escape(searchTrack)}"`);
        if (exact?.album?.cover_big)
            return exact.album.cover_big;
        // Loose keyword search catches those; the exact track title match
        // keeps it from returning cover art for an unrelated song.
        const loose = await deezerSearchOnce(`${artist} ${searchTrack}`);
        if (loose?.album?.cover_big && normalizeTitle(loose.title) === normalizeTitle(track))
            return loose.album.cover_big;
        return '';
    }
    catch {
        return '';
    }
}

// appleMusicCoverURL: a further fallback via Apple's public, keyless iTunes
// Search API (https://performance-partners.apple.com/search-api) — the same
// source Ben Dodson's Apple Music Artwork Finder
// (https://bendodson.com/projects/apple-music-artwork-finder) draws from for
// text search. The 100x100 thumbnail it returns always embeds a resolution
// segment that can be swapped for a much larger one. Term search is loose
// (no quoted exact filters like Deezer's), so it's tried after Deezer and
// its match is sanity-checked against the artist name.
async function appleMusicCoverURL(artist, track) {
    if (!artist || !track)
        return '';
    try {
        const { data } = await axios.get('https://itunes.apple.com/search', {
            params: { term: `${artist} ${stripFeatureSuffix(track) || track}`, media: 'music', entity: 'song', limit: 1 },
            timeout: 10000
        });
        const hit = data?.results?.[0];
        if (!hit?.artworkUrl100 || !hit.artistName?.toLowerCase().includes(artist.toLowerCase()))
            return '';
        return hit.artworkUrl100.replace('100x100bb', '600x600bb');
    }
    catch {
        return '';
    }
}

// youtubeThumbnail: last-resort fallback only (16:9, letterboxed on the
// 600x250 card) — matches a YouTube/YouTube Music watch link the listen's
// origin_url may carry.
const YOUTUBE_VIDEO_ID_RE = /(?:[?&]v=|youtu\.be\/)([\w-]{11})/;
function youtubeThumbnail(originUrl) {
    const match = YOUTUBE_VIDEO_ID_RE.exec(originUrl || '');
    return match ? `https://img.youtube.com/vi/${match[1]}/hqdefault.jpg` : '';
}

async function resolveImage(metadata) {
    const fromArchive = coverArtURL(metadata.mbid_mapping);
    if (fromArchive)
        return fromArchive;
    const fromDeezer = await deezerCoverURL(metadata.artist_name, metadata.track_name);
    if (fromDeezer)
        return fromDeezer;
    const fromAppleMusic = await appleMusicCoverURL(metadata.artist_name, metadata.track_name);
    if (fromAppleMusic)
        return fromAppleMusic;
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
