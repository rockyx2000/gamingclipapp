import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { api, ids, schema, usernames, type Client } from "./setup";

const valid = { gameId: "g1", title: "今夜ランク", body: "3 人募集です" };

async function create(client: Client, body: Record<string, unknown> = {}) {
  const res = await client.post("/api/recruits", { ...valid, ...body });
  assert.equal(res.status, 201);
  return res.body.recruit;
}

describe("募集の投稿", () => {
  test("投稿すると一覧に出て、ゲームと投稿者で絞り込める", async () => {
    const [taro, hanako] = await Promise.all(["taro", "hanako"].map(api.as));
    const first = await create(taro, { positions: ["サポート", " サポート ", "タンク", ""], rank: " ゴールド以上 " });
    assert.deepEqual(first.positions, ["サポート", "タンク"]);
    assert.equal(first.rank, "ゴールド以上");
    assert.equal(first.status, "open");
    const second = await create(hanako, { gameId: "g2" });
    assert.equal("rank" in second, false);

    const list = async (query: string) => ids((await api.guest().get(`/api/recruits${query}`)).body.recruits);
    assert.deepEqual(await list(""), [second.id, first.id]);
    assert.deepEqual(await list("?game=valorant"), [first.id]);
    assert.deepEqual(await list("?user=HANAKO"), [second.id]);
    assert.deepEqual(await list("?game=valorant&user=hanako"), []);
  });

  test("不正な入力は 400、未ログインは 401", async () => {
    const taro = await api.as("taro");
    const cases: Record<string, unknown>[] = [
      { title: " " },
      { title: "あ".repeat(101) },
      { body: "" },
      { body: "あ".repeat(2001) },
      { gameId: "none" },
      { gameId: undefined },
      { rank: "あ".repeat(51) },
      { positions: Array.from({ length: 11 }, (_, i) => `役割${i}`) },
      { positions: ["あ".repeat(31)] },
    ];
    for (const body of cases) {
      assert.equal((await taro.post("/api/recruits", { ...valid, ...body })).status, 400, JSON.stringify(body));
    }
    assert.equal((await api.guest().post("/api/recruits", valid)).status, 401);
    assert.deepEqual((await taro.get("/api/recruits")).body.recruits, []);
  });
});

describe("募集の編集・締め切り・削除", () => {
  test("投稿者は、渡した項目だけを変えられる", async () => {
    const taro = await api.as("taro");
    const { id } = await create(taro, { rank: "ゴールド", positions: ["タンク"] });
    const patch = async (body: unknown) => (await taro.patch(`/api/recruits/${id}`, body)).body.recruit;

    const edited = await patch({ title: " 明日ランク ", gameId: "g2" });
    assert.equal(edited.title, "明日ランク");
    assert.equal(edited.game.slug, "apex");
    assert.equal(edited.body, valid.body);
    assert.equal(edited.rank, "ゴールド");
    assert.equal("rank" in (await patch({ rank: "" })), false);
    assert.deepEqual((await patch({ positions: [] })).positions, []);

    assert.equal((await patch({ status: "closed" })).status, "closed");
    assert.equal((await patch({ status: "open" })).status, "open");
    for (const body of [{ status: "done" }, { title: "" }, { gameId: "none" }]) {
      assert.equal((await taro.patch(`/api/recruits/${id}`, body)).status, 400, JSON.stringify(body));
    }
  });

  test("ほかの人には変えられない", async () => {
    const [taro, hanako] = await Promise.all(["taro", "hanako"].map(api.as));
    const { id } = await create(taro);
    assert.equal((await hanako.patch(`/api/recruits/${id}`, { status: "closed" })).status, 403);
    assert.equal((await hanako.delete(`/api/recruits/${id}`)).status, 403);
    assert.equal((await api.guest().patch(`/api/recruits/${id}`, { status: "closed" })).status, 401);
    assert.equal((await api.guest().delete(`/api/recruits/${id}`)).status, 401);
    assert.equal((await hanako.patch("/api/recruits/none", { status: "closed" })).status, 404);
    assert.equal((await hanako.delete("/api/recruits/none")).status, 404);
    assert.equal((await taro.get(`/api/recruits/${id}`)).body.recruit.status, "open");
  });

  test("削除すると、コメントも消える", async () => {
    const taro = await api.as("taro");
    const { id } = await create(taro);
    await taro.post(`/api/recruits/${id}/comments`, { body: "a" });
    assert.equal((await taro.delete(`/api/recruits/${id}`)).status, 204);
    assert.equal((await taro.get(`/api/recruits/${id}`)).status, 404);
    assert.deepEqual(await api.db.select().from(schema.recruitComments), []);
  });
});

describe("募集へのコメント", () => {
  test("コメントでき、呼んだ人が分かる", async () => {
    const [taro, hanako] = await Promise.all(["taro", "hanako"].map(api.as));
    const { id } = await create(taro);
    const res = await hanako.post(`/api/recruits/${id}/comments`, { body: " 参加したいです @jiro も " });
    assert.equal(res.status, 201);
    assert.equal(res.body.comment.body, "参加したいです @jiro も");

    const page = (await api.guest().get(`/api/recruits/${id}/comments`)).body;
    assert.deepEqual(ids(page.comments), [res.body.comment.id]);
    assert.deepEqual(usernames(page.comments[0].mentions), ["jiro"]);
    assert.equal(page.nextCursor, null);
    assert.equal((await taro.get(`/api/recruits/${id}`)).body.recruit.comments.length, 1);
  });

  test("空・長すぎる・未ログイン・無い募集は断る", async () => {
    const taro = await api.as("taro");
    const { id } = await create(taro);
    const send = async (client: Client, recruitId: string, body: unknown) =>
      (await client.post(`/api/recruits/${recruitId}/comments`, { body })).status;
    assert.equal(await send(taro, id, " "), 400);
    assert.equal(await send(taro, id, "あ".repeat(501)), 400);
    assert.equal(await send(taro, "none", "a"), 404);
    assert.equal(await send(api.guest(), id, "a"), 401);
    assert.equal((await taro.get("/api/recruits/none/comments")).status, 404);
  });
});
