import axios from 'axios';
import config from '../config.js';
import { renderScrobbleCard } from './scrobbleCard.js';

const API_URL = 'https://ws.audioscrobbler.com/2.0/';

export class LastFmError extends Error {
    constructor(code, message = code) {
        super(message);
        this.name = 'LastFmError';
        this.code = code;
    }
}

function requireApiKey() {
    if (!config.lastFmApiKey)
        throw new LastFmError('DISABLED');
}

// Last.fm requires a paid Pro plan for API keys since 2026-12-01
// (https://support.last.fm/t/api-keys-will-require-pro-from-1st-december/121030).
// A key created before that keeps authenticating but every call now fails
// with this error, so it is treated the same as a missing key: the module is
// disabled, point users at .listenbrainz/.statsfm instead. Matched by error
// code (33, not documented in Last.fm's official error list) and by message,
// in case the code changes again.
function isProRequired(data) {
    return data?.error === 33 || /pro (required|plan)/i.test(data?.message || '');
}

async function request(method, params) {
    requireApiKey();
    try {
        const { data } = await axios.get(config.lastFmApiUrl || API_URL, {
            params: { method, api_key: config.lastFmApiKey, format: 'json', ...params },
            timeout: 15000
        });
        if (data?.error) {
            if (isProRequired(data))
                throw new LastFmError('DISABLED');
            if (data.error === 6)
                throw new LastFmError('INVALID_USERNAME');
            throw new LastFmError('API_ERROR', data.message || 'Last.fm API error');
        }
        return data;
    }
    catch (error) {
        if (error instanceof LastFmError)
            throw error;
        // Last.fm serves the Pro-required rejection over HTTP 403, which
        // axios throws for (status outside 2xx), so the body never reaches
        // the `data?.error` check above — it's only in error.response.data.
        if (isProRequired(error.response?.data))
            throw new LastFmError('DISABLED');
        throw new LastFmError('API_ERROR', error.message);
    }
}

function imageUrl(images = []) {
    return [...images].reverse().map(image => image?.['#text']).find(Boolean) || '';
}

export async function validateLastFmUsername(username) {
    const data = await request('user.getinfo', { user: username });
    return data?.user?.name || username;
}

export async function getLastFmTrack(username) {
    const recent = await request('user.getrecenttracks', { user: username, limit: 1, extended: 1 });
    const track = recent?.recenttracks?.track?.[0];
    if (!track)
        throw new LastFmError('NO_SCROBBLES');

    let playCount = 0;
    try {
        const details = await request('track.getInfo', {
            user: username,
            artist: track.artist?.name || track.artist?.['#text'] || '',
            track: track.name
        });
        playCount = Number(details?.track?.userplaycount || 0);
    }
    catch (error) {
        if (error.code !== 'API_ERROR')
            throw error;
    }

    return {
        username,
        artist: track.artist?.name || track.artist?.['#text'] || 'Unknown artist',
        name: track.name || 'Unknown track',
        album: track.album?.['#text'] || '',
        loved: track.loved === '1' || track.userloved === '1',
        nowPlaying: track['@attr']?.nowplaying === 'true',
        playCount,
        image: imageUrl(track.image),
        url: track.url || ''
    };
}

export async function renderLastFmCard(track, labels = {}) {
    return renderScrobbleCard({
        username: track.username,
        artist: track.artist,
        name: track.name,
        image: track.image,
        statusLabel: track.nowPlaying ? (labels.nowPlaying || 'Now playing') : (labels.lastPlayed || 'Last played'),
        extraLabel: `${labels.plays || 'Plays'}: ${track.playCount}`,
        lovedLabel: track.loved ? (labels.loved || 'Loved') : null
    });
}
