// apps/api を呼ぶ共通の層。web のデータの読み書きはすべてここを通る。
// リクエストの Cookie（セッションと匿名の視聴者 ID）を api に引き継ぐので、
// サーバーコンポーネントと Route Handler のどちらからでも「いまのユーザーとして」呼べる。
// このファイルは next/headers を使うため、クライアントコンポーネントから import しないこと。

import { cookies } from "next/headers";
import { API_URL } from "./config";

export const SESSION_COOKIE = "gca_session";
export const VIEWER_COOKIE = "gca_viewer";

/** api に引き継ぐ Cookie */
const FORWARDED_COOKIES = [SESSION_COOKIE, VIEWER_COOKIE];

/** api を呼ぶ */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const cookieStore = await cookies();
  const cookie = FORWARDED_COOKIES.flatMap((name) => {
    const value = cookieStore.get(name)?.value;
    // cookies() は値をデコードして返すので、元に戻す（";" などで別の Cookie に化けないように）
    return value ? [`${name}=${encodeURIComponent(value)}`] : [];
  }).join("; ");
  if (cookie) headers.set("Cookie", cookie);
  return fetch(`${API_URL}${path}`, { ...init, headers, cache: "no-store", redirect: "manual" });
}

/** クエリ文字列を作る。値の無いものは省く */
export function qs(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  const text = search.toString();
  return text ? `?${text}` : "";
}

/** 読み取り用。404 は呼び出し側が扱えるよう、そのまま返す。それ以外の失敗は例外にする */
export async function apiGet<T>(path: string): Promise<{ status: number; body: T }> {
  const res = await apiFetch(path);
  if (res.status !== 404 && !res.ok) {
    throw new Error(`api ${path} が ${res.status} を返しました`);
  }
  return { status: res.status, body: (await res.json()) as T };
}

/** api のレスポンスから、そのままブラウザに返してよいヘッダーだけを写す */
const PASSTHROUGH_HEADERS = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "cache-control",
  "content-disposition",
];

/**
 * Route Handler から api へそのまま転送する。リクエストとレスポンスの本文はストリームのまま流すので、
 * 動画のアップロードや Range 付きの配信も通る。ステータスと Set-Cookie も引き継ぐので、
 * ブラウザは今までどおり web の /api/... だけを見ていればよい。
 */
export async function proxyToApi(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const headers = new Headers();
  // sec-fetch-site と origin は、別サイトからの書き込みを api が断るために使う
  for (const name of ["content-type", "range", "sec-fetch-site", "origin"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // api から見た Host は api 自身になるので、ブラウザから見えているホストを別に伝える
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) headers.set("x-forwarded-host", host);

  let res: Response;
  try {
    res = await apiFetch(`${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      // ストリームを本文に渡すときに必要（Node の fetch）
      ...(hasBody && { duplex: "half" }),
    } as RequestInit);
  } catch (err) {
    // api に繋がらない（起動中・停止中など）。画面は { error } をそのまま出せる
    console.error(`api への転送に失敗しました: ${request.method} ${url.pathname}`, err);
    return Response.json({ error: "サーバーに接続できません。時間をおいて試してください" }, { status: 502 });
  }

  const out = new Headers();
  for (const name of PASSTHROUGH_HEADERS) {
    const value = res.headers.get(name);
    if (value) out.set(name, value);
  }
  for (const cookie of res.headers.getSetCookie()) out.append("Set-Cookie", cookie);
  return new Response(res.body, { status: res.status, headers: out });
}
