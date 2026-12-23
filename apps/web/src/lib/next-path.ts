/**
 * ログイン後の戻り先（?next=）。サイト内のパスだけを受け付け、それ以外は "/" にする。
 * "/\evil.example" や "/<タブ>/evil.example" は、先頭の文字だけ見るとサイト内に見えるが、
 * ブラウザは "//evil.example"（外部サイト）として扱うので、URL として解釈してから確かめる。
 * "/..//evil.example" のように、解釈した結果のパスが "//" で始まるものも同じ理由で断る。
 */
export function safeNextPath(next: string | null, origin: string): string {
  if (!next?.startsWith("/") || !URL.canParse(next, origin)) return "/";
  const url = new URL(next, origin);
  if (url.origin !== origin || url.pathname.startsWith("//")) return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}
