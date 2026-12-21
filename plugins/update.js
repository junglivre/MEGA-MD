import config from '../config.js';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
import { execFile, spawn } from 'node:child_process';
import fs from 'fs';
import path from 'path';
import https from 'https';
function run(file, args, options) {
    return new Promise((resolve, reject) => {
        execFile(file, args, { windowsHide: true, ...options }, (err, stdout, stderr) => {
            if (err)
                return reject(new Error(stderr || stdout || err.message, { cause: err }));
            resolve(stdout);
        });
    });
}
async function hasGitRepo() {
    const gitDir = path.join(process.cwd(), '.git');
    if (!fs.existsSync(gitDir))
        return false;
    try {
        await run('git', ['--version']);
        return true;
    }
    catch {
        return false;
    }
}
export async function updateViaGit(cwd) {
    const git = (...args) => run('git', args, { cwd });
    const oldRev = (await git('rev-parse', 'HEAD')).trim();
    await git('fetch', 'origin', 'main');
    await git('merge', '--ff-only', 'FETCH_HEAD');
    const newRev = (await git('rev-parse', 'HEAD')).trim();
    const alreadyUpToDate = oldRev === newRev;
    const commits = alreadyUpToDate ? '' : await git('log', '--pretty=format:%h %s (%an)', `${oldRev}..${newRev}`).catch(() => '');
    const files = alreadyUpToDate ? '' : await git('diff', '--name-status', oldRev, newRev).catch(() => '');
    return { oldRev, newRev, alreadyUpToDate, commits, files };
}
function downloadFile(url, dest, visited = new Set()) {
    return new Promise((resolve, reject) => {
        try {
            if (visited.has(url) || visited.size > 5) {
                return reject(new Error('Too many redirects'));
            }
            visited.add(url);
            const useHttps = url.startsWith('https://');
            const http = require('http');
            const client = useHttps ? https : http;
            const req = client.get(url, {
                headers: {
                    'User-Agent': 'MegaBot-Updater/1.0',
                    'Accept': '*/*'
                }
            }, (res) => {
                if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
                    const location = res.headers.location;
                    if (!location)
                        return reject(new Error(`HTTP ${res.statusCode} without Location`));
                    const nextUrl = new URL(location, url).toString();
                    res.resume();
                    return downloadFile(nextUrl, dest, visited).then(resolve).catch(reject);
                }
                if (res.statusCode !== 200) {
                    return reject(new Error(`HTTP ${res.statusCode}`));
                }
                const file = fs.createWriteStream(dest);
                res.pipe(file);
                file.on('finish', () => file.close(resolve));
                file.on('error', (err) => {
                    try {
                        file.close(() => { });
                    }
                    catch { }
                    fs.unlink(dest, () => reject(err));
                });
            });
            req.on('error', (err) => {
                fs.unlink(dest, () => reject(err));
            });
        }
        catch (e) {
            reject(e);
        }
    });
}
export async function extractZip(zipPath, outDir) {
    if (process.platform === 'win32') {
        await run('powershell', [
            '-NoProfile', '-NonInteractive', '-Command',
            '$ErrorActionPreference = "Stop"; Expand-Archive -LiteralPath $env:MEGA_UPDATE_ZIP -DestinationPath $env:MEGA_UPDATE_DIR -Force'
        ], { env: { ...process.env, MEGA_UPDATE_ZIP: zipPath, MEGA_UPDATE_DIR: outDir } });
        return;
    }
    const commands = [
        ['unzip', ['-o', zipPath, '-d', outDir]],
        ['7z', ['x', '-y', zipPath, `-o${outDir}`]],
        ['busybox', ['unzip', '-o', zipPath, '-d', outDir]]
    ];
    let extractionError;
    for (const [file, args] of commands) {
        try {
            await run(file, args);
            return;
        }
        catch (error) {
            if (error.cause?.code !== 'ENOENT') extractionError = error;
        }
    }
    if (extractionError) throw extractionError;
    throw new Error('No system unzip tool found (unzip/7z/busybox). Use Git mode or install an extractor.');
}

