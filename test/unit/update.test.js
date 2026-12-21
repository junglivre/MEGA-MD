import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { extractZip, updateViaGit } from '../../plugins/update.js';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

it('fast-forwards without deleting local changes and refuses diverged history', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mega update '));
    try {
        const remote = join(root, 'origin');
        const checkout = join(root, 'installed');
        git(root, 'init', '--initial-branch=main', remote);
        const commit = (repo, message) => git(repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.net', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-m', message);
        commit(remote, 'start');
        git(root, 'clone', '--local', remote, checkout);
        const localFile = join(checkout, 'local config.txt');
        await writeFile(localFile, 'keep me');
        commit(remote, 'published update');
        const head = git(remote, 'rev-parse', 'HEAD');
        await expect(updateViaGit(checkout)).resolves.toMatchObject({ newRev: head, alreadyUpToDate: false });
        expect(await readFile(localFile, 'utf8')).toBe('keep me');
        commit(remote, 'next release');
        commit(checkout, 'local work');
        const forkedHead = git(checkout, 'rev-parse', 'HEAD');
        await expect(updateViaGit(checkout)).rejects.toThrow();
        expect(git(checkout, 'rev-parse', 'HEAD')).toBe(forkedHead);
        expect(await readFile(localFile, 'utf8')).toBe('keep me');
    }
    finally {
        await rm(root, { recursive: true, force: true });
    }
});

it.skipIf(process.platform === 'win32')('unpacks a ZIP whose path contains spaces and apostrophes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mega unzip '));
    try {
        const archive = join(root, "bot's update.zip");
        const dest = join(root, "bot's install");
        await writeFile(join(root, 'version.txt'), '6.0.0');
        execFileSync('zip', ['-q', archive, 'version.txt'], { cwd: root });
        await extractZip(archive, dest);
        expect(await readFile(join(dest, 'version.txt'), 'utf8')).toBe('6.0.0');
    }
    finally {
        await rm(root, { recursive: true, force: true });
    }
});
