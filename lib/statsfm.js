// stats.fm: keyless scrobbling integration with real cover art (synced from
// Spotify/Apple Music) and an exact lifetime playcount per track, plus a
// top-tracks/artists/albums/genres leaderboard (.sftop). Unauthenticated for
// read-only profile data, reverse-engineered from stats.fm's own web app (no
// official public docs/SLA, same as ListenBrainz's etiquette).
import axios from 'axios';
import { renderScrobbleCard } from './scrobbleCard.js';

const API_URL = 'https://api-v2.stats.fm/api/v1/';
const USER_AGENT = 'MEGA-MD-Bot (+https://github.com/junglivre/MEGA-MD)';
const TOP_TRACK_LOOKUP_LIMIT = 250; // enough to cover most active listeners' current track

export class StatsFmError extends Error {
    constructor(code, message = code) {
        super(message);
        this.name = 'StatsFmError';
        this.code = code;
    }
}

export const TOP_CATEGORIES = ['tracks', 'artists', 'albums', 'genres'];
export const TOP_RANGES = ['today', 'days', 'weeks', 'months', 'life'];

function normalizeUsername(username) {
    return String(username).trim().replace(/^@/, '');
}

// "life" is kept distinct from stats.fm's own "lifetime" query value only so
// callers (and the eventual .sftop usage string) stay a bit shorter.
function apiRange(range) {
    return range === 'life' ? 'lifetime' : range;
}

async function get(path, params) {
    try {
        return await axios.get(`${API_URL}${path}`, { params, headers: { 'User-Agent': USER_AGENT }, timeout: 15000 });
    }
    catch (error) {
        if (error.response)
            return error.response;
        throw new StatsFmError('API_ERROR', error.message);
    }
}

export async function validateStatsFmUsername(username) {
    const normalized = normalizeUsername(username);
    const response = await get(`users/${encodeURIComponent(normalized)}`);
    if (response.status !== 200)
        throw new StatsFmError('INVALID_USERNAME');
    return normalized;
}

function artistNames(track) {
    return (track?.artists || []).map(artist => artist.name).join(', ') || 'Unknown artist';
}

function toTrackInfo(stream, now) {
    const track = stream.track || {};
    return {
        artist: artistNames(track),
        name: track.name || 'Unknown track',
        image: track.albums?.[0]?.image || '',
        trackId: track.id || null,
        nowPlaying: now
    };
}

// getTrackPlaycount: looked up among the user's most-played tracks, matched
// by stats.fm's own numeric track id (exact, unlike the fuzzy artist/name
// matching ListenBrainz needs). Outside the top 250 just means "unknown", not
// an error — the row is simply omitted, like a Last.fm playcount of 0.
async function getTrackPlaycount(username, trackId) {
    if (!trackId)
        return 0;
    const response = await get(`users/${encodeURIComponent(username)}/top/tracks`, { range: 'lifetime', limit: TOP_TRACK_LOOKUP_LIMIT });
    if (response.status !== 200)
        return 0;
    const match = (response.data?.items || []).find(item => item.track?.id === trackId);
    return match?.streams || 0;
}

export async function getStatsFmTrack(username) {
    const normalized = normalizeUsername(username);
    const escaped = encodeURIComponent(normalized);

    const currentResponse = await get(`users/${escaped}/streams/current`);
    if (currentResponse.status === 404)
        throw new StatsFmError('INVALID_USERNAME');
    const current = currentResponse.status === 200 ? currentResponse.data?.item : null;

    let track;
    if (current) {
        track = { username: normalized, ...toTrackInfo(current, true) };
    }
    else {
        const recentResponse = await get(`users/${escaped}/streams/recent`);
        if (recentResponse.status === 404)
            throw new StatsFmError('INVALID_USERNAME');
        const recent = recentResponse.status === 200 ? recentResponse.data?.items?.[0] : null;
        if (!recent)
            throw new StatsFmError('NO_SCROBBLES');
        track = { username: normalized, ...toTrackInfo(recent, false) };
    }
    track.playCount = await getTrackPlaycount(normalized, track.trackId);
    return track;
}

export async function renderStatsFmCard(track, labels = {}) {
    return renderScrobbleCard({
        username: track.username,
        artist: track.artist,
        name: track.name,
        image: track.image,
        statusLabel: track.nowPlaying ? (labels.nowPlaying || 'Is listening') : (labels.lastPlayed || 'Was listening'),
        extraLabel: track.playCount > 0 ? `${labels.plays || 'Plays'}: ${track.playCount}` : null
    });
}

const TOP_PATH_BY_CATEGORY = { tracks: 'top/tracks', artists: 'top/artists', albums: 'top/albums', genres: 'top/genres' };

function topEntry(category, item) {
    switch (category) {
        case 'artists':
            return { label: item.artist?.name || '?', secondary: '', streams: item.streams || 0 };
        case 'albums':
            return { label: item.album?.name || '?', secondary: (item.album?.artists || []).map(a => a.name).join(', '), streams: item.streams || 0 };
        case 'genres':
            return { label: item.genre?.tag || '?', secondary: '', streams: item.streams || 0 };
        default:
            return { label: item.track?.name || '?', secondary: artistNames(item.track), streams: item.streams || 0 };
    }
}

/**
 * Top `limit` entries for `category` (tracks/artists/albums/genres) over
 * `range` (today/days/weeks/months/life). Returns [{ label, secondary,
 * streams }], most-played first.
 */
export async function getStatsFmTop(username, category, range, limit = 10) {
    const normalized = normalizeUsername(username);
    const path = TOP_PATH_BY_CATEGORY[category] || TOP_PATH_BY_CATEGORY.tracks;
    // top/genres ignores the "limit" query param (observed returning 100+
    // items for limit=5), so the result is always truncated client-side.
    const response = await get(`users/${encodeURIComponent(normalized)}/${path}`, { range: apiRange(range), limit });
    if (response.status === 404)
        throw new StatsFmError('INVALID_USERNAME');
    if (response.status !== 200)
        throw new StatsFmError('API_ERROR', `stats.fm top/${category}: HTTP ${response.status}`);
    return (response.data?.items || []).slice(0, limit).map(item => topEntry(category, item));
}
