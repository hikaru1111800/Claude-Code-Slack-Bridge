#!/usr/bin/env npx tsx
/**
 * Bridge API を叩く CLI - Claude Code やターミナルから利用
 * 使い方: npx tsx scripts/bridge-cli.ts <command> [args...]
 */
import 'dotenv/config';

const BASE = process.env.BRIDGE_BASE_URL || 'http://127.0.0.1:3929';
const KEY = process.env.BRIDGE_API_KEY || 'claude-code-bridge-secret';

const authHeader = { 'X-Api-Key': KEY };

async function request(method: string, path: string, body?: object): Promise<unknown> {
  const url = `${BASE}${path}`;
  const opt: RequestInit = {
    method,
    headers: { ...authHeader, 'Content-Type': 'application/json' },
  };
  if (body) opt.body = JSON.stringify(body);
  const res = await fetch(url, opt);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(JSON.stringify(data, null, 2));
    process.exit(1);
  }
  return data;
}

async function main(): Promise<void> {
  const [cmd, ...args] = process.argv.slice(2);

  switch (cmd) {
    case 'channels': {
      const limit = args[0] ? parseInt(args[0], 10) : 100;
      const data = (await request('GET', `/channels?limit=${limit}`)) as {
        ok: boolean;
        channels?: { id: string; name: string; is_private?: boolean; num_members?: number }[];
      };
      if (!data.ok || !data.channels) {
        console.log(JSON.stringify(data, null, 2));
        return;
      }
      console.log(JSON.stringify(data.channels, null, 2));
      return;
    }

    case 'history': {
      const [channelId, limitStr] = args;
      if (!channelId) {
        console.error('Usage: bridge-cli.ts history <channel_id> [limit]');
        process.exit(1);
      }
      const limit = limitStr ? parseInt(limitStr, 10) : 20;
      const data = (await request('GET', `/channels/${channelId}/history?limit=${limit}`)) as {
        ok: boolean;
        messages?: { ts: string; user?: string; text?: string; thread_ts?: string; reply_count?: number }[];
      };
      if (!data.ok) {
        console.log(JSON.stringify(data, null, 2));
        return;
      }
      console.log(JSON.stringify(data.messages ?? [], null, 2));
      return;
    }

    case 'post': {
      const [channelId, ...textParts] = args;
      const text = textParts.join(' ').replace(/^["']|["']$/g, '');
      if (!channelId || !text) {
        console.error('Usage: bridge-cli.ts post <channel_id> "message text"');
        process.exit(1);
      }
      const data = (await request('POST', '/chat/post', { channel: channelId, text })) as {
        ok: boolean;
        ts?: string;
        channel?: string;
      };
      console.log(JSON.stringify(data, null, 2));
      return;
    }

    case 'users': {
      const limit = args[0] ? parseInt(args[0], 10) : 100;
      const data = (await request('GET', `/users?limit=${limit}`)) as {
        ok: boolean;
        members?: { id: string; name: string; real_name?: string }[];
      };
      if (!data.ok || !data.members) {
        console.log(JSON.stringify(data, null, 2));
        return;
      }
      console.log(JSON.stringify(data.members, null, 2));
      return;
    }

    case 'health': {
      const res = await fetch(`${BASE}/health`);
      const data = await res.json().catch(() => ({}));
      console.log(JSON.stringify(data, null, 2));
      return;
    }

    default:
      console.log(`
Usage: npx tsx scripts/bridge-cli.ts <command> [args]

Commands:
  channels [limit]    チャンネル一覧（default limit=100）
  history <id> [limit] チャンネル履歴（channel_id は C で始まる ID）
  post <id> "text"   メッセージ送信
  users [limit]      ユーザー一覧
  health             死活確認

Env: BRIDGE_BASE_URL, BRIDGE_API_KEY (default: ${BASE}, key from .env)
`);
      process.exit(cmd ? 1 : 0);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
