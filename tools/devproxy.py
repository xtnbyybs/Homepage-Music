"""本地测试代理：模拟 worker.js 的路由，用于验证播放器端到端流程。"""
import base64, json, ssl, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

UA_M = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
UA_P = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36'
ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE

def get(url, ua=UA_M, ref='https://m.kugou.com/'):
    r = urllib.request.Request(url, headers={'User-Agent': ua, 'Referer': ref})
    return urllib.request.urlopen(r, timeout=20, context=ctx).read().decode('utf-8', 'ignore')

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def send_json(self, obj, code=200):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('content-type', 'application/json; charset=utf-8')
        self.send_header('access-control-allow-origin', '*')
        self.send_header('content-length', str(len(b)))
        self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query)
        p = u.path.rstrip('/')
        try:
            if p == '/search':
                kw = q.get('kw', [''])[0]; n = q.get('n', ['20'])[0]
                d = json.loads(get(
                    f'https://songsearch.kugou.com/song_search_v2?keyword={urllib.parse.quote(kw)}'
                    f'&page=1&pagesize={n}&userid=0&platform=WebFilter&filter=2', UA_P, 'https://www.kugou.com/'))
                self.send_json({'list': [{
                    'hash': i['FileHash'], 'name': i['SongName'], 'singer': i['SingerName'],
                    'album': i.get('AlbumName', ''), 'dur': (i.get('Duration') or 0) * 1000,
                    'pay': i.get('PayType', 0)} for i in d['data']['lists']]})
            elif p == '/song':
                h = q.get('hash', [''])[0]
                d = json.loads(get(f'https://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash={h}'))
                img = (d.get('imgUrl') or '').replace('{size}', '240').replace('http://', 'https://')
                url = d.get('url') or ''
                self.send_json({'hash': h, 'name': d.get('songName', ''), 'singer': d.get('author_name', ''),
                                'cover': img, 'url': url, 'dur': (d.get('timeLength') or 0) * 1000,
                                'locked': not url, 'errcode': d.get('errcode')})
            elif p == '/lyric':
                h = q.get('hash', [''])[0]; dur = q.get('dur', ['0'])[0]
                c = json.loads(get(f'https://krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=&duration={dur}&hash={h}'))
                cand = (c.get('candidates') or [{}])[0]
                if not cand:
                    return self.send_json({'lrc': ''})
                l = json.loads(get(f"https://lyrics.kugou.com/download?ver=1&client=pc&id={cand['id']}&accesskey={urllib.parse.quote(cand['accesskey'])}&fmt=lrc&charset=utf8"))
                raw = l.get('content') or ''
                try:
                    lrc = base64.b64decode(raw).decode('utf-8', 'ignore')
                except Exception:
                    lrc = ''
                self.send_json({'lrc': lrc})
            elif p == '/special':
                sid = q.get('id', ['6409645'])[0]
                s = json.loads(get(f'http://mobilecdn.kugou.com/api/v3/special/song?format=json&specialid={sid}&page=1&pagesize=100&version=8000'))
                out = []
                for i in s['data']['info']:
                    parts = str(i.get('filename') or '').split(' - ')
                    out.append({'hash': i['hash'], 'name': parts[-1], 'singer': parts[0] if len(parts) > 1 else '',
                                'dur': i.get('timelen') or 0, 'pay': i.get('pay_type', 0)})
                self.send_json({'list': out})
            elif p == '/me':
                self.send_json({'error': 'no_cookie'}, 401)
            elif p == '/ping':
                self.send_json({'ok': True})
            else:
                self.send_json({'error': 'nf'}, 404)
        except Exception as e:
            self.send_json({'error': str(e)}, 502)

HTTPServer(('127.0.0.1', 8099), H).serve_forever()
