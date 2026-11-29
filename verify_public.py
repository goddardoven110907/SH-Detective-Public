# -*- coding: utf-8 -*-
"""公开发布闸门：一条命令断言这个仓库可以公开。"""
import os, re, subprocess, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
ALLOW = {
    'StoryWeaver中文分级读物（50篇）.txt',
    '伊索寓言（林纾原本·简体）.txt',
    '儿童童话故事集（Cloze-RC·人工卷）.txt',
    '儿童童话故事集（Cloze-RC·网络卷）.txt',
}
BAD = ['小鲤鱼', '美国童话精选', '血字的研究', '中国古代寓言', '超星', '自采', '彼得兔', '出版前言']

res = []
def ok(name, ev): res.append(('PASS', name, ev))
def bad(name, ev): res.append(('FAIL', name, ev))

# 1 books/ 只有白名单 4 本
books = sorted(f for f in os.listdir(os.path.join(ROOT, 'books')) if f.endswith('.txt'))
ok('books 数量 = 4', '%d 本' % len(books)) if set(books) == ALLOW else bad('books 数量 = 4', '实际：%s' % books)

# 2 没有禁用词
hits = []
for f in books:
    head = open(os.path.join(ROOT, 'books', f), encoding='utf-8', errors='ignore').read(3000)
    for b in BAD:
        if b in f or b in head:
            hits.append((f, b))
ok('书目无版权/自采标记', '0 处') if not hits else bad('书目无版权/自采标记', str(hits[:4]))

# 3 目录里没有 downloads/tmp
extra = [d for d in ['downloads', 'tmp'] if os.path.isdir(os.path.join(ROOT, d))]
ok('无 downloads/tmp 抓取目录', '无') if not extra else bad('无 downloads/tmp 抓取目录', str(extra))

# 4 构建可过
p = subprocess.run([sys.executable, os.path.join(ROOT, 'build.py')], capture_output=True, text=True, cwd=ROOT)
out = (p.stdout or '') + (p.stderr or '')
if p.returncode == 0 and 'E2E' not in out:
    ok('build.py 构建+冒烟通过', out.strip().splitlines()[-1][:80])
else:
    bad('build.py 构建+冒烟通过', out.strip()[-300:])

# 5 dist 内打包的书 = 白名单（查完整书名，不查「小鲤鱼」这类正文里本来就会出现的词）
d = os.path.join(ROOT, 'dist', 'sh-detective.html')
EXCLUDED_TITLES = ['小鲤鱼跳龙门-clean', '美国童话精选-clean', '血字的研究·福尔摩斯-clean', '中国古代寓言-clean']
if os.path.exists(d):
    txt = open(d, encoding='utf-8', errors='ignore').read()
    miss = [t for t in ALLOW if (t[:-4] not in txt)]
    leaked = [t for t in EXCLUDED_TITLES if t in txt]
    if not miss and not leaked:
        ok('dist 内打包的书 = 白名单 4 本', '4 本齐全、0 本越界')
    else:
        bad('dist 内打包的书 = 白名单 4 本', '缺=%s 越界=%s' % (miss, leaked))
else:
    bad('dist 存在', '未生成')

# 6 无外部引用（离线）
if os.path.exists(d):
    txt = open(d, encoding='utf-8', errors='ignore').read()
    ext = re.findall(r'(?:src|href)\s*=\s*["\'](http[^"\']+)', txt)
    ok('产物零外部引用', '完全离线') if not ext else bad('产物零外部引用', str(ext[:3]))

for s, n, e in res:
    print('[%s] %s — %s' % (s, n, e))
fail = sum(1 for s, _, _ in res if s == 'FAIL')
print('\n汇总 PASS %d / FAIL %d' % (len(res) - fail, fail))
sys.exit(1 if fail else 0)
