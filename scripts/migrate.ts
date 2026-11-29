/**
 * Apply SQL files in supabase/migrations to DATABASE_URL, in name order.
 * Applied files are recorded in public._onyx_migrations so each runs once.
 *
 *   npm run db:migrate
 */
import "./load-env";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { env } from "../src/lib/env";

async function main() {
  const dir = path.join(process.cwd(), "supabase", "migrations");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();

  const connectionString = env.databaseUrl;
  const isLocal = /@(localhost|127\.0\.0\.1)(:|\/)/.test(connectionString);
  // Supabase requires TLS; its certificate is not in Node's default CA store.
  const client = new Client({ connectionString, ssl: isLocal ? false : { rejectUnauthorized: false } });
  await client.connect();

  try {
    await client.query(
      "create table if not exists public._onyx_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const { rows } = await client.query<{ name: string }>("select name from public._onyx_migrations");
    const applied = new Set(rows.map((r) => r.name));

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`- ${file} (already applied)`);
        continue;
      }
      const sql = await readFile(path.join(dir, file), "utf8");
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into public._onyx_migrations (name) values ($1)", [file]);
        await client.query("commit");
        console.log(`✓ ${file}`);
      } catch (err) {
        await client.query("rollback");
        throw err;
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
