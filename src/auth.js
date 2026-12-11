/**
 * 鉴权 —— 无状态 token（HMAC-SHA256），不需要 Durable Objects
 * token 结构：base64(payload).signature
 * payload = { exp: 毫秒时间戳 }
 */

const ENC = new TextEncoder();

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', ENC.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

async function sign(data, secret) {
  const key = await hmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, ENC.encode(data)));
  let s = '';
  for (const b of sig) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 常数时间比较，避免时序泄漏 */
function safeEqual(a, b) {
  a = String(a || '');
  b = String(b || '');
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export async function issueToken(env, days = 7) {
  const payload = btoa(JSON.stringify({ exp: Date.now() + days * 864e5 }));
  const sig = await sign(payload, env.ADMIN_SECRET || 'change-me');
  return payload + '.' + sig;
}

export async function verifyToken(request, env) {
  const auth = request.headers.get('authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token.includes('.')) return false;

  const [payload, sig] = token.split('.');
  const expect = await sign(payload, env.ADMIN_SECRET || 'change-me');
  if (!safeEqual(sig, expect)) return false;

  try {
    const data = JSON.parse(atob(payload));
    return data.exp > Date.now();
  } catch (e) {
    return false;
  }
}

export async function checkPassword(input, env) {
  const expected = env.ADMIN_PASSWORD || '';
  if (!expected) return false;
  return safeEqual(input, expected);
}

/** 带鉴权的路由包装 */
export async function requireAuth(request, env, handler) {
  if (!(await verifyToken(request, env))) {
    return json({ error: 'unauthorized', hint: '登录状态失效，请重新登录' }, 401);
  }
  return handler();
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}
