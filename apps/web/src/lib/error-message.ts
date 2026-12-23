/**
 * api の呼び出しに失敗したときに、画面に出す文。
 * 通信断（TypeError）と、JSON でない応答（SyntaxError）の文はブラウザが作る英語なので、置き換える。
 */
export function apiErrorMessage(err: unknown, fallback = "エラーが発生しました"): string {
  if (err instanceof TypeError || err instanceof SyntaxError) {
    return "通信に失敗しました。時間をおいて、もう一度試してください";
  }
  return err instanceof Error ? err.message : fallback;
}
