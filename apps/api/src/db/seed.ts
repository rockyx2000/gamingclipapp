// 開発用のシードを入れるコマンド（npm run db:seed と、compose の api の起動時に実行する）

import { config } from "../config";
import { createDb } from "./client";
import { seedDatabase } from "./seed-database";

const { db, sql } = createDb(config.databaseUrl);
console.log(`seeded: ${await seedDatabase(db)}`);
await sql.end();
