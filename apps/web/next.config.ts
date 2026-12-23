import path from "node:path";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// 読み込んでよい先を絞り、万一 HTML を差し込まれても、外部のスクリプトの実行や外部への送信をさせない。
// script-src の 'unsafe-inline' は、Next.js がページに埋め込むスクリプトのために要る。
// 外すには nonce が要り、proxy.ts を通すとアップロードの本文にも影響するので、今は許している。
const contentSecurityPolicy = [
  "default-src 'self'",
  // 'unsafe-eval' と ws: は next dev（エラー表示とホットリロード）だけが使う
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  `connect-src 'self' blob:${isDev ? " ws:" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  // シードの画像と、サムネイルが無いクリップの代わりの画像（picsum は fastly. へ転送する）、デモユーザーのアイコン
  "img-src 'self' blob: data: https://picsum.photos https://fastly.picsum.photos https://i.pravatar.cc",
  // 投稿画面は、手元のファイルと書き出した動画を blob: で再生し、mediabunny が blob: の Worker を使う
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// HSTS は、HTTPS を終端するところ（Cloudflare や Ingress）で付ける
const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // アップロードされたファイルを、Content-Type と違う種類（HTML など）として解釈させない
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
  poweredByHeader: false,
  // next/image は使っていない。画像の変換エンドポイント（/_next/image）を公開しないために止める
  images: { unoptimized: true },
  // Docker イメージを軽量化するため、実行に必要なファイルだけを
  // .next/standalone に出力する（K8s デプロイを想定）
  output: "standalone",
  // モノレポのため、ファイルトレースのルートをリポジトリルートに合わせる
  outputFileTracingRoot: path.join(__dirname, "../../"),
  // packages/shared は TypeScript のソースのまま配布しているので、Next にトランスパイルさせる
  transpilePackages: ["@gamingclipapp/shared"],
};

export default nextConfig;
