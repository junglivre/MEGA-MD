import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import config from '../../config.js';
import { getLastFmTrack, LastFmError, validateLastFmUsername } from '../../lib/lastfm.js';

vi.mock('axios', () => ({ default: { get: vi.fn() } }));

describe('Last.fm Pro-plan shutdown', () => {
    let originalKey;
    beforeEach(() => {
        originalKey = config.lastFmApiKey;
        config.lastFmApiKey = 'test-key';
        vi.mocked(axios.get).mockReset();
    });
    afterEach(() => {
        config.lastFmApiKey = originalKey;
    });

    it('treats a missing API key as disabled', async () => {
        config.lastFmApiKey = '';
        await expect(getLastFmTrack('someone')).rejects.toMatchObject({ code: 'DISABLED' });
        expect(axios.get).not.toHaveBeenCalled();
    });

    it('treats the real-world "Pro Required" rejection (HTTP 403, code 33) as disabled, not a generic failure', async () => {
        // Confirmed against the live API on 2026-12-03: Last.fm serves this
        // as an HTTP 403, which axios rejects for (not a 200 with data.error).
        axios.get.mockRejectedValueOnce({ response: { status: 403, data: { error: 33, message: 'Pro Required - ...' } } });
        await expect(validateLastFmUsername('someone')).rejects.toMatchObject({ code: 'DISABLED' });
    });

    it('also catches a Pro-required message without the documented code', async () => {
        axios.get.mockRejectedValueOnce({ response: { status: 403, data: { error: 99, message: 'This method requires a Pro plan.' } } });
        await expect(validateLastFmUsername('someone')).rejects.toMatchObject({ code: 'DISABLED' });
    });

    it('still reports an invalid username (error 6) as such, not disabled', async () => {
        axios.get.mockResolvedValueOnce({ data: { error: 6, message: 'User not found' } });
        await expect(validateLastFmUsername('someone')).rejects.toMatchObject({ code: 'INVALID_USERNAME' });
    });

    it('still works end to end when Last.fm answers normally', async () => {
        axios.get.mockResolvedValueOnce({
            data: { recenttracks: { track: [{ name: 'Song', artist: { name: 'Artist' }, image: [], '@attr': { nowplaying: 'true' } }] } }
        });
        axios.get.mockResolvedValueOnce({ data: { track: { userplaycount: '3' } } });
        const track = await getLastFmTrack('someone');
        expect(track).toMatchObject({ name: 'Song', artist: 'Artist', nowPlaying: true, playCount: 3 });
    });
});

describe('LastFmError', () => {
    it('defaults the message to the error code', () => {
        expect(new LastFmError('DISABLED').message).toBe('DISABLED');
    });
});
