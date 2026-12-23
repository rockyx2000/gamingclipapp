// すべてのリクエストに共通の守り: CSRF（別サイトからの書き込み）の拒否、本文の大きさの制限、エラーのログ出力。

import type { Context, MiddlewareHandler } from "hono";
import { DrizzleQueryError } from "drizzle-orm";
import { HttpError } from "./errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function isCrossOrigin(c: Context): boolean {
  // ブラウザが付けるヘッダーで、ページのスクリプトからは偽れない（HTTPS と localhost で付く）
  const site = c.req.header("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  // 付かないとき（LAN の http や古いブラウザ）は、Origin を、ブラウザから見えているホストと比べる。
  // web が転送したリクエストでは、元のホストは X-Forwarded-Host に入っている
  const origin = c.req.header("origin");
  if (!origin) return false;
  const host = c.req.header("x-forwarded-host") ?? c.req.header("host");
  return !URL.canParse(origin) || new URL(origin).host !== host;
}

/**
 * 別のサイトのページから送られた書き込みを 403 で断る。
 * Cookie の SameSite=Lax だけでは、Cookie の要らないログイン（被害者を別のアカウントで
 * ログインさせる）と、同じサイトの別のサブドメイン・ポートからのリクエストを防げない。
 * どちらのヘッダーも無いもの（ブラウザ以外）は、他人の Cookie を使えないので通す。
 */
export const rejectCrossOriginWrites: MiddlewareHandler = async (c, next) => {
  if (!SAFE_METHODS.has(c.req.method) && isCrossOrigin(c)) {
    throw new HttpError("別のサイトからの操作は受け付けられません", 403);
  }
  await next();
};

/**
 * 読まれなかった本文（未ログインや別サイトからの書き込みとして断ったもの）を、溜めずに読み捨てる。
 * 読み残したまま返すと、その接続は少し後に切れる。すると、送信中のブラウザには応答が届かず、
 * web が同じ接続で送った次の（別の人の）リクエストも失敗する。
 * 送り続けられても、Node の requestTimeout（既定 5 分）で切れる。
 */
export const discardUnreadBody: MiddlewareHandler = async (c, next) => {
  await next();
  if (SAFE_METHODS.has(c.req.method)) return;
  const { body } = c.req.raw;
  if (!body || body.locked) return;
  const reader = body.getReader();
  while (!(await reader.read()).done);
};

/**
 * 本文の大きさを制限する。超えたら 413 を返す。hono の bodyLimit は超えた時点で残りを
 * 読まずに返すので使わず、discardUnreadBody と同じ理由で、残りを溜めずに読み捨てる。
 */
export function limitBody(maxSize: number, error: string): MiddlewareHandler {
  return async (c, next) => {
    if (!c.req.raw.body) return next();
    const reader = c.req.raw.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size <= maxSize) chunks.push(value);
      else chunks.length = 0;
    }
    if (size > maxSize) return c.json({ error }, 413);
    c.req.raw = new Request(c.req.raw, { body: Buffer.concat(chunks) });
    return next();
  };
}

/**
 * エラーをログに出す。DrizzleQueryError はメッセージに SQL のパラメータ
 * （セッション ID やコメントの本文など）を含むので、SQL と原因だけを出す。
 */
export function logError(message: string, err: unknown): void {
  if (err instanceof DrizzleQueryError) {
    console.error(message, { query: err.query, cause: String(err.cause) });
  } else {
    console.error(message, err);
  }
}

/**
 * 入力の値そのものを PostgreSQL が扱えなかったエラーか（NUL 文字、範囲外の日時など。
 * SQLSTATE のクラス 22 = data exception）。サーバーの故障ではないので 400 にする。
 */
export function isInvalidInputError(err: unknown): boolean {
  const cause = err instanceof DrizzleQueryError ? err.cause : err;
  const code = (cause as { code?: unknown } | undefined)?.code;
  return typeof code === "string" && /^22[0-9A-Z]{3}$/.test(code);
}
