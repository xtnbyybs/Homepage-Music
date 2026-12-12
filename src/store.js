/**
 * KV 存储层
 * 绑定名：KV（在 wrangler.toml 里配置）
 * 没绑定时全部退化为只读，前端仍会回落到静态 playlist.json
 */

import { DEFAULT_SITE, normalizeSite, normalizeSongs } from './site.js';

const K = {
  site: 'site:config',
  songs: 'site:songs',
  asset: (id) => 'asset:' + id,
  secret: (name) => 'secret:' + name,
};

export const kvReady = (env) => !!(env && env.KV);

export async function getSite(env) {
  if (!kvReady(env)) return { ...DEFAULT_SITE };
  try {
    const v = await env.KV.get(K.site, 'json');
    return v ? normalizeSite(v) : { ...DEFAULT_SITE };
  } catch (e) {
    return { ...DEFAULT_SITE };
  }
}

export async function putSite(env, raw) {
  const site = normalizeSite(raw);
  site.updatedAt = Date.now();
  await env.KV.put(K.site, JSON.stringify(site));
  return site;
}

/** null 表示「后台还没存过」，让前端去读静态 playlist.json */
export async function getSongs(env) {
  if (!kvReady(env)) return null;
  try {
    const v = await env.KV.get(K.songs, 'json');
    return Array.isArray(v) ? v : null;
  } catch (e) {
    return null;
  }
}

export async function putSongs(env, raw) {
  const songs = normalizeSongs(raw);
  await env.KV.put(K.songs, JSON.stringify(songs));
  return songs;
}

export async function putAsset(env, bytes, type) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const id = [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
  await env.KV.put(K.asset(id), bytes, { metadata: { type } });
  return { id, url: '/api/asset/' + id };
}

export async function getAsset(env, id) {
  if (!kvReady(env)) return null;
  const { value, metadata } = await env.KV.getWithMetadata(K.asset(id), 'arrayBuffer');
  if (!value) return null;
  return { bytes: value, type: (metadata && metadata.type) || 'image/jpeg' };
}

/* ── 密钥（存 KV，前端永远拿不到明文） ── */

/** 允许通过后台保管的密钥名 */
export const SECRET_NAMES = ['kugouCookie', 'neteaseCookie'];

export async function getSecret(env, name) {
  if (!kvReady(env)) return '';
  try {
    return (await env.KV.get(K.secret(name))) || '';
  } catch (e) {
    return '';
  }
}

export async function putSecret(env, name, value) {
  if (!kvReady(env)) return false;
  if (!SECRET_NAMES.includes(name)) return false;
  const v = String(value || '').trim();
  if (v) await env.KV.put(K.secret(name), v);
  else await env.KV.delete(K.secret(name));
  return true;
}

/** 后台展示用：只告诉有没有、长度、头尾几位 */
export function maskSecret(v) {
  if (!v) return { set: false, preview: '', length: 0 };
  const head = v.slice(0, 6);
  const tail = v.length > 12 ? v.slice(-4) : '';
  return {
    set: true,
    preview: head + '****' + tail,
    length: v.length,
  };
}
