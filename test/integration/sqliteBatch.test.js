import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';

const storeUrl = new URL('../../lib/lightweight_store.js', import.meta.url).href;

it('keeps the newest SQLite messages per chat and reads both old and new rows', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'mega sqlite test '));
    const env = { ...process.env, MONGO_URL: '', POSTGRES_URL: '', MYSQL_URL: '', DB_URL: join(cwd, 'store.db') };
    try {
        // Isolate the store's signal listeners, timer and database handle.
        execFileSync(process.execPath, ['--input-type=module', '-e', String.raw`
            import assert from 'node:assert/strict';
            import { EventEmitter } from 'node:events';
            import { createRequire } from 'node:module';
            import { deflateSync } from 'node:zlib';
            try {
                const { default: store } = await import(process.argv[1]);
                const Database = createRequire(process.argv[1])('better-sqlite3');
                const db = new Database(process.env.DB_URL);
                const event = new EventEmitter();
                store.bind(event);
                const [upsert] = event.listeners('messages.upsert');
                const a = 'first@g.us';
                const b = 'second@g.us';
                const message = (jid, id, conversation) => ({ key: { remoteJid: jid, id }, message: { conversation } });
                const original = message(b, 'legacy', 'compressão anterior');
                db.prepare('INSERT INTO messages VALUES (?, ?, ?, ?)').run(b, 'legacy', 1, deflateSync(JSON.stringify(original)));

                const batch = Array.from({ length: 74 }, (_, i) => message(a, 'a' + i, 'hello ' + i));
                const longer = 'é'.repeat(330);
                batch.push(message(b, 'large', longer));
                batch.push(message(a, 'a30', 'última entrega do mesmo ID'));
                batch.push(message(b, undefined, 'sem ID'));
                await upsert({ messages: batch });

                const stored = db.prepare('SELECT COUNT(*) AS count FROM messages WHERE jid = ?');
                assert.equal(stored.get(a).count, 70);
                assert.equal(stored.get(b).count, 2);
                assert.equal(await store.loadMessage(a, 'a3'), null);
                assert.deepEqual(await store.loadMessage(a, 'a4'), batch[4]);
                assert.deepEqual(await store.loadMessage(a, 'a30'), batch.at(-2));
                assert.deepEqual(await store.loadMessage(b, 'legacy'), original);
                assert.equal((await store.loadMessage(b, 'large')).message.conversation, longer);
                assert.equal(store.messages[a].at(-1).key.id, 'a30');
                db.close();
                process.exit(0);
            } catch (err) {
                console.error(err);
                process.exit(1);
            }
        `, storeUrl], { cwd, env, timeout: 4000 });
    }
    finally {
        rmSync(cwd, { recursive: true, force: true });
    }
});
