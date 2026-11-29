# -*- coding: utf-8 -*-
"""构建 dist/sh-detective.html：把 CSS/JS/故事数据/拼音库/FSRS 库全部内联成一个离线单文件。

公开版：只打包下面 ALLOW_BOOKS 登记过的书（每本都需许可明确，见 README 的「内置读物与许可」）。
别往白名单里加来路不明的书——这个仓库是要公开的。
"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
def P(*parts): return os.path.join(ROOT, *parts)
def read(p): return open(p, 'r', encoding='utf-8').read()

# 公开版书库白名单：文件名（books/ 下）。只放许可明确的书。
ALLOW_BOOKS = [
    'StoryWeaver中文分级读物（50篇）.txt',   # CC-BY 4.0, Pratham Books / StoryWeaver
    '伊索寓言（林纾原本·简体）.txt',          # 1902 年译本，公有领域
    '儿童童话故事集（Cloze-RC·人工卷）.txt',   # CC-BY-SA 4.0
    '儿童童话故事集（Cloze-RC·网络卷）.txt',   # CC-BY-SA 4.0
]

html = read(P('src', 'index.html'))
css  = read(P('src', 'style.css'))
js   = read(P('src', 'app.js'))
data = json.load(open(P('assets', 'data', 'stories.json'), encoding='utf-8'))

vendor = P('assets', 'vendor')
pyjs = read(os.path.join(vendor, 'pinyin-pro.min.js')) if os.path.exists(os.path.join(vendor, 'pinyin-pro.min.js')) else ''
fsrsjs = read(os.path.join(vendor, 'ts-fsrs.umd.js')) if os.path.exists(os.path.join(vendor, 'ts-fsrs.umd.js')) else ''

books = []
for f in ALLOW_BOOKS:
    p = P('books', f)
    if not os.path.exists(p):
        print('!! 白名单里的书不存在:', f); continue
    books.append({'title': f[:-4], 'source': '', 'raw': read(p)})
print('书库: %d 本内置 (%s)' % (len(books), ', '.join(b['title'] for b in books)))
if len(books) != len(ALLOW_BOOKS):
    print('!! 白名单 %d 本，实际打包 %d 本' % (len(ALLOW_BOOKS), len(books)))

data_js = json.dumps({'stories': data.get('stories', []), 'books': books}, ensure_ascii=False, separators=(',', ':'))
out = html.replace('/*__CSS__*/', css).replace('/*__DATA__*/', data_js).replace('/*__JS__*/', js).replace('/*__PINYIN__*/', pyjs).replace('/*__FSRS__*/', fsrsjs)
dst = P('dist', 'sh-detective.html')
os.makedirs(os.path.dirname(dst), exist_ok=True)
open(dst, 'w', encoding='utf-8').write(out)

stories = data.get('stories', [])
qbad = [s['id'] for s in stories if len(s.get('questions', [])) < 3]
tbad = [s['id'] for s in stories if len(s.get('tips', [])) < 1]
ext = re.findall(r'(?:src|href)\s*=\s*["\'](http[^"\']+)', out)
lookbehind = '?<=' in js
hidden_dis = js.count('disabled style="display:none"')
enablers = js.count('.disabled=false')
print('按钮解锁守恒: 隐藏禁用按钮 %d 个 / 解锁语句 %d 处 %s' % (hidden_dis, enablers, '✓' if hidden_dis <= enablers else '✗ 不守恒!'))
print('=== %s 构建报告 ===' % os.path.basename(dst))
print('大小: %.1f KB' % (os.path.getsize(dst) / 1024))
print('内置故事: %d 篇 | 题目不足3题: %s | 无宝藏参考: %s' % (len(stories), qbad or '无', tbad or '无'))
print('后行断言(旧iPad不兼容): %s | 外部引用: %s' % ('有!!' if lookbehind else '无', ext or '无(完全离线)'))
r = subprocess.run(['node', P('tools', 'smoke_page.js'), dst], capture_output=True, text=True)
print((r.stdout or r.stderr).strip())
ok = (r.returncode == 0 and not qbad and not tbad and not ext and not lookbehind
      and hidden_dis <= enablers and len(books) == len(ALLOW_BOOKS))
sys.exit(0 if ok else 1)
