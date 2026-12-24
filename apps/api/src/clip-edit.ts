// 投稿したクリップの編集（タイトル・説明・ゲーム・サムネイル）と削除。投稿者だけができる。
// 映像そのもの（編集で焼き込んだフィルターやテキストを含む）は、投稿後には変えられない。

import { eq } from "drizzle-orm";
import {
  MAX_CLIP_DESCRIPTION_LENGTH,
  MAX_CLIP_TITLE_LENGTH,
  type ClipWithGame,
} from "@gamingclipapp/shared";
import { MAX_THUMBNAIL_BYTES } from "./config";
import type { Db } from "./db/client";
import { clips, games } from "./db/schema";
import { HttpError } from "./errors";
import { replaceImage } from "./images";
import { getClip } from "./queries";
import { getStorage } from "./storage";

/** 編集できるクリップか確かめる。無ければ 404、投稿者でなければ 403 */
async function requireOwnClip(db: Db, clipId: string, actorId: string): Promise<void> {
  const [clip] = await db.select({ uploaderId: clips.uploaderId }).from(clips).where(eq(clips.id, clipId));
  if (!clip) throw new HttpError("クリップが見つかりません", 404);
  if (clip.uploaderId !== actorId) throw new HttpError("編集できるのは投稿者だけです", 403);
}

export interface ClipPatch {
  title?: unknown;
  description?: unknown;
  gameId?: unknown;
}

/** タイトル・説明・ゲームを変える。渡したものだけ変わる */
export async function updateClip(
  db: Db,
  clipId: string,
  actorId: string,
  patch: ClipPatch,
): Promise<ClipWithGame> {
  await requireOwnClip(db, clipId, actorId);
  const set: Partial<typeof clips.$inferInsert> = {};

  if (patch.title !== undefined) {
    const title = typeof patch.title === "string" ? patch.title.trim() : "";
    if (!title) throw new HttpError("タイトルを入力してください", 400);
    if (title.length > MAX_CLIP_TITLE_LENGTH) {
      throw new HttpError(`タイトルは${MAX_CLIP_TITLE_LENGTH}文字以内にしてください`, 400);
    }
    set.title = title;
  }
  if (patch.description !== undefined) {
    if (typeof patch.description !== "string") throw new HttpError("説明が不正です", 400);
    const description = patch.description.trim();
    if (description.length > MAX_CLIP_DESCRIPTION_LENGTH) {
      throw new HttpError(`説明は${MAX_CLIP_DESCRIPTION_LENGTH}文字以内にしてください`, 400);
    }
    set.description = description;
  }
  if (patch.gameId !== undefined) {
    const gameId = typeof patch.gameId === "string" ? patch.gameId : "";
    const [game] = await db.select({ id: games.id }).from(games).where(eq(games.id, gameId));
    if (!game) throw new HttpError("存在しないゲームです", 400);
    set.gameId = gameId;
  }

  if (Object.keys(set).length > 0) {
    await db.update(clips).set(set).where(eq(clips.id, clipId));
  }
  const clip = await getClip(db, clipId);
  if (!clip) throw new HttpError("クリップが見つかりません", 404);
  return clip;
}

/** サムネイル画像を差し替える */
export async function replaceThumbnail(
  db: Db,
  clipId: string,
  actorId: string,
  file: unknown,
): Promise<ClipWithGame> {
  await requireOwnClip(db, clipId, actorId);
  await replaceImage({
    file,
    label: "サムネイル",
    maxBytes: MAX_THUMBNAIL_BYTES,
    keyPrefix: `${clipId}/thumb-`,
    swapUrl: (thumbnailUrl) =>
      db.transaction(async (tx) => {
        // 続けて差し替えられても、前の画像を消し忘れないように、行を押さえてから読む
        const [clip] = await tx
          .select({ thumbnailUrl: clips.thumbnailUrl })
          .from(clips)
          .where(eq(clips.id, clipId))
          .for("update");
        if (!clip) throw new HttpError("クリップが見つかりません", 404);
        await tx.update(clips).set({ thumbnailUrl }).where(eq(clips.id, clipId));
        return clip.thumbnailUrl;
      }),
  });
  const clip = await getClip(db, clipId);
  if (!clip) throw new HttpError("クリップが見つかりません", 404);
  return clip;
}

/** クリップを消す。いいね・コメント・タグ・再生記録・プレイリストの中身は、DB 側で一緒に消える */
export async function deleteClip(db: Db, clipId: string, actorId: string): Promise<void> {
  await requireOwnClip(db, clipId, actorId);
  await db.delete(clips).where(eq(clips.id, clipId));
  // ファイルは DB のあとに消す（失敗しても、見える状態が残らないように）
  await getStorage().deletePrefix(clipId).catch((err) => {
    console.error("クリップのファイルを消せませんでした", clipId, err);
  });
}
