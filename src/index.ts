/**
 * Claude Code Slack Bridge - エントリポイント
 * Bolt (Socket Mode) + Bridge API を同時起動
 */
import 'dotenv/config';
import { createSlackApp } from './slack-app.js';
import { createBridgeApi } from './bridge-api.js';

const slackApp = createSlackApp();
const { app: bridgeApp, port } = createBridgeApi(slackApp);

async function main(): Promise<void> {
  await slackApp.start();
  console.log('⚡ Bolt app (Socket Mode) is running');
  console.log(
    '   @メンションで返信しない場合: Slack アプリ設定 > Event Subscriptions > Subscribe to bot events に app_mention を追加'
  );

  bridgeApp.listen(port, '127.0.0.1', () => {
    console.log(`🌉 Bridge API: http://127.0.0.1:${port}`);
    console.log('   Claude Code から X-Api-Key ヘッダで API を呼び出せます。');
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
