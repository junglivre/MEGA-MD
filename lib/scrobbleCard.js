import { fileURLToPath } from 'node:url';
import axios from 'axios';
import sharp from 'sharp';

// PyMouse's New layout uses separate horizontal and vertical scales.
const WIDTH = 1600;
const HEIGHT = 750;
const sx = WIDTH / 600;
const sy = HEIGHT / 250;
const COVER = { left: Math.round(43 * sx), top: 35 * sy, width: 816, height: 444, radius: 26 * sx };
const AVATAR = { left: Math.round(518.5 * sx), top: 36 * sy, size: Math.round(49 * sx), radius: 15.21 * sx };
const BACKDROP = '#151515';
const segmenter = new Intl.Segmenter();
function inter(file, weight = file) {
    return { file: fileURLToPath(new URL(`../assets/fonts/Inter-${file}.ttf`, import.meta.url)), name: `Inter ${weight}` };
}
const BOLD = inter('Bold');
const HEAVY = inter('ExtraBold', 'Extra-Bold');
const BLACK = inter('Black');

function roundedTile(width, height, radius, fill) {
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="${radius}" fill="${fill}"/></svg>`);
}

const coverMask = roundedTile(COVER.width, COVER.height, COVER.radius, 'white');
const coverPlaceholder = roundedTile(COVER.width, COVER.height, COVER.radius, '#ffffff16');
const avatarTile = roundedTile(AVATAR.size, AVATAR.size, AVATAR.radius, '#ffffff16');

function singleLine(value) {
    return String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\ufffe\uffff\s]+/gu, ' ').trim();
}

function escapeMarkup(text) {
    return text.replace(/[<>&]/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[char]));
}

async function textLayer(text, { x, y, size, maxWidth, align = 'left', face = HEAVY, opacity = 93 }) {
    // Pango returns a tightly cropped glyph image; measure its actual width
    // instead of guessing from string length (proportional fonts and emoji).
    const graphemes = [];
    for (const { segment } of segmenter.segment(text)) {
        if (graphemes.length === 256) {
            graphemes.push('…');
            break;
        }
        graphemes.push(segment);
    }
    const render = str => sharp({
        text: {
            text: `<span foreground="#ffffff" alpha="${opacity}%">${escapeMarkup(str)}</span>`,
            font: `${face.name} ${size * sx}`,
            fontfile: face.file,
            rgba: true
        }
    }).raw().toBuffer({ resolveWithObject: true });
    let layer = await render(graphemes.join(''));
    if (layer.info.width > maxWidth) {
        let low = 0;
        let high = graphemes.length;
        layer = await render('…');
        while (high - low > 1) {
            const middle = Math.floor((high + low) / 2);
            const candidate = await render(`${graphemes.slice(0, middle).join('')}…`);
            if (candidate.info.width > maxWidth) high = middle;
            else {
                low = middle;
                layer = candidate;
            }
        }
    }
    const { width, height, channels } = layer.info;
    const left = Math.round(x - (align === 'right' ? width : align === 'center' ? width / 2 : 0));
    return { input: layer.data, raw: { width, height, channels }, left, top: Math.round(y - height / 2) };
}

async function loadCover(url) {
    if (!url) return null;
    try {
        const { data } = await axios.get(url, {
            responseType: 'arraybuffer', timeout: 15000, maxContentLength: 8 * 1024 * 1024
        });
        return await sharp(data, { limitInputPixels: 16_000_000, autoOrient: true })
            .resize(COVER.width, COVER.height).flatten({ background: BACKDROP }).toColourspace('srgb')
            .raw().toBuffer({ resolveWithObject: true });
    }
    catch {
        return null;
    }
}

async function backdrop(cover) {
    if (!cover) return sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: BACKDROP } });
    // The blur removes detail, so render it at quarter scale and upscale once.
    const width = WIDTH / 4;
    const height = Math.round(HEIGHT / 4);
    const base = sharp(cover.data, { raw: cover.info }).resize(width, height);
    const [near, far] = await Promise.all([
        base.clone().blur(3.35 * sx / 4).raw().toBuffer(),
        base.blur(26.25 * sx / 4).raw().toBuffer()
    ]);
    const stride = width * 3;
    for (let y = 0; y < height; y++) {
        const blend = Math.min(1, y / (height * 0.54));
        for (let i = y * stride; i < (y + 1) * stride; i++)
            near[i] = Math.round((near[i] * (1 - blend) + far[i] * blend) * 0.74);
    }
    return sharp(near, { raw: { width, height, channels: 3 } }).resize(WIDTH, HEIGHT, { fit: 'fill' });
}

async function coverLayer(cover) {
    if (!cover) return { input: coverPlaceholder, left: COVER.left, top: COVER.top };
    const { data, info } = await sharp(cover.data, { raw: cover.info }).ensureAlpha()
        .composite([{ input: coverMask, blend: 'dest-in' }])
        .raw().toBuffer({ resolveWithObject: true });
    return { input: data, raw: info, left: COVER.left, top: COVER.top };
}

export async function renderScrobbleCard(track) {
    const cover = await loadCover(track.image);
    const username = singleLine(track.username).replace(/^[@\p{Cf}]+/u, '').trimStart();
    const initial = segmenter.segment(username)[Symbol.iterator]().next().value?.segment.toUpperCase() || '?';
    const status = singleLine(track.statusLabel).replace(/\.+$/, '').toLowerCase();
    const right = { x: 506 * sx, maxWidth: 145 * sx, align: 'right' };
    const below = { x: COVER.left, maxWidth: 524 * sx };
    const text = [
        [username && `@${username}`, { ...right, y: 51.5 * sy, size: 21 }],
        [status, { ...right, y: 70.5 * sy, size: 16, face: BOLD, opacity: 62 }],
        [track.extraLabel, { ...right, y: 87 * sy, size: 12, face: BOLD, opacity: 62 }],
        [track.lovedLabel && `♥ ${track.lovedLabel}`, { ...right, y: (track.extraLabel ? 102 : 87) * sy, size: 12, face: BOLD }],
        [track.name, { ...below, y: 200.5 * sy, size: 23 }],
        [track.artist, { ...below, y: 222 * sy, size: 16.5, opacity: 62 }],
        [initial, { x: AVATAR.left + AVATAR.size / 2, y: AVATAR.top + AVATAR.size / 2, size: 23.5, maxWidth: AVATAR.size - 16, align: 'center', face: BLACK, opacity: 100 }]
    ];
    const [base, artwork, ...labels] = await Promise.all([
        backdrop(cover),
        coverLayer(cover),
        ...text.map(([value, options]) => [singleLine(value), options])
            .filter(([value]) => /[^\p{Cf}\s]/u.test(value))
            .map(([value, options]) => textLayer(value, options))
    ]);
    return base.composite([
        artwork,
        { input: avatarTile, left: AVATAR.left, top: AVATAR.top },
        ...labels
    ]).jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toBuffer();
}
