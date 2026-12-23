// メンバー募集の読み書き

import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import {
  COMMENTS_PAGE_SIZE,
  type Comment,
  type CommentPage,
  type RecruitStatus,
  type RecruitWithGame,
  type User,
} from "@gamingclipapp/shared";
import type { Db } from "./db/client";
import { games, recruitComments, recruitPosts, users } from "./db/schema";
import { HttpError } from "./errors";
import { beforeCursor, encodeCursor, type CommentCursor } from "./comment-page";
import { findUsersByIds, resolveMentions } from "./mentions";
import { notifyComment } from "./notifications";
import { listGames } from "./queries";
import type { RecruitInput, RecruitPatch } from "./recruit-input";

const authorColumns = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
  avatarUrl: users.avatarUrl,
};

async function selectPosts(db: Db, where: SQL | undefined): Promise<RecruitWithGame[]> {
  const rows = await db
    .select({
      id: recruitPosts.id,
      gameId: recruitPosts.gameId,
      title: recruitPosts.title,
      body: recruitPosts.body,
      positions: recruitPosts.positions,
      rank: recruitPosts.rank,
      status: recruitPosts.status,
      createdAt: recruitPosts.createdAt,
      author: authorColumns,
    })
    .from(recruitPosts)
    .innerJoin(users, eq(recruitPosts.authorId, users.id))
    .where(where)
    .orderBy(desc(recruitPosts.createdAt), desc(recruitPosts.id));
  if (rows.length === 0) return [];

  const commentRows = await db
    .select({
      postId: recruitComments.postId,
      id: recruitComments.id,
      body: recruitComments.body,
      createdAt: recruitComments.createdAt,
      mentions: recruitComments.mentions,
      author: authorColumns,
    })
    .from(recruitComments)
    .innerJoin(users, eq(recruitComments.authorId, users.id))
    .where(
      inArray(
        recruitComments.postId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(asc(recruitComments.createdAt), asc(recruitComments.id));

  const gameById = new Map((await listGames(db)).map((g) => [g.id, g]));
  const mentioned = await findUsersByIds(db, commentRows.flatMap((c) => c.mentions));
  const result: RecruitWithGame[] = [];
  for (const row of rows) {
    const game = gameById.get(row.gameId);
    if (!game) continue;
    const comments: Comment[] = commentRows
      .filter((c) => c.postId === row.id)
      .map((c) => ({
        id: c.id,
        author: c.author,
        body: c.body,
        createdAt: c.createdAt.toISOString(),
        mentions: c.mentions.flatMap((id) => mentioned.get(id) ?? []),
      }));
    result.push({
      id: row.id,
      gameId: row.gameId,
      title: row.title,
      body: row.body,
      author: row.author,
      positions: row.positions,
      // 条件が無いときは、キーごと省く（web のモックと同じ）
      ...(row.rank !== null && { rank: row.rank }),
      status: row.status as RecruitStatus,
      createdAt: row.createdAt.toISOString(),
      comments,
      game,
    });
  }
  return result;
}

export interface RecruitFilter {
  gameSlug?: string;
  /** 投稿者のユーザー名（大文字小文字は区別しない） */
  author?: string;
}

export async function listRecruits(db: Db, filter: RecruitFilter = {}): Promise<RecruitWithGame[]> {
  const conditions: SQL[] = [];
  if (filter.gameSlug) {
    conditions.push(
      inArray(recruitPosts.gameId, db.select({ id: games.id }).from(games).where(eq(games.slug, filter.gameSlug))),
    );
  }
  if (filter.author) conditions.push(eq(sql`lower(${users.username})`, filter.author.toLowerCase()));
  return selectPosts(db, and(...conditions));
}

export async function getRecruit(db: Db, id: string): Promise<RecruitWithGame | undefined> {
  const [post] = await selectPosts(db, eq(recruitPosts.id, id));
  return post;
}

async function requireGame(db: Db, gameId: string): Promise<void> {
  const [game] = await db.select({ id: games.id }).from(games).where(eq(games.id, gameId));
  if (!game) throw new HttpError("ゲームが見つかりません", 400);
}

/** 投稿者だけが変えられる募集か確かめる。無ければ 404、投稿者でなければ 403 */
async function requireOwnRecruit(db: Db, id: string, actorId: string): Promise<void> {
  const [post] = await db
    .select({ authorId: recruitPosts.authorId })
    .from(recruitPosts)
    .where(eq(recruitPosts.id, id));
  if (!post) throw new HttpError("募集が見つかりません", 404);
  if (post.authorId !== actorId) throw new HttpError("編集できるのは募集した人だけです", 403);
}

async function requireRecruit(db: Db, id: string): Promise<RecruitWithGame> {
  const recruit = await getRecruit(db, id);
  if (!recruit) throw new HttpError("募集が見つかりません", 404);
  return recruit;
}

/** 募集を投稿する */
export async function addRecruit(db: Db, authorId: string, input: RecruitInput): Promise<RecruitWithGame> {
  await requireGame(db, input.gameId);
  const id = crypto.randomUUID();
  await db.insert(recruitPosts).values({ ...input, id, authorId, status: "open", createdAt: new Date() });
  return requireRecruit(db, id);
}

/** 内容を直す・締め切る・再開する */
export async function updateRecruit(
  db: Db,
  id: string,
  actorId: string,
  patch: RecruitPatch,
): Promise<RecruitWithGame> {
  await requireOwnRecruit(db, id, actorId);
  if (patch.gameId !== undefined) await requireGame(db, patch.gameId);
  if (Object.keys(patch).length > 0) {
    await db.update(recruitPosts).set(patch).where(eq(recruitPosts.id, id));
  }
  return requireRecruit(db, id);
}

/** 募集を消す。コメントと通知は、DB 側で一緒に消える */
export async function deleteRecruit(db: Db, id: string, actorId: string): Promise<void> {
  await requireOwnRecruit(db, id, actorId);
  await db.delete(recruitPosts).where(eq(recruitPosts.id, id));
}

/** 募集にコメントする。募集が無ければ undefined */
export async function addRecruitComment(
  db: Db,
  postId: string,
  author: User,
  body: string,
): Promise<Comment | undefined> {
  const [post] = await db
    .select({ authorId: recruitPosts.authorId })
    .from(recruitPosts)
    .where(eq(recruitPosts.id, postId));
  if (!post) return undefined;
  const mentions = await resolveMentions(db, body);
  const comment = { id: crypto.randomUUID(), body, createdAt: new Date() };
  await db.transaction(async (tx) => {
    await tx
      .insert(recruitComments)
      .values({ ...comment, postId, authorId: author.id, mentions: mentions.map((u) => u.id) });
    await notifyComment(tx, {
      ownerId: post.authorId,
      actorId: author.id,
      mentions,
      target: { recruitId: postId, recruitCommentId: comment.id },
    });
  });
  return { ...comment, author, createdAt: comment.createdAt.toISOString(), mentions };
}

/** 新しい順に 1 ページ分。募集が無ければ undefined */
export async function listRecruitComments(
  db: Db,
  postId: string,
  options: { limit?: number; cursor?: CommentCursor } = {},
): Promise<CommentPage | undefined> {
  const [post] = await db
    .select({ id: recruitPosts.id })
    .from(recruitPosts)
    .where(eq(recruitPosts.id, postId));
  if (!post) return undefined;
  const limit = options.limit ?? COMMENTS_PAGE_SIZE;
  const rows = await db
    .select({
      id: recruitComments.id,
      body: recruitComments.body,
      createdAt: recruitComments.createdAt,
      mentions: recruitComments.mentions,
      author: authorColumns,
    })
    .from(recruitComments)
    .innerJoin(users, eq(recruitComments.authorId, users.id))
    .where(
      and(
        eq(recruitComments.postId, postId),
        beforeCursor(recruitComments.createdAt, recruitComments.id, options.cursor),
      ),
    )
    .orderBy(desc(recruitComments.createdAt), desc(recruitComments.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const mentioned = await findUsersByIds(db, page.flatMap((r) => r.mentions));
  return {
    comments: page.map((r) => ({
      id: r.id,
      author: r.author,
      body: r.body,
      createdAt: r.createdAt.toISOString(),
      mentions: r.mentions.flatMap((id) => mentioned.get(id) ?? []),
    })),
    nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1]) : null,
  };
}
