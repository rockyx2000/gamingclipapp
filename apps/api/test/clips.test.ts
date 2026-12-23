import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { api, ids, schema, usernames, type Client } from "./setup";
import { disguisedHtml, formData, jpeg, mp4, png, storedFiles } from "./files";

describe("クリップの一覧", () => {
  const list = async (query: string) => ids((await api.guest().get(`/api/clips${query}`)).body.clips);

  test("新しい順に並び、ゲーム・検索語・投稿者で絞り込める", async () => {
    assert.deepEqual(await list(""), ["c3", "c2", "c1"]);
    assert.deepEqual(await list("?game=valorant"), ["c3", "c1"]);
    assert.deepEqual(await list(`?q=${encodeURIComponent("クラッチ")}`), ["c1"]);
    assert.deepEqual(await list("?user=TARO"), ["c2", "c1"]);
    assert.deepEqual(await list("?game=valorant&user=taro"), ["c1"]);
    assert.deepEqual(await list("?user=nobody"), []);
  });

  test("% と _ は、ただの文字として検索する", async () => {
    assert.deepEqual(await list("?q=%25"), []);
    assert.deepEqual(await list("?q=_"), []);
    await api.db.update(schema.clips).set({ title: "勝率100%" }).where(eq(schema.clips.id, "c2"));
    assert.deepEqual(await list("?q=%25"), ["c2"]);
  });

  test("無いクリップは 404", async () => {
    assert.equal((await api.guest().get("/api/clips/none")).status, 404);
  });
});

describe("クリップの投稿", () => {
  const fields = { title: "新しいクリップ", gameId: "g1", durationSec: "12" };
  const post = (client: Client, extra: Record<string, string | File>) =>
    client.post("/api/clips", formData({ ...fields, video: mp4(), ...extra }));

  test("投稿した動画とサムネイルを、範囲を指定しても読める", async () => {
    const taro = await api.as("taro");
    const res = await post(taro, { thumbnail: png() });
    assert.equal(res.status, 201);
    const { clip } = res.body;
    assert.equal(clip.uploader.username, "taro");
    assert.equal(clip.durationSec, 12);
    assert.match(clip.thumbnailUrl, /\.png$/);

    const guest = api.guest();
    const whole = await guest.get(clip.videoUrl);
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get("content-type"), "video/mp4");
    assert.equal(whole.headers.get("content-length"), "1000");
    assert.match(whole.headers.get("cache-control")!, /immutable/);

    const part = await guest.get(clip.videoUrl, { range: "bytes=4-7" });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), "bytes 4-7/1000");
    assert.equal(part.body, "ftyp");
    assert.equal((await guest.get(clip.videoUrl, { range: "bytes=1000-" })).status, 416);
    assert.equal((await guest.get(clip.thumbnailUrl)).headers.get("content-type"), "image/png");

    assert.equal((await taro.delete(`/api/clips/${clip.id}`)).status, 204);
  });

  test("未ログインなら 401", async () => {
    assert.equal((await post(api.guest(), {})).status, 401);
  });

  test("不正な投稿は断り、ファイルを残さない", async () => {
    const taro = await api.as("taro");
    const before = await storedFiles();
    const cases: [string, Record<string, string | File>, number][] = [
      ["タイトルが空白だけ", { title: "  " }, 400],
      ["タイトルが長すぎる", { title: "あ".repeat(101) }, 400],
      ["存在しないゲーム", { gameId: "none" }, 400],
      ["60 秒を超える", { durationSec: "61" }, 400],
      ["長さが数でない", { durationSec: "abc" }, 400],
      ["中身が HTML の動画", { video: disguisedHtml("video/mp4") }, 400],
      ["中身が HTML のサムネイル", { thumbnail: disguisedHtml("image/png") }, 400],
      ["対応していない形式", { video: new File(["x"], "a.txt", { type: "text/plain" }) }, 400],
      ["動画が大きすぎる", { video: mp4(1024 * 1024 + 1) }, 413],
      ["実在しない人のタグ", { tags: JSON.stringify([{ username: "nobody", x: 0.5, y: 0.5 }]) }, 400],
      ["タグが JSON でない", { tags: "[" }, 400],
    ];
    for (const [name, extra, status] of cases) assert.equal((await post(taro, extra)).status, status, name);
    assert.deepEqual(await storedFiles(), before);
    assert.equal((await taro.get("/api/clips")).body.clips.length, 3);
  });

  test("上限を大きく超える本文は、フォームとして読む前に断る", async () => {
    const taro = await api.as("taro");
    assert.equal((await post(taro, { video: mp4(4 * 1024 * 1024) })).status, 413);
  });
});

