import { describe, expect, it } from 'vitest';
import { parseSfTopArgs } from '../../plugins/sftop.js';

describe('parseSfTopArgs', () => {
    it('defaults to all-time top tracks with no arguments', () => {
        expect(parseSfTopArgs([])).toEqual({ category: 'tracks', range: 'life' });
    });

    it('recognizes a category in Portuguese', () => {
        expect(parseSfTopArgs(['artistas'])).toEqual({ category: 'artists', range: 'life' });
        expect(parseSfTopArgs(['albuns'])).toEqual({ category: 'albums', range: 'life' });
        expect(parseSfTopArgs(['generos'])).toEqual({ category: 'genres', range: 'life' });
    });

    it('is accent-insensitive and case-insensitive', () => {
        expect(parseSfTopArgs(['ÁLBUNS'])).toEqual({ category: 'albums', range: 'life' });
        expect(parseSfTopArgs(['GÊNEROS'])).toEqual({ category: 'genres', range: 'life' });
    });

    it('recognizes a range regardless of argument order', () => {
        expect(parseSfTopArgs(['mes'])).toEqual({ category: 'tracks', range: 'weeks' });
        expect(parseSfTopArgs(['albuns', 'sempre'])).toEqual({ category: 'albums', range: 'life' });
        expect(parseSfTopArgs(['sempre', 'generos'])).toEqual({ category: 'genres', range: 'life' });
        expect(parseSfTopArgs(['7d'])).toEqual({ category: 'tracks', range: 'days' });
    });

    it('ignores unknown tokens', () => {
        expect(parseSfTopArgs(['blah'])).toEqual({ category: 'tracks', range: 'life' });
    });
});
