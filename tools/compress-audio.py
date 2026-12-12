#!/usr/bin/env python3
"""
音乐批量转码：把 152MB 的 mp3 压到适合 Cloudflare Workers + GitHub 的体积

用法：
    python3 tools/compress-audio.py <源目录> <输出目录> [--bitrate 64] [--mono]

做的事：
1. 去掉内嵌封面（很多文件一半体积是封面图）
2. 重新编码到指定码率（默认 64kbps）
3. 文件名转成 ASCII slug（原始中文名保留在 JSON 里）
4. 生成 playlist.json

输出示例：
    audio/01-xin-zhi-huo.mp3   1.4 MB
"""
import argparse
import json
import os
import re
import subprocess
import sys

try:
    from pypinyin import lazy_pinyin
except ImportError:
    print('需要 pypinyin：pip install pypinyin')
    sys.exit(1)

AUDIO_EXT = {'.mp3', '.m4a', '.flac', '.wav', '.ogg', '.aac'}


def get_ffmpeg():
    """优先用系统 ffmpeg，退回到 imageio-ffmpeg 的静态版"""
    from shutil import which
    p = which('ffmpeg')
    if p:
        return p
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        print('没找到 ffmpeg。装法二选一：')
        print('  apt install ffmpeg')
        print('  pip install imageio-ffmpeg')
        sys.exit(1)


def slugify(name):
    """中文转拼音，去掉符号，留 ASCII"""
    base = os.path.splitext(name)[0]
    parts = lazy_pinyin(base)
    s = '-'.join(parts).lower()
    s = re.sub(r'[^a-z0-9]+', '-', s)
    s = re.sub(r'-{2,}', '-', s).strip('-')
    return s or 'track'


def probe(ffmpeg, path):
    """读时长和元数据"""
    r = subprocess.run([ffmpeg, '-i', path, '-f', 'null', '-'],
                       capture_output=True, text=True, errors='ignore')
    err = r.stderr
    dur = 0.0
    m = re.search(r'Duration:\s*(\d+):(\d+):(\d+\.?\d*)', err)
    if m:
        dur = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    title = re.search(r'Title\s*:\s*(.+)', err)
    artist = re.search(r'Artist\s*:\s*(.+)', err)
    return {
        'dur': dur,
        'title': title.group(1).strip() if title else '',
        'artist': artist.group(1).strip() if artist else '',
    }


def guess_name_artist(filename):
    """从文件名猜歌手和歌名：'歌手 - 歌名.mp3'"""
    base = os.path.splitext(filename)[0]
    for sep in [' - ', '-', '–', '_']:
        if sep in base:
            a, b = base.split(sep, 1)
            a, b = a.strip(), b.strip()
            if a and b:
                return b, a          # 返回 (歌名, 歌手)
    return base.strip(), ''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('out')
    ap.add_argument('--bitrate', type=int, default=64,
                    help='目标码率 kbps（默认 64，体积约 1.4MB/首/4分钟）')
    ap.add_argument('--sample-rate', type=int, default=44100)
    ap.add_argument('--mono', action='store_true', help='转单声道，再省 30%%')
    args = ap.parse_args()

    ffmpeg = get_ffmpeg()
    os.makedirs(args.out, exist_ok=True)

    files = sorted(f for f in os.listdir(args.src)
                   if os.path.splitext(f)[1].lower() in AUDIO_EXT)
    if not files:
        print('源目录里没有音频文件')
        return

    print(f'找到 {len(files)} 个文件，目标码率 {args.bitrate}kbps'
          f'{", 单声道" if args.mono else ""}\n')

    songs = []
    total_before = 0
    total_after = 0

    for i, f in enumerate(files, 1):
        src = os.path.join(args.src, f)
        before = os.path.getsize(src)
        total_before += before

        info = probe(ffmpeg, src)
        name, artist = guess_name_artist(f)
        name = info['title'] or name
        artist = info['artist'] or artist

        slug = f'{i:02d}-{slugify(name)}'[:60]
        out = os.path.join(args.out, slug + '.mp3')

        cmd = [ffmpeg, '-y', '-i', src, '-vn', '-map', '0:a:0',
               '-c:a', 'libmp3lame', '-b:a', f'{args.bitrate}k',
               '-ar', str(args.sample_rate), '-ac', '1' if args.mono else '2',
               '-write_xing', '1', '-id3v2_version', '3',
               '-metadata', f'title={name}']
        if artist:
            cmd += ['-metadata', f'artist={artist}']
        cmd.append(out)

        r = subprocess.run(cmd, capture_output=True)
        if r.returncode != 0:
            print(f'  ✗ 失败 {f}')
            continue

        after = os.path.getsize(out)
        total_after += after
        ratio = after / before * 100
        print(f'  {i:2d}. {before/1048576:5.1f}MB → {after/1048576:4.1f}MB '
              f'({ratio:4.0f}%)  {slug}.mp3')

        songs.append({
            'name': name,
            'singer': artist,
            'url': f'/audio/{slug}.mp3',
            'dur': int(info['dur'] * 1000),
        })

    print(f'\n合计：{total_before/1048576:.1f}MB → {total_after/1048576:.1f}MB '
          f'（压到 {total_after/total_before*100:.0f}%）')

    pl = os.path.join(args.out, '..', 'playlist.json')
    with open(pl, 'w', encoding='utf-8') as fp:
        json.dump({'songs': songs}, fp, ensure_ascii=False, indent=2)
    print(f'歌单写入：{os.path.abspath(pl)}  （{len(songs)} 首）')


if __name__ == '__main__':
    main()
