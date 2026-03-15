#!/usr/bin/env npx tsx
/**
 * ローカルリレーサーバー: Slack からのメッセージを受け取り、Claude Code CLI で処理して返答する。
 * Slack の @メンション → このサーバー → `claude -p` 実行 → 出力を Slack に返す。
 */
import { createServer, IncomingMessage, ServerResponse } from 'http';
import { spawn } from 'child_process';

const PORT = parseInt(process.env.RELAY_PORT || '3930', 10);
const TIMEOUT_MS = parseInt(process.env.RELAY_TIMEOUT_MS || '120000', 10); // 2分
const CLAUDE_PATH = process.env.CLAUDE_PATH || '/Users/hosakahikaru/.volta/bin/claude';
const CWD = process.cwd();

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: string, contentType = 'text/plain'): void {
  res.writeHead(status, { 'Content-Type': contentType });
  res.end(body);
}

/** Claude Code CLI を実行して返答を取得 */
function runClaudeCode(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.CLAUDECODE;

    console.log(`[relay] spawn: ${CLAUDE_PATH} -p "${prompt.slice(0, 50)}..."`);

    const child = spawn(CLAUDE_PATH, ['--allowedTools', 'WebSearch,WebFetch', '-p', prompt], {
      cwd: CWD,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    child.stderr.on('data', (data) => {
      stderr += data.toString();
      console.log('[relay] stderr chunk:', data.toString().trim());
    });

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      console.error('[relay] タイムアウトで kill');
      resolve(stdout.trim() || 'タイムアウトしました。');
    }, TIMEOUT_MS);

    child.on('close', (code) => {
      clearTimeout(timer);
      console.log(`[relay] claude 終了 code=${code}, stdout=${stdout.length}bytes`);
      if (code !== 0 && !stdout.trim()) {
        reject(new Error(`claude exited with code ${code}: ${stderr}`));
      } else {
        resolve(stdout.trim());
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      console.error('[relay] spawn エラー:', err.message);
      reject(err);
    });

    // stdin を閉じる（-p モードでは不要だが念のため）
    child.stdin.end();
  });
}

/** 会話履歴をプロンプトに組み立てる */
function buildPrompt(
  text: string,
  history?: { role: string; content: string }[]
): string {
  if (!history || history.length <= 1) {
    return text;
  }
  const lines = history.map((m) => {
    const label = m.role === 'user' ? 'ユーザー' : 'アシスタント';
    return `${label}: ${m.content}`;
  });
  return `以下はSlackでの会話履歴です。最後のユーザーの質問に答えてください。\n\n${lines.join('\n')}`;
}

const server = createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    send(res, 200, JSON.stringify({ ok: true, service: 'local-relay' }), 'application/json');
    return;
  }

  if (req.method !== 'POST' || req.url !== '/reply') {
    send(res, 404, 'Not Found');
    return;
  }

  try {
    const body = await readBody(req);
    const payload = JSON.parse(body) as {
      text?: string;
      thread_ts?: string;
      channel?: string;
      user_id?: string;
      history?: { role: string; content: string }[];
    };

    const userText = payload.text ?? '';
    console.log('[relay] 受信:', userText.slice(0, 80) + (userText.length > 80 ? '...' : ''));

    const prompt = buildPrompt(userText, payload.history);
    console.log('[relay] Claude Code 実行中...');

    const reply = await runClaudeCode(prompt);

    if (reply) {
      send(res, 200, JSON.stringify({ reply }));
      console.log('[relay] 返信完了:', reply.slice(0, 80) + (reply.length > 80 ? '...' : ''));
    } else {
      send(res, 200, JSON.stringify({ reply: '' }));
      console.log('[relay] Claude Code から空の応答');
    }
  } catch (e) {
    console.error('[relay] エラー:', e);
    send(res, 200, JSON.stringify({ reply: `エラーが発生しました: ${(e as Error).message}` }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Local relay (Claude Code): http://127.0.0.1:${PORT}/reply`);
  console.log(`  claude path: ${CLAUDE_PATH}`);
  console.log(`  タイムアウト: ${TIMEOUT_MS / 1000}秒`);
});
