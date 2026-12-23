// 募集 API のリクエスト本文の検証。不正な値はメッセージ付きの 400 で弾く。

import { RECRUIT_LIMITS, type RecruitStatus } from "@gamingclipapp/shared";
import { HttpError } from "./errors";

export interface RecruitInput {
  gameId: string;
  title: string;
  body: string;
  positions: string[];
  /** 条件が無ければ null */
  rank: string | null;
}

export type RecruitPatch = Partial<RecruitInput> & { status?: RecruitStatus };

function parseText(value: unknown, label: string, max: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new HttpError(`${label}を入力してください`, 400);
  if (text.length > max) throw new HttpError(`${label}は${max}文字以内にしてください`, 400);
  return text;
}

function parseGameId(value: unknown): string {
  if (typeof value !== "string" || !value) throw new HttpError("ゲームを選択してください", 400);
  return value;
}

function parsePositions(value: unknown): string[] {
  const positions = Array.isArray(value)
    ? [...new Set(value.filter((x) => typeof x === "string").map((x) => x.trim()))].filter(Boolean)
    : [];
  if (positions.length > RECRUIT_LIMITS.positions || positions.some((x) => x.length > RECRUIT_LIMITS.position)) {
    throw new HttpError("募集ポジションが多すぎるか長すぎます", 400);
  }
  return positions;
}

function parseRank(value: unknown): string | null {
  const rank = typeof value === "string" ? value.trim() : "";
  if (rank.length > RECRUIT_LIMITS.rank) {
    throw new HttpError(`ランク帯は${RECRUIT_LIMITS.rank}文字以内にしてください`, 400);
  }
  return rank || null;
}

export function parseRecruit(body: Record<string, unknown>): RecruitInput {
  return {
    gameId: parseGameId(body.gameId),
    title: parseText(body.title, "タイトル", RECRUIT_LIMITS.title),
    body: parseText(body.body, "本文", RECRUIT_LIMITS.body),
    positions: parsePositions(body.positions),
    rank: parseRank(body.rank),
  };
}

/** 渡したものだけを変える。ランク帯は "" か null で外せる */
export function parseRecruitPatch(body: Record<string, unknown>): RecruitPatch {
  const patch: RecruitPatch = {};
  if (body.gameId !== undefined) patch.gameId = parseGameId(body.gameId);
  if (body.title !== undefined) patch.title = parseText(body.title, "タイトル", RECRUIT_LIMITS.title);
  if (body.body !== undefined) patch.body = parseText(body.body, "本文", RECRUIT_LIMITS.body);
  if (body.positions !== undefined) patch.positions = parsePositions(body.positions);
  if (body.rank !== undefined) patch.rank = parseRank(body.rank);
  if (body.status !== undefined) {
    if (body.status !== "open" && body.status !== "closed") throw new HttpError("募集の状態が不正です", 400);
    patch.status = body.status;
  }
  return patch;
}
