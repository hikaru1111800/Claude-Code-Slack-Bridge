/**
 * Slack のメッセージをローカルリレー（例: Claude Code と対話するプロセス）に送り、返答を取得
 */

const RELAY_TIMEOUT_MS = 90_000; // 90秒でタイムアウト

export type RelayPayload = {
  text: string;
  thread_ts: string;
  channel: string;
  user_id: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
};

/**
 * LOCAL_RELAY_URL が設定されていれば、ペイロードを POST して返答テキストを取得。
 * 未設定・エラー・タイムアウトの場合は null。
 */
export async function getReplyFromLocalRelay(payload: RelayPayload): Promise<string | null> {
  const url = process.env.LOCAL_RELAY_URL;
  if (!url || !url.startsWith('http')) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RELAY_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const text = await res.text();
    if (!text?.trim()) return null;
    // JSON で { "reply": "..." } の形式でも可
    try {
      const json = JSON.parse(text) as { reply?: string };
      return (json.reply ?? text).trim() || null;
    } catch {
      return text.trim();
    }
  } catch {
    clearTimeout(timeout);
    return null;
  }
}
