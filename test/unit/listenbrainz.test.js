import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { getListenBrainzTrack, ListenBrainzError, validateListenBrainzUsername } from '../../lib/listenbrainz.js';

// Explicit factory: axios's default export is itself a callable function, and
// vitest's plain automock (vi.mock('axios')) probes/invokes it while building
// the mock, firing a spurious extra axios.get() call with no arguments. The
// factory sidesteps that entirely; mockApi below still guards against a
// no-argument call defensively.
vi.mock('axios', () => ({ default: { get: vi.fn() } }));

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

    // General-purpose mock: dispatches on the URL (ListenBrainz/Deezer/iTunes)
    // and, for Deezer/iTunes, on the query itself (params.q / params.term),
    // since the normal tier and the sound-match tier hit the same endpoint
    // with different queries.
    function mockApi(handlers) {
        return (url, config) => {
            if (!url)
                return Promise.resolve({ status: 200, data: {} });
            const query = config?.params?.q ?? config?.params?.term ?? '';
            for (const [predicate, response] of handlers) {
                if (predicate(url, query))
                    return typeof response === 'function' ? response(url, query) : Promise.resolve(response);
            }
            return Promise.reject({ response: { status: 404 } });
        };
    }
    const isPlayingNow = (url) => url.includes('playing-now');
    const isListens = (url) => url.includes('/listens');
    const isDeezer = (url) => url.includes('api.deezer.com');
    const isItunes = (url) => url.includes('itunes.apple.com');
    const nowPlayingListen = (metadata) => ({ status: 200, data: { payload: { listens: [{ track_metadata: metadata }] } } });
    const noListens = { status: 200, data: { payload: { listens: [] } } };

    it('prefers the MusicBrainz/Cover Art Archive mapping when present', async () => {
        axios.get.mockImplementation(mockApi([
            [isPlayingNow, nowPlayingListen({
                artist_name: 'Artist', track_name: 'Track',
                mbid_mapping: { caa_id: 123, caa_release_mbid: 'abc-def' },
                additional_info: { origin_url: 'https://music.youtube.com/watch?v=dQw4w9WgXcQ' }
            })]
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track).toMatchObject({ artist: 'Artist', name: 'Track', nowPlaying: true, image: 'https://coverartarchive.org/release/abc-def/123-250.jpg' });
    });

    it('falls back to a plain Deezer search, validated against both title and artist', async () => {
        axios.get.mockImplementation(mockApi([
            [isPlayingNow, noListens],
            [isListens, nowPlayingListen({ artist_name: 'Drake', track_name: 'Take Care', additional_info: {} })],
            [isDeezer, { data: { data: [{ title: 'Take Care', artist: { name: 'Drake' }, album: { cover_big: 'https://deezer.example/cover.jpg' } }] } }]
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track).toMatchObject({ nowPlaying: false, image: 'https://deezer.example/cover.jpg' });
    });

    it('rejects a Deezer result for a different song and falls through to iTunes', async () => {
        axios.get.mockImplementation(mockApi([
            [isPlayingNow, nowPlayingListen({ artist_name: 'Drake', track_name: 'Take Care', additional_info: {} })],
            [isDeezer, { data: { data: [{ title: 'Totally Different Song', artist: { name: 'Someone Else' }, album: { cover_big: 'https://deezer.example/wrong.jpg' } }] } }],
            [isItunes, { data: { results: [{ trackName: 'Take Care', artistName: 'Drake', artworkUrl100: 'https://is1-ssl.mzstatic.com/cover/100x100bb.jpg' }] } }]
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track.image).toBe('https://is1-ssl.mzstatic.com/cover/600x600bb.jpg');
    });

    it('falls back to the sound-match search (stripped title, one artist at a time) for a multi-artist credit', async () => {
        // Case the sound-match tier (not the plain normal query) is actually
        // for: the normal query (full garbled credit line) returns nothing
        // at all, but a per-artist query for one of the credited artists,
        // with the title's version tag stripped, finds it. "Real Artist" is
        // one of the exact split segments of the listen's credit, which is
        // what bestSoundMatch's artist-overlap check requires.
        axios.get.mockImplementation(mockApi([
            [isPlayingNow, nowPlayingListen({ artist_name: 'Label X, Real Artist, Someone Else', track_name: 'Some Song (Live)', additional_info: {} })],
            [isDeezer, (url, q) => {
                if (q.includes('Label X'))
                    return Promise.resolve({ data: { data: [] } }); // normal tier: full credit line, no match at all
                if (q === 'Some Song Real Artist')
                    return Promise.resolve({ data: { data: [{ title: 'Some Song', artist: { name: 'Real Artist' }, album: { cover_big: 'https://deezer.example/sound-match.jpg' } }] } });
                return Promise.resolve({ data: { data: [] } });
            }],
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track.image).toBe('https://deezer.example/sound-match.jpg');
    });

    it('strips a "(part. X)" version tag before searching the sound-match tier, not just before comparing', async () => {
        // The normal tier's query naturally still carries the full,
        // unstripped title (it only validates with looseContains, not an
        // exact match, so decorations rarely hurt it) — it is the
        // sound-match tier, with its stricter title/artist scoring, that
        // needs the version tag stripped out of the query itself, or it
        // finds nothing on either Deezer or iTunes.
        const soundMatchQueries = [];
        axios.get.mockImplementation(mockApi([
            [isPlayingNow, nowPlayingListen({ artist_name: 'Label X, Real Artist, Someone Else', track_name: 'Some Song (part. Niink e G.A)', additional_info: {} })],
            [isDeezer, (url, q) => {
                if (q.includes('Label X, Real Artist'))
                    return Promise.resolve({ data: { data: [] } }); // normal tier: full credit line, no match
                soundMatchQueries.push(q); // sound-match tier: per-artist, stripped title
                if (q === 'Some Song Real Artist')
                    return Promise.resolve({ data: { data: [{ title: 'Some Song', artist: { name: 'Real Artist' }, album: { cover_big: 'https://deezer.example/stripped.jpg' } }] } });
                return Promise.resolve({ data: { data: [] } });
            }]
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track.image).toBe('https://deezer.example/stripped.jpg');
        expect(soundMatchQueries.length).toBeGreaterThan(0);
        expect(soundMatchQueries.some((q) => q.includes('(part'))).toBe(false);
    });

    it('rejects a sound-match candidate when not enough artists are shared', async () => {
        axios.get.mockImplementation(mockApi([
            [isPlayingNow, nowPlayingListen({ artist_name: 'A, B, C', track_name: 'Tabuleiro', additional_info: { origin_url: 'https://youtu.be/dQw4w9WgXcQ' } })],
            // Same title, but credited to completely unrelated artists: no overlap with A/B/C.
            [isDeezer, { data: { data: [{ title: 'Tabuleiro', artist: { name: 'X, Y' }, album: { cover_big: 'https://deezer.example/wrong-artists.jpg' } }] } }],
            [isItunes, { data: { results: [] } }]
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track.image).toBe('https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    });

    it('falls back to the YouTube thumbnail when every provider misses', async () => {
        axios.get.mockImplementation(mockApi([
            [isPlayingNow, nowPlayingListen({ artist_name: 'Artist', track_name: 'Track', additional_info: { origin_url: 'https://youtu.be/dQw4w9WgXcQ' } })],
            [isDeezer, { data: { data: [] } }],
            [isItunes, { data: { results: [] } }]
        ]));
        const track = await getListenBrainzTrack('someone');
        expect(track.image).toBe('https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    });

    it('throws NO_SCROBBLES when the user has never listened to anything', async () => {
        axios.get.mockImplementation(mockApi([
            [isPlayingNow, noListens],
            [isListens, noListens]
        ]));
        await expect(getListenBrainzTrack('someone')).rejects.toBeInstanceOf(ListenBrainzError);
    });
});