describe("クリップの編集と削除", () => {
  test("投稿者は、渡した項目だけを変えられる", async () => {
    const taro = await api.as("taro");
    const res = await taro.patch("/api/clips/c1", { title: " 直した " });
    assert.equal(res.status, 200);
    assert.equal(res.body.clip.title, "直した");
    assert.equal(res.body.clip.game.id, "g1");
    assert.equal((await taro.patch("/api/clips/c1", { gameId: "g2" })).body.clip.title, "直した");
    assert.equal((await taro.patch("/api/clips/c1", { title: "" })).status, 400);
    assert.equal((await taro.patch("/api/clips/c1", { gameId: "none" })).status, 400);
  });

  test("ほかの人には変えられない", async () => {
    const hanako = await api.as("hanako");
    assert.equal((await hanako.patch("/api/clips/c1", { title: "x" })).status, 403);
    assert.equal((await hanako.put("/api/clips/c1/thumbnail", formData({ thumbnail: jpeg() }))).status, 403);
    assert.equal((await hanako.delete("/api/clips/c1")).status, 403);
    assert.equal((await hanako.delete("/api/clips/none")).status, 404);
    assert.equal((await api.guest().patch("/api/clips/c1", { title: "x" })).status, 401);
    assert.equal((await api.guest().put("/api/clips/c1/thumbnail", formData({ thumbnail: jpeg() }))).status, 401);
    assert.equal((await api.guest().delete("/api/clips/c1")).status, 401);
    assert.equal((await hanako.get("/api/clips/c1")).body.clip.title, "1v5 クラッチ");
  });

  test("サムネイルを差し替えると URL が変わり、前の画像は消える", async () => {
    const taro = await api.as("taro");
    const replace = (thumbnail: File) => taro.put("/api/clips/c1/thumbnail", formData({ thumbnail }));
    const first = (await replace(jpeg())).body.clip.thumbnailUrl;
    const second = (await replace(png())).body.clip.thumbnailUrl;
    assert.notEqual(first, second);
    assert.equal((await taro.get(first)).status, 404);
    assert.equal((await taro.get(second)).status, 200);

    assert.equal((await replace(disguisedHtml("image/jpeg"))).status, 400);
    assert.equal((await replace(jpeg(1024 * 1024 + 1))).status, 413);
    assert.equal((await taro.get(second)).status, 200);
    await taro.delete("/api/clips/c1");
  });

  test("削除すると、ファイルとコメントも消える", async () => {
    const taro = await api.as("taro");
    const { clip } = (
      await taro.post("/api/clips", formData({ title: "消す", gameId: "g1", durationSec: "5", video: mp4() }))
    ).body;
    await taro.post(`/api/clips/${clip.id}/comments`, { body: "a" });
    assert.ok((await storedFiles()).some((f) => f.startsWith(clip.id)));

    assert.equal((await taro.delete(`/api/clips/${clip.id}`)).status, 204);
    assert.equal((await taro.get(`/api/clips/${clip.id}`)).status, 404);
    assert.equal((await taro.get(clip.videoUrl)).status, 404);
    assert.ok(!(await storedFiles()).some((f) => f.startsWith(clip.id)));
    assert.deepEqual(await api.db.select().from(schema.clipComments), []);
  });
});

describe("ファイルの配信", () => {
  test("保存先の外や、使えない文字のキーは 404", async () => {
    for (const path of ["..%2f..%2fetc%2fpasswd", "a/../../b", "none/video.mp4", "c1%00/video.mp4", ""]) {
      assert.equal((await api.guest().get(`/api/media/${path}`)).status, 404, path);
    }
  });
});

