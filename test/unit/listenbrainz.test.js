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

    it('falls back to a loose Deezer keyword search when the exact filter misses (multi-artist credit line)', async () => {
        // Real case (2026-12-06): ListenBrainz's artist_name is the full YTM
        // credit line "Supernova Ent, Veigh, NandaTsunami e Ghard"; Deezer's
        // own artist field is just "Supernova", so the exact quoted filter
        // (artist:"...") never matches it.
        let deezerCalls = 0;
        axios.get.mockImplementation((url) => {
            if (!url)
                return Promise.resolve({ status: 200, data: {} });
            if (url.includes('playing-now'))
                return Promise.resolve({ status: 200, data: { payload: { listens: [] } } });
            if (url.includes('user/someone/listens')) {
                return Promise.resolve({ status: 200, data: { payload: { listens: [{
                    track_metadata: { artist_name: 'Supernova Ent, Veigh, NandaTsunami e Ghard', track_name: 'Tabuleiro', additional_info: {} }
                }] } } });
            }
            if (url.includes('api.deezer.com/search')) {
                deezerCalls++;
                const hit = deezerCalls === 1 ? [] : [{ title: 'Tabuleiro', album: { cover_big: 'https://deezer.example/loose.jpg' } }];
                return Promise.resolve({ data: { data: hit } });
            }
            return Promise.reject({ response: { status: 404 } });
        });
        const track = await getListenBrainzTrack('someone');
        expect(track.image).toBe('https://deezer.example/loose.jpg');
        expect(deezerCalls).toBe(2);
    });

    it('strips a "(part. X)" annotation before searching and comparing, not just before comparing', async () => {
        // Real case (2026-12-06, same account/track as above): a later,
        // historical listen for the same song carried "(part. Niink e G.A)"
        // in track_name. Leaving that in the search query itself (not just
        // the title comparison) made both Deezer and Apple Music return zero
        // results, not merely a title mismatch.
        const deezerQueries = [];
        axios.get.mockImplementation((url, requestConfig) => {
            if (!url)
                return Promise.resolve({ status: 200, data: {} });
            if (url.includes('playing-now'))
                return Promise.resolve({ status: 200, data: { payload: { listens: [] } } });
            if (url.includes('user/someone/listens')) {
                return Promise.resolve({ status: 200, data: { payload: { listens: [{
                    track_metadata: { artist_name: 'Supernova Ent, Veigh, NandaTsunami, Ghard', track_name: 'Tabuleiro (part. Niink e G.A)', additional_info: {} }
                }] } } });
            }
            if (url.includes('api.deezer.com/search')) {
                const q = requestConfig?.params?.q || '';
                deezerQueries.push(q);
                // Only a query without the "(part. ...)" suffix finds anything.
                const hit = q.includes('(part') ? [] : [{ title: 'Tabuleiro', album: { cover_big: 'https://deezer.example/stripped.jpg' } }];
                return Promise.resolve({ data: { data: hit } });
            }
            return Promise.reject({ response: { status: 404 } });
        });
        const track = await getListenBrainzTrack('someone');
        expect(track.image).toBe('https://deezer.example/stripped.jpg');
        expect(deezerQueries.some((q) => q.includes('(part'))).toBe(false);
    });

    it('rejects a loose Deezer match for the wrong track title and falls through', async () => {
        axios.get.mockImplementation((url, requestConfig) => {
            if (!url)
                return Promise.resolve({ status: 200, data: {} });
            if (url.includes('playing-now')) {
                return Promise.resolve({ status: 200, data: { payload: { listens: [{
                    track_metadata: { artist_name: 'A, B e C', track_name: 'Tabuleiro', additional_info: { origin_url: 'https://youtu.be/dQw4w9WgXcQ' } }
                }] } } });
            }
            if (url.includes('api.deezer.com/search')) {
                // The exact quoted filter has nothing to match a multi-artist
                // credit line against; only the loose search returns a hit,
                // and it's for the wrong song.
                const isExactFilter = requestConfig?.params?.q?.startsWith('artist:"');
                return Promise.resolve({ data: { data: isExactFilter ? [] : [{ title: 'Totally Different Song', album: { cover_big: 'https://deezer.example/wrong.jpg' } }] } });
            }
            if (url.includes('itunes.apple.com'))
                return Promise.resolve({ data: { results: [] } });
            return Promise.reject({ response: { status: 404 } });
        });
        const track = await getListenBrainzTrack('someone');
        expect(track.image).toBe('https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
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
