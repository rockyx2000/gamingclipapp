import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { api, ids, schema, usernames } from "./setup";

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

  test("ゲーム・クリップ・ユーザーを返す", async () => {
    assert.deepEqual((await suggest("apex")).games, [
      { id: "g2", slug: "apex", name: "Apex Legends", genre: "バトルロイヤル" },
    ]);
    assert.deepEqual((await suggest("エース")).clips, [{ id: "c3", title: "エース", gameName: "VALORANT" }]);
    assert.deepEqual((await suggest("はな")).users, [
      { id: "u-hanako", username: "hanako", displayName: "はなこ", avatarUrl: "https://example.com/hanako.png" },
    ]);
  });

  test("@ を付けても、ユーザーを探せる", async () => {
    assert.deepEqual(usernames((await suggest("@hana")).users), ["hanako"]);
    assert.deepEqual(usernames((await suggest("＠hana")).users), ["hanako"]);
  });

  test("空の検索語や、% や @ だけでは何も返さない", async () => {
    for (const q of ["", "  ", "%", "@"]) assert.deepEqual(await suggest(q), { games: [], clips: [], users: [] }, q);
  });
});

describe("ユーザーの検索", () => {
  const search = async (q: string, client = api.guest()) =>
    usernames((await client.get(`/api/users/search?q=${encodeURIComponent(q)}`)).body.users);

  test("ユーザー名と表示名のどちらでも、ログインしていなくても探せる", async () => {
    assert.deepEqual(await search("ro"), ["jiro", "taro"]);
    assert.deepEqual(await search("HANA"), ["hanako"]);
    assert.deepEqual(await search("はな"), ["hanako"]);
    assert.deepEqual(await search("@taro"), ["taro"]);
    assert.deepEqual(await search("nobody"), []);
    assert.deepEqual(await search("_"), []);
  });

  test("前方一致（ユーザー名、表示名の順）を先にし、8 人まで返す", async () => {
    const add = (list: [username: string, displayName: string][]) =>
      api.db.insert(schema.users).values(
        list.map(([username, displayName]) => ({ id: username, username, displayName, avatarUrl: "" })),
      );
    await add([
      ["a_pro", "途中に含む"],
      ["b_name", "Proの人"],
      ["pro_z", "ユーザー名が先"],
    ]);
    assert.deepEqual(await search("pro"), ["pro_z", "b_name", "a_pro"]);
    await add(Array.from({ length: 9 }, (_, i) => [`many${i}`, "たくさん"]));
    assert.equal((await search("many")).length, 8);
  });

  test("検索語が空のときの一覧（メンションとタグの候補）は、ログインした人にだけ返す", async () => {
    assert.deepEqual(await search(""), []);
    assert.deepEqual(await search("@"), []);
    const taro = await api.as("taro");
    assert.deepEqual(await search("", taro), ["hanako", "jiro", "taro"]);
    assert.deepEqual(await search("@", taro), ["hanako", "jiro", "taro"]);
  });
});
