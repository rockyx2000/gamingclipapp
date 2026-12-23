// メンバー募集の読み取り（apps/api から）
// このファイルは Node.js の API を使うため、クライアントコンポーネントから import しないこと。

import { apiGet, qs } from "./api";
import type { RecruitWithGame } from "./types";

export interface RecruitFilter {
  gameSlug?: string;
  /** 募集した人のユーザー名 */
  author?: string;
}

export async function listRecruits(filter: RecruitFilter = {}): Promise<RecruitWithGame[]> {
  const { body } = await apiGet<{ recruits: RecruitWithGame[] }>(
    `/api/recruits${qs({ game: filter.gameSlug, user: filter.author })}`,
  );
  return body.recruits;
}

export async function getRecruit(id: string): Promise<RecruitWithGame | undefined> {
  const { status, body } = await apiGet<{ recruit: RecruitWithGame }>(
    `/api/recruits/${encodeURIComponent(id)}`,
  );
  return status === 404 ? undefined : body.recruit;
}