describe("いいね", () => {
  test("何度押しても 1 件で、外せる", async () => {
    const hanako = await api.as("hanako");
    await hanako.put("/api/clips/c1/like");
    assert.deepEqual((await hanako.put("/api/clips/c1/like")).body, { liked: true, likes: 1 });
    assert.deepEqual((await (await api.as("jiro")).put("/api/clips/c1/like")).body, { liked: true, likes: 2 });
    assert.deepEqual(ids((await hanako.get("/api/me/likes")).body.clips), ["c1"]);
    assert.deepEqual((await hanako.get("/api/me/liked-clip-ids?ids=c2,c1")).body, { clipIds: ["c1"] });

    assert.deepEqual((await hanako.delete("/api/clips/c1/like")).body, { liked: false, likes: 1 });
    assert.deepEqual((await hanako.delete("/api/clips/c1/like")).body, { liked: false, likes: 1 });
  });

  test("未ログインなら 401、無いクリップなら 404", async () => {
    assert.equal((await api.guest().put("/api/clips/c1/like")).status, 401);
    assert.equal((await api.guest().get("/api/me/likes")).status, 401);
    assert.equal((await (await api.as("taro")).put("/api/clips/none/like")).status, 404);
  });
});

describe("再生の記録", () => {
  const view = async (client: Client) => (await client.post("/api/clips/c1/view")).body.counted;
  const views = async () => (await api.guest().get("/api/clips/c1")).body.clip.views;

  test("同じ視聴者の 30 分以内の再生は、1 回と数える", async () => {
    const a = api.guest();
    assert.equal(await view(a), true);
    assert.equal(await view(a), false);
    assert.equal(await view(api.guest()), true);
    assert.equal(await views(), 2);

    const lastAt = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000);
    await api.db.update(schema.clipViewDedupe).set({ lastAt: lastAt(29) });
    assert.equal(await view(a), false);
    await api.db.update(schema.clipViewDedupe).set({ lastAt: lastAt(31) });
    assert.equal(await view(a), true);
    assert.equal(await views(), 3);
  });

  test("続けて届いても、二重に数えない", async () => {
    const a = api.guest();
    await view(a);
    await api.db.delete(schema.clipViewDedupe);
    const results = await Promise.all([view(a), view(a), view(a)]);
    assert.equal(results.filter(Boolean).length, 1);
  });

  test("書き換えられた視聴者の Cookie は使わず、振り直す", async () => {
    const client = api.guest();
    client.cookies.set("gca_viewer", "x".repeat(1000));
    assert.equal(await view(client), true);
    assert.match(client.cookies.get("gca_viewer")!, /^[0-9a-f-]{36}$/);
  });

  test("無いクリップは 404", async () => {
    assert.equal((await api.guest().post("/api/clips/none/view")).status, 404);
  });
});

describe("コメント", () => {
  test("@ で呼んだ人のうち、実在する人だけを返す", async () => {
    const taro = await api.as("taro");
    const res = await taro.post("/api/clips/c3/comments", {
      body: " @HANAKO と @nobody へ。連絡は mail@jiro まで @hanako ",
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.comment.author.username, "taro");
    assert.deepEqual(usernames(res.body.comment.mentions), ["hanako"]);

    const page = (await api.guest().get("/api/clips/c3/comments")).body;
    assert.equal(page.comments[0].body, "@HANAKO と @nobody へ。連絡は mail@jiro まで @hanako");
    assert.deepEqual(page.comments[0].mentions, res.body.comment.mentions);
  });

  test("空・長すぎる・未ログイン・無いクリップは断る", async () => {
    const taro = await api.as("taro");
    const send = async (client: Client, id: string, body: unknown) =>
      (await client.post(`/api/clips/${id}/comments`, { body })).status;
    assert.equal(await send(taro, "c1", "  "), 400);
    assert.equal(await send(taro, "c1", 1), 400);
    assert.equal(await send(taro, "c1", "あ".repeat(501)), 400);
    assert.equal(await send(taro, "c1", "あ".repeat(500)), 201);
    assert.equal(await send(taro, "none", "a"), 404);
    assert.equal(await send(api.guest(), "c1", "a"), 401);
  });

  test("新しい順に 20 件ずつ、抜けも重複もなく最後まで読める", async () => {
    // 同じ時刻のコメントがページの境目をまたぐ
    const rows = Array.from({ length: 45 }, (_, i) => ({
      id: `m${String(i).padStart(2, "0")}`,
      clipId: "c1",
      authorId: "u-taro",
      body: String(i),
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, Math.floor(i / 10))),
    }));
    await api.db.insert(schema.clipComments).values(rows);

    const guest = api.guest();
    const seen: string[] = [];
    const sizes: number[] = [];
    let cursor: string | null = "";
    while (cursor !== null) {
      const page: { comments: { id: string }[]; nextCursor: string | null } = (
        await guest.get(`/api/clips/c1/comments${cursor && `?cursor=${encodeURIComponent(cursor)}`}`)
      ).body;
      seen.push(...ids(page.comments));
      sizes.push(page.comments.length);
      cursor = page.nextCursor;
    }
    assert.deepEqual(sizes, [20, 20, 5]);
    assert.deepEqual(seen, ids(rows).reverse());
    assert.equal((await guest.get("/api/clips/c1/comments?cursor=zz")).status, 400);
    assert.equal((await guest.get("/api/clips/none/comments")).status, 404);
  });

  test("消せるのは、書いた人とクリップの投稿者だけ", async () => {
    const [taro, hanako, jiro] = await Promise.all(["taro", "hanako", "jiro"].map(api.as));
    const write = async () => (await hanako.post("/api/clips/c1/comments", { body: "a" })).body.comment.id;
    const id = await write();
    assert.equal((await jiro.delete(`/api/clips/c1/comments/${id}`)).status, 403);
    assert.equal((await api.guest().delete(`/api/clips/c1/comments/${id}`)).status, 401);
    // 別のクリップの投稿者が、自分のクリップの URL で消すこともできない
    assert.equal((await hanako.delete(`/api/clips/c3/comments/${id}`)).status, 404);
    assert.equal((await hanako.delete(`/api/clips/c1/comments/${id}`)).status, 204);
    assert.equal((await taro.delete(`/api/clips/c1/comments/${await write()}`)).status, 204);
    assert.equal((await api.guest().get("/api/clips/c1")).body.clip.commentCount, 0);
  });
});

