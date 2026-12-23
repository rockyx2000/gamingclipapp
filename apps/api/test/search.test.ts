import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { api, ids, usernames } from "./setup";

test("ゲームは、名前か slug とジャンルで絞り込める", async () => {
  const list = async (query: string) => ids((await api.guest().get(`/api/games${query}`)).body.games);
  assert.deepEqual(await list(""), ["g1", "g2"]);
  assert.deepEqual(await list("?q=legends"), ["g2"]);
  assert.deepEqual(await list("?q=VALO"), ["g1"]);
  assert.deepEqual(await list(`?genre=${encodeURIComponent("FPS・TPS")}`), ["g1"]);
  const { game } = (await api.guest().get("/api/games/valorant")).body;
  assert.equal(game.clipCount, 2);
  assert.equal((await api.guest().get("/api/games/none")).status, 404);
});

describe("検索欄の候補", () => {
  const suggest = async (q: string) =>
    (await api.guest().get(`/api/search/suggest?q=${encodeURIComponent(q)}`)).body;

  test("ゲームとクリップを返す", async () => {
    assert.deepEqual((await suggest("apex")).games, [
      { id: "g2", slug: "apex", name: "Apex Legends", genre: "バトルロイヤル" },
    ]);
    assert.deepEqual((await suggest("エース")).clips, [{ id: "c3", title: "エース", gameName: "VALORANT" }]);
  });

  test("空の検索語や、% だけでは何も返さない", async () => {
    for (const q of ["", "  ", "%"]) {
      const { games, clips } = await suggest(q);
      assert.deepEqual([games, clips], [[], []], q);
    }
  });
});

test("ユーザーの検索（メンションとタグの候補）は、ログインした人だけが使える", async () => {
  const taro = await api.as("taro");
  const search = async (q: string) =>
    usernames((await taro.get(`/api/users/search?q=${encodeURIComponent(q)}`)).body.users);
  assert.deepEqual(await search("ro"), ["jiro", "taro"]);
  assert.deepEqual(await search("はな"), ["hanako"]);
  assert.deepEqual(await search(""), ["hanako", "jiro", "taro"]);
  assert.deepEqual(await search("_"), []);
  assert.equal((await api.guest().get("/api/users/search?q=ta")).status, 401);
});
