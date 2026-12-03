// Shared "now playing" card renderer for every scrobbling integration
// (Last.fm, ListenBrainz, stats.fm). Knows nothing about any particular
// service's API: callers fetch the track data and pass already-localized
// strings in. Extracted from lib/lastfm.js so the three modules render an
// identical card instead of three near-duplicate SVGs.
import axios from 'axios';
import sharp from 'sharp';

const FALLBACK_COVER = 'https://telegra.ph/file/bdcf492162713ea5633a1.jpg';

function escapeXml(value) {
    return String(value ?? '').replace(/[<>&'"]/g, character => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[character]));
}

function truncate(value, length) {
    const text = String(value || '');
    return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

async function downloadCover(url) {
    try {
        const response = await axios.get(url, { responseType: 'arraybuffer', timeout: 15000 });
        return Buffer.from(response.data);
    }
    catch {
        return null;
    }
}

/**
 * Renders the 600x250 "now playing"/"recently played" card: blurred cover as
 * background, the cover itself top-left, username/status/track/artist, and
 * an optional "extra" row (plays count, loved, ...).
 *
 * `track`: { username, artist, name, image, statusLabel, extraLabel? }.
 * `image` falls back to a neutral placeholder when the service has none.
 */
export async function renderScrobbleCard(track) {
    const cover = await downloadCover(track.image || FALLBACK_COVER);
    const base = cover
        ? await sharp(cover).resize(600, 250, { fit: 'cover' }).blur(18).modulate({ brightness: 0.82, saturation: 0.95 }).jpeg().toBuffer()
        : await sharp({ create: { width: 600, height: 250, channels: 3, background: '#151515' } }).jpeg().toBuffer();
    const coverLayer = cover
        ? await sharp(cover).resize(200, 200, { fit: 'cover' }).jpeg().toBuffer()
        : null;
    const artist = truncate(track.artist, 30);
    const name = truncate(track.name, 26);
    const username = truncate(`@${track.username}`, 24);
    const extra = track.extraLabel ? `<text x="260" y="198" class="muted">${escapeXml(track.extraLabel)}</text>` : '';
    const extraY = track.extraLabel ? 216 : 198;
    const loved = track.lovedLabel ? `<text x="430" y="${extraY}" class="small">♥ ${escapeXml(track.lovedLabel)}</text>` : '';
    const svg = `<svg width="600" height="250" xmlns="http://www.w3.org/2000/svg">
      <rect width="600" height="250" fill="#000" fill-opacity=".20"/>
      <rect x="16" y="16" width="218" height="218" rx="8" fill="#000" fill-opacity=".16"/>
      <style>.title{font:700 20px Arial,sans-serif;fill:#fff}.artist{font:18px Arial,sans-serif;fill:#eee}.small{font:14px Arial,sans-serif;fill:#eee}.muted{font:14px Arial,sans-serif;fill:#bbb}</style>
      <text x="260" y="48" class="muted">${escapeXml(track.statusLabel)}</text>
      <text x="260" y="83" class="title">${escapeXml(name)}</text>
      <text x="260" y="113" class="artist">${escapeXml(artist)}</text>
      <text x="260" y="174" class="small">${escapeXml(username)}</text>
      ${extra}
      ${loved}
    </svg>`;
    const composite = [{ input: Buffer.from(svg), left: 0, top: 0 }];
    if (coverLayer)
        composite.unshift({ input: coverLayer, left: 25, top: 25 });
    return sharp(base).composite(composite).jpeg({ quality: 94 }).toBuffer();
}
