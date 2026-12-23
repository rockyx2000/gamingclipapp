// テスト用の環境変数。src/config.ts は読み込まれた時点で環境変数を読むので、
// 先に評価されるよう、setup.ts の先頭でこのファイルを import する。

import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** 保存先。手元の data/ に触らないよう、テストのプロセスごとに一時ディレクトリを使う */
export const dataDir = mkdtempSync(path.join(os.tmpdir(), "gameclips-test-"));
process.on("exit", () => rmSync(dataDir, { recursive: true, force: true }));

process.env.DATA_DIR = dataDir;
process.env.NODE_ENV = "test";
// 上限を超える本文を、小さなファイルで試せるようにする
process.env.MAX_UPLOAD_MB = "1";
process.env.MAX_THUMBNAIL_MB = "1";
delete process.env.DEMO_LOGIN;
delete process.env.COOKIE_SECURE;
