import assert from "node:assert/strict";
import { test } from "node:test";
import { count, eq, sql } from "drizzle-orm";
import { seedClips, seedRecruits } from "@gamingclipapp/shared/seed";
import { api, schema } from "./setup";
import { seedDatabase } from "../src/db/seed-database";

const total = async (table: typeof schema.clips | typeof schema.recruitPosts | typeof schema.clipComments) =>
  (await api.db.select({ n: count() }).from(table))[0].n;

test("シードは流し直しても増えず、消した見本も、直した内容も戻さない", async () => {
  await api.db.execute(sql`truncate users, games cascade`);
  await seedDatabase(api.db);
  assert.equal(await total(schema.clips), seedClips.length);
  assert.equal(await total(schema.recruitPosts), seedRecruits.length);
  const comments = await total(schema.clipComments);
  assert.ok(comments > 0);

  // 見本のクリップは、シードを流しただけで再生でき、ランキングにも載る
  const guest = api.guest();
  const [deleted, edited] = seedClips;
  assert.equal((await guest.get(deleted.videoUrl, { range: "bytes=0-0" })).status, 206);
  assert.ok((await guest.get("/api/ranking")).body.clips.length > 0);

  await api.db.delete(schema.clips).where(eq(schema.clips.id, deleted.id));
  await api.db.update(schema.clips).set({ title: "直した" }).where(eq(schema.clips.id, edited.id));
  await api.db.delete(schema.recruitPosts).where(eq(schema.recruitPosts.id, seedRecruits[0].id));
  const remaining = await total(schema.clipComments);

  await seedDatabase(api.db);
  assert.equal(await total(schema.clips), seedClips.length - 1);
  assert.equal(await total(schema.recruitPosts), seedRecruits.length - 1);
  assert.equal(await total(schema.clipComments), remaining);
  assert.equal((await guest.get(`/api/clips/${edited.id}`)).body.clip.title, "直した");
});
