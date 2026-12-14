// Loads init.sql + demo-seed.sql into a Supabase database.
// Usage: SUPABASE_DB_URL=... CORE_DB_PASSWORD=... MEDICAL_DB_PASSWORD=... RESCUE_DB_PASSWORD=... node db/supabase-setup.cjs
const fs = require("fs");
const path = require("path");
const { Client } = require(path.join(__dirname, "../services/adoption-core/node_modules/pg"));

const vars = { core_password: "CORE_DB_PASSWORD", medical_password: "MEDICAL_DB_PASSWORD", rescue_password: "RESCUE_DB_PASSWORD" };
let sql = fs.readFileSync(path.join(__dirname, "init.sql"), "utf8").replace(/^\\getenv.*$/gm, "");
for (const [name, env] of Object.entries(vars)) {
  if (!process.env[env]) throw new Error(`${env} is required`);
  sql = sql.replaceAll(`:'${name}'`, `'${process.env[env].replaceAll("'", "''")}'`);
}
sql += "\n" + fs.readFileSync(path.join(__dirname, "demo-seed.sql"), "utf8");

(async () => {
  const client = new Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  await client.query(sql);
  const { rows } = await client.query("SELECT count(*)::int AS n FROM core.animals");
  console.log(`done: ${rows[0].n} animals`);
  await client.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
