/**
 * Bolt Slack App - Socket Mode (ローカル実行用・公開URL不要)
 * @メンション時: ローカルリレー → Claude API の順で返答（スレッド履歴で多ターン会話）
 */
import pkg from '@slack/bolt';
import type { ConversationMessage } from './claude-reply.js';
import { getClaudeReply, getClaudeReplyWithHistory, stripMention } from './claude-reply.js';
import { getReplyFromLocalRelay } from './local-relay.js';

const { App } = pkg;

const FALLBACK_MESSAGE =
  'Claude Code Bridge が応答しています。ローカルの Claude Code からこのワークスペースの情報を読んだり、メッセージを送れます。\n（Claude API を使うには .env に ANTHROPIC_API_KEY を設定するか、ローカルリレーを有効にしてください）';

export function createSlackApp(): InstanceType<typeof App> {
  const app = new App({
    token: process.env.SLACK_BOT_TOKEN,
    appToken: process.env.SLACK_APP_TOKEN,
    socketMode: true,
  });

  // @メンションされたとき → ローカルリレー優先、なければ Claude API（スレッド履歴付き）
  app.event('app_mention', async ({ event, client, context, logger }) => {
    logger.info('app_mention received', { channel: event.channel, user: event.user });
    const userText = stripMention(event.text);
    if (!userText) {
      await client.chat.postMessage({
        channel: event.channel,
        thread_ts: event.ts,
        text: 'メッセージを送ってください。例: 「〇〇について教えて」',
      });
      return;
    }
    const threadTs = event.thread_ts ?? event.ts;
    const botUserId = context.botUserId;

    try {
      // スレッド履歴を取得して会話リストを構築
      const replies = await client.conversations.replies({
        channel: event.channel,
        ts: threadTs,
      });
      const history: ConversationMessage[] = [];
      const messages = replies.messages ?? [];
      for (const m of messages) {
        const isBot = m.bot_id != null || m.user === botUserId;
        const content = stripMention(m.text ?? '');
        if (!content) continue;
        if (isBot) history.push({ role: 'assistant', content });
        else history.push({ role: 'user', content });
      }
      // 直近のユーザー発言が history に含まれていなければ追加（メンションのみのケース対策）
      const lastUser = history.filter((h) => h.role === 'user').pop();
      if (lastUser?.content !== userText) history.push({ role: 'user', content: userText });

      let reply: string | null = null;

      // 1) ローカルリレー（Claude Code 等）を試す
      if (process.env.LOCAL_RELAY_URL) {
        reply = await getReplyFromLocalRelay({
          text: userText,
          thread_ts: threadTs,
          channel: event.channel,
          user_id: event.user,
          history: history.length > 0 ? history : undefined,
        });
      }

      // 2) ローカルが返さなければ Claude API（履歴付き）
      if (reply == null && history.length > 0) {
        reply = await getClaudeReplyWithHistory(history);
      }
      if (reply == null) {
        reply = await getClaudeReply(userText);
      }

      const text = reply?.trim() ? reply : FALLBACK_MESSAGE;
      await client.chat.postMessage({
        channel: event.channel,
        thread_ts: event.ts,
        text,
      });
    } catch (err) {
      logger.error('app_mention reply failed', err);
      await client.chat.postMessage({
        channel: event.channel,
        thread_ts: event.ts,
        text: `申し訳ありません。エラーが発生しました: ${(err as Error).message}`,
      });
    }
  });

  // チャンネルで hello などと書かれたとき → 同じく Claude で返答を試す
  app.message(/hello|hi|こんにちは/i, async ({ message, say }) => {
    const reply = await getClaudeReply(message.text ?? 'こんにちは。簡単に自己紹介してください。');
    await say({
      text: reply?.trim() ?? FALLBACK_MESSAGE,
      thread_ts: message.ts,
    });
  });

  return app;
}
