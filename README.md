# Claude Code Slack Bridge

ローカルPCの **Claude Code**（Cursor 内の Claude）から、Slack の情報を読み取ったりメッセージを送れるようにする **Bolt** 製 Slack アプリです。

- **@.Claude**（Web版）… Slack 上で会話する Claude
- **Claude Code Slack Bridge** … ローカルの Claude Code が Slack のデータを読む・メッセージを送るためのブリッジ

## 構成

- **Bolt (Socket Mode)** … Slack と WebSocket で接続。公開URL不要でローカル実行可能。
- **Bridge API** … `http://127.0.0.1:3929` で起動する REST API。Claude Code やスクリプトからここを叩いて Slack 操作を行う。

## セットアップ

### 1. Slack アプリの作成

1. [Slack API](https://api.slack.com/apps) で **Create New App** → **From scratch**
2. アプリ名（例: `Claude Code Bridge`）、ワークスペースを選択
3. **OAuth & Permissions** で Bot Token Scopes に以下を追加:
   - `channels:history`, `channels:read`
   - `chat:write`
   - `groups:history`, `groups:read`（プライベートチャンネル用）
   - `users:read`, `im:history`, `im:read`（DM用）
4. **Install to Workspace** でワークスペースにインストールし、**Bot User OAuth Token**（`xoxb-...`）をコピー
5. **Socket Mode** を On にし、**App-Level Token** を生成（`connections:write` スコープ）。**App-Level Token**（`xapp-...`）をコピー
6. **Event Subscriptions** を On にし、**Subscribe to bot events** で **`app_mention`** を追加（@メンションで返信するために必須）。保存するとアプリが再インストールを求める場合があるので、その場合は再インストールする

### 2. 環境変数

```bash
cp .env.example .env
# .env を編集して以下を設定
# - SLACK_BOT_TOKEN / SLACK_APP_TOKEN（必須）
# - ANTHROPIC_API_KEY（@メンションで Claude が返答する場合に必須。未設定なら固定文のみ）
# - 必要なら BRIDGE_API_KEY, BRIDGE_PORT
```

**Slack で @Demo App に質問して Claude に返答させる場合:** [Anthropic Console](https://console.anthropic.com/) で API キーを発行し、`.env` に `ANTHROPIC_API_KEY=sk-ant-...` を追加してください。デフォルトは `claude-opus-4-6` です。メッセージに「opus 4.5」などと書くとそのモデルで返答します。**スレッドで続けてやりとりすると、会話履歴を渡して多ターンで返答します。**

### 3. 起動

```bash
npm install
npm start
```

- Bolt が Socket Mode で Slack に接続
- Bridge API が `http://127.0.0.1:3929` で待ち受け

## テスト方法

### 1. アプリを起動

```bash
npm start
```

「⚡ Bolt app (Socket Mode) is running」「🌉 Bridge API: http://127.0.0.1:3929」と出ればOK。

### 2. 別ターミナルで Bridge API をテスト

```bash
npm test
```

または手動で:

```bash
# 死活
curl http://127.0.0.1:3929/health

# チャンネル一覧（APIキー必要）
curl -H "X-Api-Key: claude-code-bridge-secret" "http://127.0.0.1:3929/channels"
```

### 3. Slack 側のテスト

- 任意のチャンネルで **アプリ（Bot）をチャンネルに追加**（チャンネル名クリック → インテグレーション → アプリを追加）
- そのチャンネルで「hello」や「こんにちは」と投稿 → Bot が返信すれば Bolt も動作しています
- Bridge からメッセージを送る: 上記で取得したチャンネルID（`C...`）を使って  
  `curl -X POST -H "X-Api-Key: claude-code-bridge-secret" -H "Content-Type: application/json" -d '{"channel":"C01234567","text":"テスト"}' http://127.0.0.1:3929/chat/post`

## ローカル Claude Code と会話する（リレー）

Slack の @メンションを **ローカルで動いている Claude Code（Cursor）** に届け、返答をそのまま Slack に投稿できます。

### 手順

1. **リレーサーバーを起動**（別ターミナルで）:
   ```bash
   npm run relay
   ```
   `http://127.0.0.1:3930/reply` で待ち受け、受信したメッセージを `.slack-incoming.json` に書き出します。

2. **.env にリレー URL を追加**:
   ```bash
   LOCAL_RELAY_URL=http://127.0.0.1:3930/reply
   ```

3. **メインアプリを起動**（既に起動中なら再起動）:
   ```bash
   npm start
   ```

4. **Slack で @Demo App にメッセージを送る**  
   メッセージが届くと `.slack-incoming.json` が更新されます。

5. **Claude Code で返答する**  
   Cursor でそのファイルを開き、内容を確認して返答文を考え、**`.slack-reply.txt` に返答を書き保存**します。リレーがその内容を読み取り、Slack に投稿します（約 2 分以内に書き込む必要があります）。

例: Claude Code に「`.slack-incoming.json` の Slack メッセージに返信する文を考えて、`.slack-reply.txt` に書いて」と依頼すると、その返答が Slack に投稿されます。

- リレーを**使わない**場合は `LOCAL_RELAY_URL` を設定しなければよく、従来どおり Claude API（クラウド）で返答します。
- スレッドの会話履歴もリレーに渡されるので、必要なら `.slack-incoming.json` の `history` を参照して文脈に沿った返答ができます。

## Bridge API（Claude Code から利用）

すべてのエンドポイント（`/health` を除く）で **ヘッダに API キー** が必要です。

```bash
export API_KEY="claude-code-bridge-secret"  # .env の BRIDGE_API_KEY と一致させる
```

| メソッド | パス | 説明 |
|----------|------|------|
| GET | `/health` | 死活確認（APIキー不要） |
| GET | `/channels` | チャンネル一覧。`?limit=50` `?archived=1` |
| GET | `/channels/:channelId/history` | チャンネル履歴。`?limit=20` |
| GET | `/channels/:channelId/thread/:threadTs` | スレッドの返信一覧 |
| POST | `/chat/post` | メッセージ送信。body: `{ "channel": "C0123", "text": "こんにちは", "thread_ts": "optional" }` |
| GET | `/users` | ユーザー一覧。`?limit=100` |

### 例（curl）

```bash
# チャンネル一覧
curl -s -H "X-Api-Key: $API_KEY" "http://127.0.0.1:3929/channels"

# 履歴
curl -s -H "X-Api-Key: $API_KEY" "http://127.0.0.1:3929/channels/C01234567/history?limit=10"

# メッセージ送信
curl -s -X POST -H "X-Api-Key: $API_KEY" -H "Content-Type: application/json" \
  -d '{"channel":"C01234567","text":"Claude Code から送信しました"}' \
  "http://127.0.0.1:3929/chat/post"
```

### Claude Code とのやりとり（推奨）

このリポジトリには **Cursor ルール**（`.cursor/rules/slack-bridge.mdc`）と **CLI** を入れています。

1. **Bridge を起動した状態で**（`npm start`）、Cursor のチャットで例えば:
   - 「Slack のチャンネル一覧を出して」
   - 「#general の直近メッセージを教えて」（先に channels で ID を取得）
   - 「Slack の C01234567 に『テスト投稿』と送って」

2. Claude Code が **CLI** を使って Bridge API を叩きます:
   ```bash
   npm run slack -- channels
   npm run slack -- history C01234567 10
   npm run slack -- post C01234567 "テスト投稿"
   ```
   または `npx tsx scripts/bridge-cli.ts <command> ...` を直接実行します。

3. API キーは `.env` の `BRIDGE_API_KEY`（未設定なら `claude-code-bridge-secret`）を CLI が自動で読みます。

## ライセンス

MIT
