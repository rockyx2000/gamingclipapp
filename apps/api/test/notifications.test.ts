import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { api, ids, schema, type Client } from "./setup";

const list = async (client: Client) => (await client.get("/api/notifications")).body.notifications;
const unread = async (client: Client) => (await client.get("/api/notifications/unread-count")).body.count;
/** 「誰が 何をした」の一覧にする（新しい順） */
const summary = async (client: Client) =>
  (await list(client)).map((n: { actor: { username: string }; type: string }) => `${n.actor.username} ${n.type}`);

const everyone = () => Promise.all(["taro", "hanako", "jiro"].map(api.as));

describe("通知が届くとき", () => {
  test("コメントは投稿者に、呼ばれた人にはメンションとして届く", async () => {
    const [taro, hanako, jiro] = await everyone();
    await jiro.post("/api/clips/c1/comments", { body: "すごい @hanako" });
    const [comment] = await list(taro);
    assert.equal(comment.type, "comment");
    assert.equal(comment.actor.username, "jiro");
    assert.equal(comment.body, "すごい @hanako");
    assert.deepEqual(comment.clip, { id: "c1", title: "1v5 クラッチ", thumbnailUrl: "/api/media/c1/thumb.jpg" });
    assert.equal("recruit" in comment, false);
    assert.deepEqual(await summary(hanako), ["jiro mention"]);
    assert.deepEqual(await summary(jiro), []);
  });

  test("投稿者が呼ばれたら、メンションの 1 件だけ", async () => {
    const [taro, , jiro] = await everyone();
    await jiro.post("/api/clips/c1/comments", { body: "@taro すごい @TARO" });
    assert.deepEqual(await summary(taro), ["jiro mention"]);
  });

  test("自分の操作では、自分に届かない", async () => {
    const taro = await api.as("taro");
    await taro.post("/api/clips/c1/comments", { body: "@taro メモ" });
    await taro.put("/api/clips/c1/like");
    await taro.put("/api/clips/c1/tags", { tags: [{ username: "taro", x: 0.5, y: 0.5 }] });
    assert.deepEqual(await summary(taro), []);
  });

  test("いいねとフォローは、繰り返しても 1 件で、取り消すと消える", async () => {
    const [taro, hanako] = await everyone();
    for (const path of ["/api/clips/c1/like", "/api/clips/c2/like", "/api/profiles/taro/follow"]) {
      await hanako.put(path);
      await hanako.put(path);
    }
    assert.deepEqual(await summary(taro), ["hanako follow", "hanako like", "hanako like"]);
    await hanako.delete("/api/clips/c1/like");
    assert.deepEqual((await list(taro)).map((n: { clip?: { id: string } }) => n.clip?.id), [undefined, "c2"]);
    await hanako.delete("/api/profiles/taro/follow");
    assert.deepEqual(await summary(taro), ["hanako like"]);
  });

  test("タグは新しく付いた人にだけ届き、外すと消える", async () => {
    const [taro, hanako, jiro] = await everyone();
    const tag = (username: string, x: number) => ({ username, x, y: 0.5 });
    await taro.put("/api/clips/c1/tags", { tags: [tag("hanako", 0.1)] });
    const [first] = await list(hanako);
    // 位置を直しただけなら、通知し直さない
    await taro.put("/api/clips/c1/tags", { tags: [tag("hanako", 0.9), tag("jiro", 0.5)] });
    assert.deepEqual(ids(await list(hanako)), [first.id]);
    assert.deepEqual(await summary(jiro), ["taro tag"]);

    await taro.put("/api/clips/c1/tags", { tags: [tag("jiro", 0.5)] });
    assert.deepEqual(await summary(hanako), []);
    await jiro.delete("/api/clips/c1/tags/u-jiro");
    assert.deepEqual(await summary(jiro), []);
  });

  test("募集へのコメントも、募集した人に届く", async () => {
    const [taro, hanako] = await everyone();
    const { recruit } = (await taro.post("/api/recruits", { gameId: "g1", title: "募集", body: "本文" })).body;
    await hanako.post(`/api/recruits/${recruit.id}/comments`, { body: "参加したいです" });
    const [notification] = await list(taro);
    assert.equal(notification.type, "comment");
    assert.equal(notification.body, "参加したいです");
    assert.deepEqual(notification.recruit, { id: recruit.id, title: "募集" });
    assert.equal("clip" in notification, false);
  });

  test("元のコメント・クリップ・募集が消えたら、通知も消える", async () => {
    const [taro, hanako] = await everyone();
    const { recruit } = (await taro.post("/api/recruits", { gameId: "g1", title: "募集", body: "本文" })).body;
    await hanako.post(`/api/recruits/${recruit.id}/comments`, { body: "a" });
    await hanako.put("/api/clips/c2/like");
    const { comment } = (await hanako.post("/api/clips/c1/comments", { body: "a" })).body;
    assert.equal(await unread(taro), 3);
    await hanako.delete(`/api/clips/c1/comments/${comment.id}`);
    assert.equal(await unread(taro), 2);
    await taro.delete("/api/clips/c2");
    assert.equal(await unread(taro), 1);
    await taro.delete(`/api/recruits/${recruit.id}`);
    assert.equal(await unread(taro), 0);
  });
});

describe("既読", () => {
  test("画面に出した分までを既読にし、そのあと届いた分は未読のまま", async () => {
    const [taro, hanako, jiro] = await everyone();
    await hanako.put("/api/clips/c1/like");
    const [shown] = await list(taro);
    assert.equal(shown.read, false);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await jiro.put("/api/clips/c1/like");
    await jiro.put("/api/clips/c3/like");

    const res = await taro.post("/api/notifications/read", { until: shown.createdAt });
    assert.deepEqual(res.body, { count: 1 });
    assert.deepEqual((await list(taro)).map((n: { read: boolean }) => n.read), [false, true]);
    // ほかの人の分には触らない
    assert.equal(await unread(hanako), 1);
    assert.equal((await taro.post("/api/notifications/read", { until: "昨日" })).status, 400);
    assert.equal((await taro.post("/api/notifications/read", {})).status, 400);
  });

  test("未ログインなら 401", async () => {
    const guest = api.guest();
    assert.equal((await guest.get("/api/notifications")).status, 401);
    assert.equal((await guest.get("/api/notifications/unread-count")).status, 401);
    assert.equal((await guest.post("/api/notifications/read", { until: new Date().toISOString() })).status, 401);
  });
});

test("新しい順に 20 件ずつ読める", async () => {
  const taro = await api.as("taro");
  const rows = Array.from({ length: 25 }, (_, i) => ({
    id: `n${String(i).padStart(2, "0")}`,
    recipientId: "u-taro",
    actorId: "u-hanako",
    type: "follow",
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, Math.floor(i / 10))),
  }));
  await api.db.insert(schema.notifications).values(rows);
  const first = (await taro.get("/api/notifications")).body;
  const second = (await taro.get(`/api/notifications?cursor=${first.nextCursor}`)).body;
  assert.deepEqual([first.notifications.length, second.notifications.length], [20, 5]);
  assert.deepEqual(ids([...first.notifications, ...second.notifications]), ids(rows).reverse());
  assert.equal(second.nextCursor, null);
  assert.equal((await taro.get("/api/notifications?cursor=zz")).status, 400);
});
