// クリップ・ランキング・いいね・コメント・プレイリストの読み取り（apps/api から）。
// api にはリクエストの Cookie を引き継ぐので、「いまのユーザー」の分は userId を渡さなくても返る。
// このファイルは Node.js の API を使うため、クライアントコンポーネントから import しないこと。

import { apiGet, qs } from "./api";
import type {
  ClipWithGame,
  PlaylistWithClips,
  RankedClip,
  RankingPeriod,
} from "./types";

export interface ClipFilter {
  gameSlug?: string;
  query?: string;
  /** 投稿者のユーザー名 */
  uploader?: string;
}

export async function listClips(filter: ClipFilter = {}): Promise<ClipWithGame[]> {
  const { body } = await apiGet<{ clips: ClipWithGame[] }>(
    `/api/clips${qs({ game: filter.gameSlug, q: filter.query, user: filter.uploader })}`,
  );
  return body.clips;
}

export async function getClip(id: string): Promise<ClipWithGame | undefined> {
  const { status, body } = await apiGet<{ clip: ClipWithGame }>(`/api/clips/${encodeURIComponent(id)}`);
  return status === 404 ? undefined : body.clip;
}

export interface RankingOptions {
  period: RankingPeriod;
  gameSlug?: string;
}

export async function listRanking(options: RankingOptions): Promise<RankedClip[]> {
  const { body } = await apiGet<{ clips: RankedClip[] }>(
    `/api/ranking${qs({ period: options.period, game: options.gameSlug })}`,
  );
  return body.clips;
}

export async function listTrending(
  options: { gameSlug?: string; limit?: number } = {},
): Promise<ClipWithGame[]> {
  const { body } = await apiGet<{ clips: ClipWithGame[] }>(
    `/api/trending${qs({ game: options.gameSlug })}`,
  );
  return options.limit ? body.clips.slice(0, options.limit) : body.clips;
}

/** ログインしているユーザーがいいねしたクリップ（いいねが新しい順） */
export async function listLikedClips(): Promise<ClipWithGame[]> {
  const { body } = await apiGet<{ clips: ClipWithGame[] }>("/api/me/likes");
  return body.clips;
}

/** ログインしているユーザーがフォローしている人のクリップ（新しい順） */
export async function listFollowingClips(): Promise<ClipWithGame[]> {
  const { body } = await apiGet<{ clips: ClipWithGame[] }>("/api/me/following/clips");
  return body.clips;
}

/** 1 回の問い合わせに載せる ID の数。URL が長すぎると api（Node.js、16KB まで）が 431 を返す */
const LIKED_IDS_PER_REQUEST = 100;

/** clipIds のうち、ログインしているユーザーがいいねしているもの（フィード表示用） */
export async function likedClipIds(clipIds: string[]): Promise<string[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < clipIds.length; i += LIKED_IDS_PER_REQUEST) {
    chunks.push(clipIds.slice(i, i + LIKED_IDS_PER_REQUEST));
  }
  const results = await Promise.all(
    chunks.map((ids) =>
      apiGet<{ clipIds: string[] }>(`/api/me/liked-clip-ids?ids=${encodeURIComponent(ids.join(","))}`),
    ),
  );
  return results.flatMap((r) => r.body.clipIds);
}

/** ログインしているユーザーのプレイリスト */
export async function listMyPlaylists(): Promise<PlaylistWithClips[]> {
  const { body } = await apiGet<{ playlists: PlaylistWithClips[] }>("/api/playlists");
  return body.playlists;
}

/** 非公開のプレイリストは持ち主にだけ返す（api が Cookie のユーザーで判定する） */
export async function getPlaylist(id: string): Promise<PlaylistWithClips | undefined> {
  const { status, body } = await apiGet<{ playlist: PlaylistWithClips }>(
    `/api/playlists/${encodeURIComponent(id)}`,
  );
  return status === 404 ? undefined : body.playlist;
}
