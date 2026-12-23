import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { api, ids, schema } from "./setup";

const HOUR = 60 * 60 * 1000;

/** hoursAgo 時間前に count 回再生されたことにする */
const played = (clipId: string, hoursAgo: number, count: number) =>
  api.db.insert(schema.clipViewsHourly).values({ clipId, hour: Math.floor(Date.now() / HOUR) - hoursAgo, count });

describe("ランキング", () => {
  const ranking = async (query: string) =>
    (await api.guest().get(`/api/ranking${query}`)).body.clips.map(
      (c: { id: string; rank: number; periodViews: number }) => `${c.rank} ${c.id} ${c.periodViews}`,
    );

  test("期間内の再生数の順に並び、再生が無いクリップは載らない", async () => {
    await api.db.update(schema.clips).set({ views: 1000 }).where(eq(schema.clips.id, "c3"));
    await played("c1", 1, 5);
    await played("c1", 25, 100);
    await played("c2", 2, 10);
    assert.deepEqual(await ranking(""), ["1 c2 10", "2 c1 5"]);
    assert.deepEqual(await ranking("?period=day"), await ranking(""));
    assert.deepEqual(await ranking("?period=week"), ["1 c1 105", "2 c2 10"]);
    assert.deepEqual(await ranking("?period=all"), ["1 c3 1000", "2 c1 105", "3 c2 10"]);
    assert.deepEqual(await ranking("?period=week&game=apex"), ["1 c2 10"]);
  });

  test("知らない期間は 400", async () => {
    for (const period of ["year", "constructor", ""]) {
      assert.equal((await api.guest().get(`/api/ranking?period=${period}`)).status, 400, period);
    }
  });
});

describe("急上昇", () => {
  const trending = async (query = "") => ids((await api.guest().get(`/api/trending${query}`)).body.clips);

  test("たくさん再生された古いクリップより、いま伸びているクリップが上に来る", async () => {
    await played("c1", 40, 50);
    await played("c2", 0, 10);
    // 48 時間より前の再生は数えない
    await played("c3", 60, 1000);
    assert.deepEqual(await trending(), ["c2", "c1"]);
    assert.deepEqual(await trending("?game=valorant"), ["c1"]);
  });

  test("いいねも、再生 5 回分として数える", async () => {
    await played("c1", 0, 4);
    await (await api.as("jiro")).put("/api/clips/c2/like");
    assert.deepEqual(await trending(), ["c2", "c1"]);
  });
});
