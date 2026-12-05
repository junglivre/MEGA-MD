import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { getListenBrainzTrack, ListenBrainzError, validateListenBrainzUsername } from '../../lib/listenbrainz.js';

// Explicit factory: axios's default export is itself a callable function, and
// vitest's plain automock (vi.mock('axios')) probes/invokes it while building
// the mock, firing a spurious extra axios.get() call. The factory sidesteps
// that entirely; byUrl still guards against a no-argument call defensively.
vi.mock('axios', () => ({ default: { get: vi.fn() } }));

function byUrl(map) {
    return (url) => {
        // Vitest's own internals invoke the active mock once more, with no
        // arguments, shortly after a test using a persistent
        // mockImplementation finishes; a resolved stub avoids turning that
        // into a genuine unhandled rejection attributed to the wrong test.
        if (!url)
            return Promise.resolve({ status: 200, data: {} });
        for (const [pattern, response] of map) {
            if (url.includes(pattern))
                return Promise.resolve(response);
        }
        return Promise.reject({ response: { status: 404 } });
    };
}

describe('validateListenBrainzUsername', () => {
    beforeEach(() => vi.mocked(axios.get).mockReset());

    it('accepts a username ListenBrainz knows (200)', async () => {
        axios.get.mockResolvedValueOnce({ status: 200, data: { payload: { count: 10 } } });
        await expect(validateListenBrainzUsername('@someone')).resolves.toBe('someone');
    });

    it('rejects a username ListenBrainz does not know (404)', async () => {
        axios.get.mockImplementationOnce(() => Promise.reject({ response: { status: 404 } }));
        await expect(validateListenBrainzUsername('nobody')).rejects.toMatchObject({ code: 'INVALID_USERNAME' });
    });
});

describe('getListenBrainzTrack cover-art fallback chain', () => {
    beforeEach(() => vi.mocked(axios.get).mockReset());

    it('prefers the MusicBrainz/Cover Art Archive mapping when present', async () => {
        axios.get.mockImplementation(byUrl([
            ['playing-now', { status: 200, data: { payload: { listens: [{
                track_metadata: {
                    artist_name: 'Artist', track_name: 'Track',
                    mbid_mapping: { caa_id: 123, caa_release_mbid: 'abc-def' },
                    additional_info: { origin_url: 'https://music.youtube.com/watch?v=dQw4w9WgXcQ' }
                }
            }] } } }]
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track).toMatchObject({ artist: 'Artist', name: 'Track', nowPlaying: true, image: 'https://coverartarchive.org/release/abc-def/123-250.jpg' });
    });

    it('falls back to Deezer when ListenBrainz has no MusicBrainz mapping', async () => {
        axios.get.mockImplementation(byUrl([
            ['playing-now', { status: 200, data: { payload: { listens: [] } } }],
            ['user/someone/listens', { status: 200, data: { payload: { listens: [{
                track_metadata: { artist_name: 'Artist', track_name: 'Track', additional_info: {} }
            }] } } }],
            ['api.deezer.com/search', { data: { data: [{ album: { cover_big: 'https://deezer.example/cover.jpg' } }] } }]
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track).toMatchObject({ nowPlaying: false, image: 'https://deezer.example/cover.jpg' });
    });

    it('falls back to Apple Music (iTunes Search) when Deezer has no match', async () => {
        axios.get.mockImplementation(byUrl([
            ['playing-now', { status: 200, data: { payload: { listens: [] } } }],
            ['user/someone/listens', { status: 200, data: { payload: { listens: [{
                track_metadata: { artist_name: 'Drake', track_name: 'Take Care', additional_info: {} }
            }] } } }],
            ['api.deezer.com/search', { data: { data: [] } }],
            ['itunes.apple.com/search', { data: { results: [{ artistName: 'Drake', artworkUrl100: 'https://is1-ssl.mzstatic.com/cover/100x100bb.jpg' }] } }]
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track.image).toBe('https://is1-ssl.mzstatic.com/cover/600x600bb.jpg');
    });

    it('rejects an Apple Music match for the wrong artist and falls through to YouTube', async () => {
        axios.get.mockImplementation(byUrl([
            ['playing-now', { status: 200, data: { payload: { listens: [{
                track_metadata: { artist_name: 'Drake', track_name: 'Take Care', additional_info: { origin_url: 'https://youtu.be/dQw4w9WgXcQ' } }
            }] } } }],
            ['api.deezer.com/search', { data: { data: [] } }],
            ['itunes.apple.com/search', { data: { results: [{ artistName: 'Someone Else', artworkUrl100: 'https://is1-ssl.mzstatic.com/cover/100x100bb.jpg' }] } }]
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track.image).toBe('https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    });

    it('falls back to the YouTube thumbnail as a last resort', async () => {
        axios.get.mockImplementation(byUrl([
            ['playing-now', { status: 200, data: { payload: { listens: [{
                track_metadata: { artist_name: 'Artist', track_name: 'Track', additional_info: { origin_url: 'https://youtu.be/dQw4w9WgXcQ' } }
            }] } } }],
            ['api.deezer.com/search', { data: { data: [] } }]
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track.image).toBe('https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    });

    it('throws NO_SCROBBLES when the user has never listened to anything', async () => {
        axios.get.mockImplementation(byUrl([
            ['playing-now', { status: 200, data: { payload: { listens: [] } } }],
            ['user/someone/listens', { status: 200, data: { payload: { listens: [] } } }]
        ]));
        await expect(getListenBrainzTrack('someone')).rejects.toBeInstanceOf(ListenBrainzError);
    });
});