describe("タグ付け", () => {
  const tagged = (tags: { user: { username: string } }[]) => usernames(tags.map((t) => t.user));
  const tag = (username: string, x = 0.5, y = 0.5) => ({ username, x, y });

  test("投稿者が付け直せて、一覧にも位置つきで出る", async () => {
    const taro = await api.as("taro");
    const put = async (tags: unknown) => (await taro.put("/api/clips/c1/tags", { tags })).body.tags;
    // 自分は除き、同じ人は先のものだけを残す
    assert.deepEqual(tagged(await put([tag("@hanako", 0.25), tag("taro"), tag("HANAKO", 0.75)])), ["hanako"]);
    const listed = (await api.guest().get("/api/clips")).body.clips.find((c: { id: string }) => c.id === "c1");
    assert.equal(listed.tags[0].x, 0.25);
    assert.deepEqual(tagged(await put([tag("jiro")])), ["jiro"]);
  });

  test("不正な指定は 400 で、付いているタグは残る", async () => {
    const taro = await api.as("taro");
    await taro.put("/api/clips/c1/tags", { tags: [tag("hanako")] });
    const invalid = [
      {},
      { tags: "hanako" },
      { tags: [tag("nobody")] },
      { tags: [tag("hanako", 1.1)] },
      { tags: [{ username: "hanako" }] },
      { tags: Array.from({ length: 11 }, (_, i) => tag(`user${i}`)) },
    ];
    for (const body of invalid) {
      assert.equal((await taro.put("/api/clips/c1/tags", body)).status, 400, JSON.stringify(body));
    }
    assert.deepEqual(tagged((await taro.get("/api/clips/c1")).body.clip.tags), ["hanako"]);
  });

  test("付けられるのは投稿者だけ、外せるのは投稿者と本人だけ", async () => {
    const [taro, hanako, jiro] = await Promise.all(["taro", "hanako", "jiro"].map(api.as));
    assert.equal((await hanako.put("/api/clips/c1/tags", { tags: [] })).status, 403);
    assert.equal((await taro.put("/api/clips/none/tags", { tags: [] })).status, 404);
    assert.equal((await api.guest().put("/api/clips/c1/tags", { tags: [] })).status, 401);

    await taro.put("/api/clips/c1/tags", { tags: [tag("hanako"), tag("jiro")] });
    assert.equal((await jiro.delete("/api/clips/c1/tags/u-hanako")).status, 403);
    assert.deepEqual(tagged((await hanako.delete("/api/clips/c1/tags/u-hanako")).body.tags), ["jiro"]);
    assert.deepEqual((await taro.delete("/api/clips/c1/tags/u-jiro")).body.tags, []);
  });
});
