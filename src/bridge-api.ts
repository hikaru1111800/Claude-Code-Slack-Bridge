/**
 * Bridge API - ローカル Claude Code から呼び出す REST API
 * Slack の情報を取得・メッセージ送信
 */
import express, { Request, Response, NextFunction } from 'express';
import type pkg from '@slack/bolt';

type SlackApp = InstanceType<typeof pkg.App>;

const BRIDGE_API_KEY = process.env.BRIDGE_API_KEY || 'claude-code-bridge-secret';
const PORT = parseInt(process.env.BRIDGE_PORT || '3929', 10);

function createBridgeApi(slackApp: SlackApp): { app: express.Express; port: number } {
  const app = express();
  app.use(express.json());

  const auth = (req: Request, res: Response, next: NextFunction): void => {
    const key = (req.headers['x-api-key'] as string) || (req.query.api_key as string);
    if (!key || key !== BRIDGE_API_KEY) {
      res.status(401).json({ ok: false, error: 'Invalid or missing X-Api-Key' });
      return;
    }
    next();
  };

  app.use(auth);

  const getClient = () => {
    if (!slackApp?.client) throw new Error('Slack app not ready');
    return slackApp.client;
  };

  // チャンネル一覧
  app.get('/channels', async (req: Request, res: Response) => {
    try {
      const client = getClient();
      const excludeArchived = req.query.archived !== '1';
      const result = await client.conversations.list({
        types: 'public_channel,private_channel',
        exclude_archived: excludeArchived,
        limit: parseInt((req.query.limit as string) || '100', 10),
      });
      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json({
        ok: true,
        channels: (result.channels ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          is_private: c.is_private,
          num_members: c.num_members,
        })),
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: (e as Error).message });
    }
  });

  // チャンネル履歴（メッセージ一覧）
  app.get('/channels/:channelId/history', async (req: Request, res: Response) => {
    try {
      const client = getClient();
      const { channelId } = req.params;
      const limit = parseInt((req.query.limit as string) || '20', 10);
      const result = await client.conversations.history({
        channel: channelId,
        limit: Math.min(limit, 100),
      });
      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json({
        ok: true,
        messages: (result.messages ?? []).map((m) => ({
          ts: m.ts,
          user: m.user,
          text: m.text,
          thread_ts: m.thread_ts,
          reply_count: m.reply_count,
        })),
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: (e as Error).message });
    }
  });

  // スレッドの返信一覧
  app.get('/channels/:channelId/thread/:threadTs', async (req: Request, res: Response) => {
    try {
      const client = getClient();
      const { channelId, threadTs } = req.params;
      const result = await client.conversations.replies({
        channel: channelId,
        ts: threadTs,
      });
      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json({
        ok: true,
        messages: (result.messages ?? []).map((m) => ({
          ts: m.ts,
          user: m.user,
          text: m.text,
          thread_ts: m.thread_ts,
        })),
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: (e as Error).message });
    }
  });

  // メッセージ送信
  app.post('/chat/post', async (req: Request, res: Response) => {
    try {
      const client = getClient();
      const { channel, text, thread_ts } = req.body as { channel?: string; text?: string; thread_ts?: string };
      if (!channel || !text) {
        res.status(400).json({ ok: false, error: 'channel and text are required' });
        return;
      }
      const result = await client.chat.postMessage({
        channel,
        text,
        thread_ts: thread_ts ?? undefined,
      });
      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json({
        ok: true,
        ts: result.ts,
        channel: result.channel,
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: (e as Error).message });
    }
  });

  // ユーザー一覧（簡易）
  app.get('/users', async (req: Request, res: Response) => {
    try {
      const client = getClient();
      const result = await client.users.list({
        limit: parseInt((req.query.limit as string) || '100', 10),
      });
      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json({
        ok: true,
        members: (result.members ?? [])
          .filter((u) => !u.is_bot && !u.deleted)
          .map((u) => ({
            id: u.id,
            name: u.name,
            real_name: u.real_name,
            profile: u.profile ? { display_name: u.profile.display_name } : {},
          })),
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: (e as Error).message });
    }
  });

  // ヘルスチェック（APIキー不要でOKかどうかだけ返す）
  app.get('/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'claude-code-slack-bridge' });
  });

  return { app, port: PORT };
}

export { createBridgeApi, BRIDGE_API_KEY, PORT };
