/**
 * @メンションの本文を Claude API に送り、返答テキストを取得
 * スレッド履歴を渡して多ターン会話にも対応
 */
import Anthropic from '@anthropic-ai/sdk';

const DEFAULT_MODEL = 'claude-opus-4-6';
const MAX_TOKENS = 2048;

/** Slack のメッセージから @メンション部分を除いた本文を取得 */
export function stripMention(text: string): string {
  return text.replace(/<@[A-Z0-9]+>\s*/g, '').trim();
}

/** メッセージからモデル指定があればモデルIDを返し、なければデフォルト */
function resolveModel(text: string): string {
  const t = text.toLowerCase();
  if (t.includes('opus 4.6') || t.includes('opus4.6') || t.includes('opus-4-6')) return 'claude-opus-4-6';
  if (t.includes('opus 4.5') || t.includes('opus4.5')) return 'claude-opus-4-5';
  if (t.includes('opus 4') || t.includes('opus4')) return 'claude-opus-4-6';
  if (t.includes('sonnet')) return process.env.ANTHROPIC_SONNET_MODEL ?? 'claude-sonnet-4-20250514';
  return process.env.ANTHROPIC_MODEL ?? DEFAULT_MODEL;
}

export type ConversationMessage = { role: 'user' | 'assistant'; content: string };

/**
 * 会話履歴付きで Claude に送り、返答テキストを返す。
 * messages の最後は user であること。API キーが未設定の場合は null。
 */
export async function getClaudeReplyWithHistory(messages: ConversationMessage[]): Promise<string | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || messages.length === 0) return null;

  const lastUser = messages.filter((m) => m.role === 'user').pop();
  const model = lastUser ? resolveModel(lastUser.content) : process.env.ANTHROPIC_MODEL ?? DEFAULT_MODEL;
  const client = new Anthropic({ apiKey });

  const msg = await client.messages.create({
    model,
    max_tokens: MAX_TOKENS,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
  });

  const block = msg.content.find((b): b is { type: 'text'; text: string } => b.type === 'text');
  return block?.text ?? null;
}

/**
 * 単発メッセージを Claude に送り、返答テキストを返す。
 * API キーが未設定の場合は null を返す（固定文にフォールバックする想定）。
 */
export async function getClaudeReply(userMessage: string): Promise<string | null> {
  return getClaudeReplyWithHistory([{ role: 'user', content: userMessage }]);
}
