// npm test の入口。このディレクトリのテスト（*.test.ts）を、1 つのプロセスでまとめて流す。
// ファイルごとにプロセスを分けると、そのたびに DB の起動（2 秒ほど）を待つことになるため。

import { readdir } from "node:fs/promises";

for (const file of (await readdir(import.meta.dirname)).sort()) {
  if (file.endsWith(".test.ts")) await import(`./${file}`);
}
