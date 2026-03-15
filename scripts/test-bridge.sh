#!/usr/bin/env bash
# Bridge API の動作テスト（npm start を別ターミナルで実行した状態で）
set -e
BASE="${BASE_URL:-http://127.0.0.1:3929}"
KEY="${BRIDGE_API_KEY:-claude-code-bridge-secret}"

echo "=== 1. Health (APIキー不要) ==="
curl -s "$BASE/health" | head -1
echo ""

echo "=== 2. チャンネル一覧（先頭3件） ==="
CHANNELS=$(curl -s -H "X-Api-Key: $KEY" "$BASE/channels?limit=3")
echo "$CHANNELS" | head -20
FIRST_CHANNEL=$(echo "$CHANNELS" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
if [ -z "$FIRST_CHANNEL" ]; then
  echo "(チャンネルが0件の場合は bot をチャンネルに追加してください)"
else
  echo ""
  echo "=== 3. チャンネル履歴: $FIRST_CHANNEL ==="
  curl -s -H "X-Api-Key: $KEY" "$BASE/channels/$FIRST_CHANNEL/history?limit=3" | head -15
  echo ""
  echo "=== 4. メッセージ送信テスト（上記チャンネルに投稿） ==="
  curl -s -X POST -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d "{\"channel\":\"$FIRST_CHANNEL\",\"text\":\"🧪 Bridge API からのテスト投稿です\"}" \
    "$BASE/chat/post"
  echo ""
fi

echo ""
echo "=== テスト完了 ==="
