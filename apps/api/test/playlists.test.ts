import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { api, ids, schema, type Client } from "./setup";

async function create(client: Client, body: Record<string, unknown> = {}) {
  const res = await client.post("/api/playlists", { title: "神プレイ集", ...body });
  assert.equal(res.status, 201);
  return res.body.playlist;
}

describe("プレイリストの作成", () => {
  test("クリップを入れて作れて、自分の一覧に出る", async () => {
    const taro = await api.as("taro");
    const playlist = await create(taro, { title: " 神プレイ集 ", clipId: "c3" });
    assert.equal(playlist.title, "神プレイ集");
    // 公開すると選んだときだけ、ほかの人に見える
    assert.equal(playlist.visibility, "private");
    assert.equal(playlist.owner.username, "taro");
    assert.deepEqual(ids(playlist.clips), ["c3"]);

    assert.deepEqual(ids((await taro.get("/api/playlists")).body.playlists), [playlist.id]);
    assert.deepEqual((await (await api.as("hanako")).get("/api/playlists")).body.playlists, []);
    assert.equal((await api.guest().get("/api/playlists")).status, 401);
    assert.equal((await api.guest().post("/api/playlists", { title: "a" })).status, 401);
  });

  test("不正な入力は断る", async () => {
    const taro = await api.as("taro");
    const send = async (body: unknown) => (await taro.post("/api/playlists", body)).status;
    assert.equal(await send({}), 400);
    assert.equal(await send({ title: "あ".repeat(101) }), 400);
    assert.equal(await send({ title: "a", description: "あ".repeat(1001) }), 400);
    assert.equal(await send({ title: "a", visibility: "secret" }), 400);
    assert.equal(await send({ title: "a", clipId: "none" }), 404);
    assert.deepEqual((await taro.get("/api/playlists")).body.playlists, []);
  });

  test("1 人 100 個まで", async () => {
    const taro = await api.as("taro");
    const now = new Date();
    await api.db.insert(schema.playlists).values(
      Array.from({ length: 99 }, (_, i) => ({
        id: `p${i}`,
        ownerId: "u-taro",
        title: "a",
        createdAt: now,
        updatedAt: now,
      })),
    );
    await create(taro);
    assert.equal((await taro.post("/api/playlists", { title: "101 個め" })).status, 400);
  });
});

describe("プレイリストの公開範囲", () => {
  test("公開は誰でも見られ、変えられるのは持ち主だけ", async () => {
    const [taro, hanako] = await Promise.all(["taro", "hanako"].map(api.as));
    const { id } = await create(taro, { visibility: "public" });
    assert.equal((await api.guest().get(`/api/playlists/${id}`)).status, 200);
    assert.equal((await hanako.patch(`/api/playlists/${id}`, { title: "x" })).status, 403);
    assert.equal((await hanako.post(`/api/playlists/${id}/clips`, { clipId: "c1" })).status, 403);
    assert.equal((await hanako.delete(`/api/playlists/${id}/clips/c1`)).status, 403);
    assert.equal((await hanako.delete(`/api/playlists/${id}`)).status, 403);
    assert.equal((await api.guest().delete(`/api/playlists/${id}`)).status, 401);
  });

  test("非公開は、ほかの人には無いものとして扱う", async () => {
    const [taro, hanako] = await Promise.all(["taro", "hanako"].map(api.as));
    const { id } = await create(taro, { visibility: "private" });
    assert.equal((await taro.get(`/api/playlists/${id}`)).status, 200);
    assert.equal((await api.guest().get(`/api/playlists/${id}`)).status, 404);
    assert.equal((await hanako.get(`/api/playlists/${id}`)).status, 404);
    assert.equal((await hanako.patch(`/api/playlists/${id}`, { title: "x" })).status, 404);
    assert.equal((await hanako.post(`/api/playlists/${id}/clips`, { clipId: "c1" })).status, 404);
    assert.equal((await hanako.delete(`/api/playlists/${id}`)).status, 404);
  });

  test("プロフィールには、本人が見ても公開分だけが並ぶ", async () => {
    const taro = await api.as("taro");
    const open = await create(taro, { visibility: "public" });
    const secret = await create(taro, { visibility: "private" });
    const listed = async () => ids((await taro.get("/api/profiles/TARO/playlists")).body.playlists);
    assert.deepEqual(await listed(), [open.id]);

    await taro.patch(`/api/playlists/${secret.id}`, { visibility: "public" });
    await taro.patch(`/api/playlists/${open.id}`, { visibility: "private" });
    assert.deepEqual(await listed(), [secret.id]);
  });
});

describe("プレイリストの中身", () => {
  test("末尾に足し、並べ替え、外せる", async () => {
    const taro = await api.as("taro");
    const { id } = await create(taro, { clipId: "c1" });
    const add = (clipId: unknown) => taro.post(`/api/playlists/${id}/clips`, { clipId });
    await add("c2");
    assert.deepEqual((await add("c3")).body.playlist.clipIds, ["c1", "c2", "c3"]);
    // 入っているものを足しても、位置は変わらない
    assert.deepEqual((await add("c1")).body.playlist.clipIds, ["c1", "c2", "c3"]);
    assert.equal((await add("none")).status, 404);
    assert.equal((await add(undefined)).status, 400);

    const order = (clipIds: unknown) => taro.patch(`/api/playlists/${id}`, { clipIds });
    assert.deepEqual((await order(["c3", "c1", "c2"])).body.playlist.clipIds, ["c3", "c1", "c2"]);
    // 並べ替えのつもりで、増やしたり減らしたりはできない
    assert.equal((await order(["c3", "c1"])).status, 400);
    assert.equal((await order(["c3", "c1", "c1"])).status, 400);
    assert.equal((await order(["c3", "c1", "c2", "c2"])).status, 400);

    const removed = await taro.delete(`/api/playlists/${id}/clips/c1`);
    assert.deepEqual(removed.body.playlist.clipIds, ["c3", "c2"]);
    assert.deepEqual((await add("c1")).body.playlist.clipIds, ["c3", "c2", "c1"]);
  });

  test("クリップが削除されると、プレイリストからも消える", async () => {
    const [taro, hanako] = await Promise.all(["taro", "hanako"].map(api.as));
    const { id } = await create(taro, { clipId: "c3" });
    await taro.post(`/api/playlists/${id}/clips`, { clipId: "c1" });
    await hanako.delete("/api/clips/c3");
    assert.deepEqual((await taro.get(`/api/playlists/${id}`)).body.playlist.clipIds, ["c1"]);
  });

  test("1 つに 500 本まで", async () => {
    const taro = await api.as("taro");
    const { id } = await create(taro);
    const [template] = await api.db.select().from(schema.clips).where(eq(schema.clips.id, "c1"));
    const clips = Array.from({ length: 500 }, (_, i) => ({ ...template, id: `x${i}` }));
    await api.db.insert(schema.clips).values(clips);
    await api.db
      .insert(schema.playlistClips)
      .values(clips.map((c, position) => ({ playlistId: id, clipId: c.id, position })));
    assert.equal((await taro.post(`/api/playlists/${id}/clips`, { clipId: "c1" })).status, 400);
  });

  test("プレイリストを削除しても、クリップは残る", async () => {
    const taro = await api.as("taro");
    const { id } = await create(taro, { clipId: "c1" });
    assert.equal((await taro.delete(`/api/playlists/${id}`)).status, 204);
    assert.equal((await taro.get(`/api/playlists/${id}`)).status, 404);
    assert.equal((await taro.get("/api/clips/c1")).status, 200);
  });
});
