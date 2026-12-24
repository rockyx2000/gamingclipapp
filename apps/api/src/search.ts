// 検索サジェストとユーザー検索

import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { SearchSuggestions, User } from "@gamingclipapp/shared";
import type { Db } from "./db/client";
import { clips, games, users } from "./db/schema";
import { userColumns } from "./mentions";

// LIKE のワイルドカードとして扱われる文字を、ただの文字として検索する
const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

const MAX_QUERY_LENGTH = 50;
const SUGGEST_LIMIT = 5;
const USER_SEARCH_LIMIT = 8;

/** ヘッダーの検索欄の候補。ゲーム名・クリップのタイトル・ユーザーを、前方一致を先にして返す */
export async function suggest(db: Db, rawQuery: string): Promise<SearchSuggestions> {
  const q = rawQuery.trim().slice(0, MAX_QUERY_LENGTH);
  if (!q) return { games: [], clips: [], users: [] };
  const contains = `%${escapeLike(q)}%`;
  const prefix = `${escapeLike(q)}%`;

  const [gameRows, clipRows, userRows] = await Promise.all([
    db
      .select({ id: games.id, slug: games.slug, name: games.name, genre: games.genre })
      .from(games)
      .where(or(ilike(games.name, contains), ilike(games.slug, contains)))
      .orderBy(desc(sql`${games.name} ilike ${prefix}`), asc(games.sortOrder))
      .limit(SUGGEST_LIMIT),
    db
      .select({ id: clips.id, title: clips.title, gameName: games.name })
      .from(clips)
      .innerJoin(games, eq(clips.gameId, games.id))
      .where(ilike(clips.title, contains))
      .orderBy(desc(sql`${clips.title} ilike ${prefix}`), desc(clips.createdAt))
      .limit(SUGGEST_LIMIT),
    searchUsers(db, q, { limit: SUGGEST_LIMIT }),
  ]);
  return { games: gameRows as SearchSuggestions["games"], clips: clipRows, users: userRows };
}

/**
 * ユーザー名か表示名の部分一致。ユーザー名の前方一致、表示名の前方一致、それ以外の順。
 * 先頭の @（全角も）は、ユーザー名を打つときの飾りなので外して探す。
 */
export async function searchUsers(
  db: Db,
  rawQuery: string,
  options: {
    limit?: number;
    /** 検索語が空なら、ユーザー名の順に先頭から返す（人を選ぶ欄を開いた直後の候補用） */
    listWhenEmpty?: boolean;
  } = {},
): Promise<User[]> {
  const q = rawQuery.trim().replace(/^[@＠]/, "").slice(0, 30);
  if (!q && !options.listWhenEmpty) return [];
  const contains = `%${escapeLike(q)}%`;
  const prefix = `${escapeLike(q)}%`;
  return db
    .select(userColumns)
    .from(users)
    .where(q ? or(ilike(users.username, contains), ilike(users.displayName, contains)) : undefined)
    .orderBy(
      ...(q ? [desc(sql`${users.username} ilike ${prefix}`), desc(sql`${users.displayName} ilike ${prefix}`)] : []),
      asc(users.username),
    )
    .limit(options.limit ?? USER_SEARCH_LIMIT);
}
