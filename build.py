"""src/ 와 data/ 를 하나의 HTML 파일로 합칩니다.

  python3 build.py
    -> docs/index.html               브라우저에서 바로 여는 완성 페이지 (GitHub Pages용)
    -> dist/health-analyses.html     Claude 아티팩트처럼 <html>/<body> 없이 내용만 있는 파일
"""
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
CSV = os.path.join(ROOT, 'data', '학생건강검사_고1_전처리.csv')


def read(name):
    with open(os.path.join(SRC, name), encoding='utf-8') as f:
        return f.read()


def content():
    with open(CSV, encoding='utf-8-sig') as f:
        csv = f.read().replace('\r', '').strip()
    assert '<' not in csv, 'CSV 안에 < 문자가 있으면 <script> 안에 넣을 수 없어요'
    return ('<style>\n' + read('style.css') + '</style>\n'
            + read('body.html')
            + '\n<script type="application/json" id="meta">' + read('meta.json') + '</script>\n'
            + '<script type="text/csv" id="csv">\n' + csv + '\n</script>\n'
            + '<script>\n' + read('app.js') + '</script>\n')


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)
    print(os.path.relpath(path, ROOT), f'{len(text.encode()):,} bytes')


if __name__ == '__main__':
    head, body = read('head.html'), content()
    write(os.path.join(ROOT, 'dist', 'health-analyses.html'), head + body)
    page = ('<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
            + head + '</head>\n<body>\n' + body + '</body>\n</html>\n')
    write(os.path.join(ROOT, 'docs', 'index.html'), page)
