import { afterEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import sharp from 'sharp';
import { renderScrobbleCard } from '../../lib/scrobbleCard.js';

const image = 'https://cover.example/art.jpg';

async function crop(card, left, top, width, height) {
    return sharp(card).extract({ left, top, width, height }).raw().toBuffer();
}

afterEach(() => vi.restoreAllMocks());

it('retains the album art, masks the corners and darkens the backdrop', async () => {
    const data = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#f02030' } }).png().toBuffer();
    vi.spyOn(axios, 'get').mockResolvedValue({ data });
    const card = await renderScrobbleCard({ username: 'Alice', image, name: 'Faixa', artist: 'Artista' });
    const { format, width, height } = await sharp(card).metadata();
    expect({ format, width, height }).toEqual({ format: 'jpeg', width: 1600, height: 750 });
    const [cover, corner, outside] = await Promise.all([
        crop(card, 400, 300, 1, 1), crop(card, 119, 110, 1, 1), crop(card, 90, 110, 1, 1)
    ]);
    expect(cover[0]).toBeGreaterThan(corner[0] + 40);
    expect(Math.abs(corner[0] - outside[0])).toBeLessThan(5);
});

it('renders readable text when the cover is corrupt and the title is oversized', async () => {
    vi.spyOn(axios, 'get').mockResolvedValue({ data: Buffer.from('not an image') });
    const card = await renderScrobbleCard({
        image, username: 'Ágata', name: '長い & <título> 👩🏽‍🎤 '.repeat(50),
        artist: 'Artista', statusLabel: 'Está ouvindo.', extraLabel: 'Reproduções: 42'
    });
    const [artwork, title, rightMargin] = await Promise.all([
        crop(card, 400, 300, 1, 1), crop(card, 115, 550, 1397, 79), crop(card, 1520, 550, 80, 79)
    ]);
    expect(artwork[0]).toBeGreaterThan(30);
    expect(artwork[0]).toBeLessThan(65);
    expect(title.some(channel => channel > 200)).toBe(true);
    expect(rightMargin.every(channel => channel < 35)).toBe(true);
});