async function installDependencies() {
    const args = ['install', '--no-audit', '--no-fund'];
    if (process.platform === 'win32') {
        const localNpm = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
        const npmCli = fs.existsSync(localNpm)
            ? localNpm
            : path.join(process.env.APPDATA || path.dirname(process.execPath), 'npm', 'node_modules', 'npm', 'bin', 'npm-cli.js');
        return run(process.execPath, [npmCli, ...args]);
    }
    return run('npm', args);
}
function copyRecursive(src, dest, ignore = [], relative = '', outList = []) {
    if (!fs.existsSync(dest))
        fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
        if (ignore.includes(entry))
            continue;
        const s = path.join(src, entry);
        const d = path.join(dest, entry);
        const stat = fs.lstatSync(s);
        if (stat.isDirectory()) {
            copyRecursive(s, d, ignore, path.join(relative, entry), outList);
        }
        else {
            fs.copyFileSync(s, d);
            if (outList)
                outList.push(path.join(relative, entry).replace(/\\/g, '/'));
        }
    }
}
async function updateViaZip(sock, chatId, message, zipOverride) {
    const zipUrl = (zipOverride || config.updateZipUrl || process.env.UPDATE_ZIP_URL || '').trim();
    if (!zipUrl) {
        throw new Error('No ZIP URL configured. Set config.updateZipUrl or UPDATE_ZIP_URL env.');
    }
    const tmpDir = path.join(process.cwd(), 'temp');
    if (!fs.existsSync(tmpDir))
        fs.mkdirSync(tmpDir, { recursive: true });
    const zipPath = path.join(tmpDir, 'update.zip');
    await downloadFile(zipUrl, zipPath);
    const extractTo = path.join(tmpDir, 'update_extract');
    if (fs.existsSync(extractTo))
        fs.rmSync(extractTo, { recursive: true, force: true });
    await extractZip(zipPath, extractTo);
    const [root] = fs.readdirSync(extractTo).map(n => path.join(extractTo, n));
    const srcRoot = fs.existsSync(root) && fs.lstatSync(root).isDirectory() ? root : extractTo;
    const ignore = ['node_modules', '.git', 'session', 'tmp', 'tmp/', 'temp', 'data', 'baileys_store.json'];
    const copied = [];
    let preservedOwner = null;
    let preservedBotOwner = null;
    try {
        const currentSettings = (await import('../config.js')).default;
        preservedOwner = currentSettings && currentSettings.ownerNumber ? String(currentSettings.ownerNumber) : null;
        preservedBotOwner = currentSettings && currentSettings.botOwner ? String(currentSettings.botOwner) : null;
    }
    catch { }
    copyRecursive(srcRoot, process.cwd(), ignore, '', copied);
    if (preservedOwner) {
        try {
            const settingsPath = path.join(process.cwd(), 'config.js');
            if (fs.existsSync(settingsPath)) {
                let text = fs.readFileSync(settingsPath, 'utf8');
                text = text.replace(/ownerNumber:\s*'[^']*'/, `ownerNumber: '${preservedOwner}'`);
                if (preservedBotOwner) {
                    text = text.replace(/botOwner:\s*'[^']*'/, `botOwner: '${preservedBotOwner}'`);
                }
                fs.writeFileSync(settingsPath, text);
            }
        }
        catch { }
    }
    try {
        fs.rmSync(extractTo, { recursive: true, force: true });
    }
    catch { }
    try {
        fs.rmSync(zipPath, { force: true });
    }
    catch { }
    return { copiedFiles: copied };
}
async function restartProcess() {
    // Check if running in Docker
    try {
        const { existsSync } = await import('fs');
        if (existsSync('/.dockerenv')) {
            setTimeout(() => process.exit(1), 500);
            return;
        }
    }
    catch { }
    // PM2 supervises this process; don't restart other apps.
    if (process.env.pm_id !== undefined) {
        setTimeout(() => process.exit(0), 500);
        return;
    }
    // Spawn new process (VPS/bare metal)
    try {
        const child = spawn(process.execPath, process.argv.slice(1), {
            detached: true,
            stdio: 'ignore',
            cwd: process.cwd(),
            env: process.env
        });
        child.unref();
        setTimeout(() => process.exit(0), 1500);
        return;
    }
    catch { }
    setTimeout(() => process.exit(0), 500);
}
export default {
    command: 'update',
    aliases: ['upgrade', 'restart'],
    category: 'owner',
    description: 'Update bot from git or zip without stopping',
    usage: '.update [zip_url]',
    ownerOnly: true,
    async handler(sock, message, args, context) {
        const { chatId, channelInfo, t } = context;
        try {
            await sock.sendMessage(chatId, {
                text: t('p.update.updating'),
                ...channelInfo
            }, { quoted: message });
            let changesSummary = '';
            if (await hasGitRepo()) {
                const { oldRev, newRev, alreadyUpToDate, commits, files } = await updateViaGit();
                if (alreadyUpToDate) {
                    changesSummary = t('p.update.alreadyUpToDate', { rev: newRev.substring(0, 7) });
                }
                else {
                    changesSummary = `${t('p.update.updatedSuccess')}\n\n`;
                    changesSummary += `${t('p.update.oldRev', { rev: oldRev.substring(0, 7) })}\n`;
                    changesSummary += `${t('p.update.newRev', { rev: newRev.substring(0, 7) })}\n\n`;
                    if (commits) {
                        const commitLines = String(commits).split('\n').slice(0, 5);
                        changesSummary += `${t('p.update.recentCommits')}\n${commitLines.map(c => `• ${c}`).join('\n')}\n\n`;
                    }
                    if (files) {
                        const fileLines = String(files).split('\n').slice(0, 10);
                        changesSummary += `${t('p.update.changedFiles')}\n${fileLines.map(f => `• ${f}`).join('\n')}`;
                        if (String(files).split('\n').length > 10) {
                            changesSummary += `\n${t('p.update.andMore', { count: String(files).split('\n').length - 10 })}`;
                        }
                    }
                }
                await installDependencies();
            }
            else {
                const zipOverride = args[0] || null;
                const { copiedFiles } = await updateViaZip(sock, chatId, message, zipOverride);
                changesSummary = `${t('p.update.updatedFromZip')}\n\n`;
                changesSummary += `${t('p.update.filesUpdated', { count: copiedFiles.length })}\n\n`;
                if (copiedFiles.length > 0) {
                    const shown = copiedFiles.slice(0, 10);
                    changesSummary += `${t('p.update.recentChanges')}\n${shown.map(f => `• ${f}`).join('\n')}`;
                    if (copiedFiles.length > 10) {
                        changesSummary += `\n${t('p.update.andMoreFiles', { count: copiedFiles.length - 10 })}`;
                    }
                }
            }
            try {
                delete require.cache[require.resolve('../config')];
                const newSettings = (await import('../config.js')).default;
                const v = newSettings.version || 'unknown';
                changesSummary += `\n\n${t('p.update.version', { version: v })}`;
            }
            catch { }
            await sock.sendMessage(chatId, {
                text: `${changesSummary}\n\n${t('p.update.restarting')}`,
                ...channelInfo
            }, { quoted: message });
            await new Promise(resolve => setTimeout(resolve, 1000));
            await restartProcess();
        }
        catch (err) {
            console.error('Update failed:', err);
            await sock.sendMessage(chatId, {
                text: `${t('p.update.failed')}\n${String(err.message || err)}`,
                ...channelInfo
            }, { quoted: message });
        }
    }
};
