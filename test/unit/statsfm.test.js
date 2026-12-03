import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { getStatsFmTop, getStatsFmTrack, StatsFmError, validateStatsFmUsername } from '../../lib/statsfm.js';

// See test/unit/listenbrainz.test.js for why axios needs this explicit factory.
vi.mock('axios', () => ({ default: { get: vi.fn() } }));

function byUrl(map) {
    return (url) => {
        // See test/unit/listenbrainz.test.js: Vitest's own internals invoke
        // the active mock once more, with no arguments, shortly after a test
        // using a persistent mockImplementation finishes.
        if (!url)
            return Promise.resolve({ status: 200, data: {} });
        for (const [pattern, response] of map) {
            if (url.includes(pattern))
                return Promise.resolve(response);
        }
        return Promise.reject({ response: { status: 404 } });
    };
}

describe('validateStatsFmUsername', () => {
    beforeEach(() => vi.mocked(axios.get).mockReset());

    it('accepts a username stats.fm knows (200)', async () => {
        axios.get.mockResolvedValueOnce({ status: 200, data: { id: 1 } });
        await expect(validateStatsFmUsername('@someone')).resolves.toBe('someone');
    });

    it('rejects a username stats.fm does not know (404)', async () => {
        axios.get.mockImplementationOnce(() => Promise.reject({ response: { status: 404 } }));
        await expect(validateStatsFmUsername('nobody')).rejects.toMatchObject({ code: 'INVALID_USERNAME' });
    });
});

describe('getStatsFmTrack', () => {
    beforeEach(() => vi.mocked(axios.get).mockReset());

    it('prefers the currently playing stream and enriches it with the lifetime playcount', async () => {
        axios.get.mockImplementation(byUrl([
            ['streams/current', { status: 200, data: { item: { track: { id: 42, name: 'Track', artists: [{ name: 'Artist' }], albums: [{ image: 'https://img.example/cover.jpg' }] } } } }],
            ['top/tracks', { status: 200, data: { items: [{ streams: 77, track: { id: 42 } }, { streams: 1, track: { id: 1 } }] } }]
        ]));
        const track = await getStatsFmTrack('someone');
        expect(track).toMatchObject({ artist: 'Artist', name: 'Track', image: 'https://img.example/cover.jpg', nowPlaying: true, playCount: 77 });
    });

    it('falls back to the most recent stream with playCount 0 when the track is outside the top 250', async () => {
        axios.get.mockImplementation(byUrl([
            ['streams/current', { status: 200, data: {} }],
            ['streams/recent', { status: 200, data: { items: [{ track: { id: 9, name: 'Old song', artists: [{ name: 'Someone' }] } }] } }],
            ['top/tracks', { status: 200, data: { items: [] } }]
        ]));
        const track = await getStatsFmTrack('someone');
        expect(track).toMatchObject({ name: 'Old song', nowPlaying: false, playCount: 0 });
    });

    it('throws NO_SCROBBLES when the user never streamed anything', async () => {
        axios.get.mockImplementation(byUrl([
            ['streams/current', { status: 200, data: {} }],
            ['streams/recent', { status: 200, data: { items: [] } }]
        ]));
        await expect(getStatsFmTrack('someone')).rejects.toMatchObject({ code: 'NO_SCROBBLES' });
    });
});

describe('getStatsFmTop', () => {
    beforeEach(() => vi.mocked(axios.get).mockReset());

    it('maps top/artists entries and truncates to the requested limit', async () => {
        axios.get.mockResolvedValueOnce({
            status: 200,
            data: { items: [{ streams: 10, artist: { name: 'A' } }, { streams: 9, artist: { name: 'B' } }, { streams: 8, artist: { name: 'C' } }] }
        });
        const top = await getStatsFmTop('someone', 'artists', 'life', 2);
        expect(top).toEqual([{ label: 'A', secondary: '', streams: 10 }, { label: 'B', secondary: '', streams: 9 }]);
    });

    it('maps the "life" range to stats.fm\'s own "lifetime" query value', async () => {
        axios.get.mockResolvedValueOnce({ status: 200, data: { items: [] } });
        await getStatsFmTop('someone', 'tracks', 'life', 10);
        expect(axios.get).toHaveBeenCalledWith(expect.stringContaining('top/tracks'), expect.objectContaining({ params: { range: 'lifetime', limit: 10 } }));
    });

    it('propagates an invalid username as such', async () => {
        axios.get.mockImplementationOnce(() => Promise.reject({ response: { status: 404 } }));
        await expect(getStatsFmTop('nobody', 'tracks', 'life', 10)).rejects.toBeInstanceOf(StatsFmError);
    });
});
