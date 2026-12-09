#!/usr/bin/env python3
"""Regenerate docs/index.html from the maintained Markdown documents.

Uses only the Python standard library. Run: python scripts/build-docs.py
"""
import html
import re
from pathlib import Path

DOCS = Path(__file__).resolve().parents[1] / 'docs'
page_order=['README.md','项目总览.md','业务流程与模型.md','架构与代码导览.md','数据库设计.md','字段字典.md','接口设计.md','部署运行.md','完成情况与验证.md','界面与交互.md','课程与答辩.md','资料维护与版本裁决.md']
texts={name:(DOCS/name).read_text(encoding='utf-8') for name in page_order}
ids={name:'p'+str(i) for i,name in enumerate(page_order)}

def inline(text):
    protected=[]
    def protect(value):
        protected.append(value)
        return '\x00'+str(len(protected)-1)+'\x00'
    text=re.sub(r'`([^`]+)`',lambda m:protect('<code>'+html.escape(m.group(1))+'</code>'),text)
    text=html.escape(text,quote=False)
    def href(raw):
        raw=html.unescape(raw)
        name=raw.split('#')[0]
        return '#'+ids[name] if name in ids else raw
    text=re.sub(r'!\[([^\]]*)\]\(([^)]+)\)',lambda m:protect('<a href="'+html.escape(href(m.group(2)),quote=True)+'"><img loading="lazy" src="'+html.escape(href(m.group(2)),quote=True)+'" alt="'+m.group(1)+'"></a>'),text)
    text=re.sub(r'\[([^\]]+)\]\(([^)]+)\)',lambda m:'<a href="'+html.escape(href(m.group(2)),quote=True)+'">'+m.group(1)+'</a>',text)
    text=re.sub(r'\*\*(.+?)\*\*',r'<strong>\1</strong>',text)
    text=re.sub(r'\x00(\d+)\x00',lambda m:protected[int(m.group(1))],text)
    return text

def cells(line):
    values=[];buff='';inside=False
    for ch in line.strip().strip('|'):
        if ch=='`':inside=not inside
        if ch=='|' and not inside:values.append(buff.strip());buff=''
        else:buff+=ch
    values.append(buff.strip())
    return values

def render(md):
    lines=md.splitlines();out=[];i=0
    while i<len(lines):
        line=lines[i]
        if not line.strip():i+=1;continue
        if line.startswith('```'):
            lang=line[3:].strip();i+=1;body=[]
            while i<len(lines) and not lines[i].startswith('```'):body.append(lines[i]);i+=1
            code='<pre><code>'+html.escape('\n'.join(body))+'</code></pre>'
            out.append('<details class="model-source"><summary>查看可编辑 Mermaid 模型</summary>'+code+'</details>' if lang=='mermaid' else code)
            i+=1;continue
        hm=re.match(r'^(#{1,6})\s+(.*)',line)
        if hm:
            level=min(6,len(hm.group(1))+1)
            out.append(f'<h{level}>'+inline(hm.group(2))+f'</h{level}>');i+=1;continue
        if line.startswith('|') and i+1<len(lines) and re.match(r'^\|[\s:|\-]+\|$',lines[i+1]):
            header=cells(line);i+=2;rows=[]
            while i<len(lines) and lines[i].startswith('|'):
                rows.append(cells(lines[i]));i+=1
            out.append('<div class="table-scroll"><table><thead><tr>'+''.join('<th>'+inline(c)+'</th>' for c in header)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+inline(c)+'</td>' for c in row)+'</tr>' for row in rows)+'</tbody></table></div>');continue
        lm=re.match(r'^(?:[-*]|\d+\.)\s+(.*)',line)
        if lm:
            ordered=bool(re.match(r'^\d+\.',line));tag='ol' if ordered else 'ul';items=[]
            while i<len(lines):
                m=re.match(r'^(?:[-*]|\d+\.)\s+(.*)',lines[i])
                if not m:break
                items.append('<li>'+inline(m.group(1))+'</li>');i+=1
            out.append(f'<{tag}>'+''.join(items)+f'</{tag}>');continue
        para=[line];i+=1
        while i<len(lines) and lines[i].strip() and not re.match(r'^(#|```|\||[-*] |\d+\. )',lines[i]):
            para.append(lines[i]);i+=1
        out.append('<p>'+inline(' '.join(para))+'</p>')
    return '\n'.join(out)

titles={name:texts[name].splitlines()[0].lstrip('# ') for name in page_order}
nav=''.join(f'<a href="#{ids[name]}"><span>{i+1:02d}</span>{html.escape(titles[name].replace("循物", "",1))}</a>' for i,name in enumerate(page_order))
sections=''.join(f'<article id="{ids[name]}" data-title="{html.escape(titles[name],quote=True)}"><div class="article-tools"><a href="{html.escape(name,quote=True)}">打开 Markdown 原文</a></div>{render(texts[name])}</article>' for name in page_order)
template='''<!doctype html>
<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>循物项目资料库</title>
<style>
:root{font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif;color:#24372e;background:#f5f6f2;font-size:15px;line-height:1.85;--green:#174b3b;--line:#dce4dc}*{box-sizing:border-box}body{margin:0}a{color:var(--green);text-underline-offset:3px}header{background:var(--green);color:#fff;padding:36px 5vw 28px}header h1{margin:0 0 6px;font-size:32px}header p{margin:4px 0;color:#dce9df}.stats{display:flex;gap:25px;margin-top:20px;flex-wrap:wrap}.stats b{font-size:25px}.stats span{font-size:13px;color:#dce9df}.layout{display:grid;grid-template-columns:260px minmax(0,1fr);gap:30px;max-width:1520px;margin:auto;padding:24px 4vw 80px}aside{position:sticky;top:20px;align-self:start;max-height:94vh;overflow:auto}aside details>summary{font-weight:700;cursor:pointer;margin-bottom:14px}nav a{display:block;text-decoration:none;padding:6px 8px;border-radius:5px;line-height:1.65}nav a:hover{background:#e5ece3}nav span{font-variant-numeric:tabular-nums;color:#6f8376;margin-right:10px;font-size:12px}.search{margin:0 0 14px}label{display:block;font-size:13px;font-weight:700}input{width:100%;padding:10px 12px;border:1px solid #91a795;border-radius:7px;background:white;color:#20372b;font:inherit}input:focus{outline:2px solid #174b3b;outline-offset:2px}#search-status{font-size:12px;min-height:22px;margin:5px 0 0;color:#5b6f61}main{min-width:0}article{background:white;border:1px solid var(--line);border-radius:9px;padding:28px clamp(18px,3vw,45px);margin-bottom:26px;scroll-margin-top:20px}article[hidden]{display:none}.article-tools{display:flex;justify-content:flex-end;font-size:12px;color:#627465}h2{font-size:27px;line-height:1.5;margin:8px 0 20px;color:#143d2d}h3{font-size:21px;line-height:1.5;margin:30px 0 12px;color:#174b3b}h4{font-size:18px}p{margin:12px 0}li{margin:7px 0}code{font-family:Consolas,"Cascadia Code",monospace;font-size:.92em;background:#f0f3ed;padding:1px 4px;border-radius:3px;overflow-wrap:anywhere}pre{background:#f3f5f0;padding:16px;border-radius:7px;line-height:1.65;overflow:auto;font-size:13px}pre code{background:transparent;padding:0;white-space:pre;overflow-wrap:normal}.table-scroll{overflow-x:auto;margin:16px 0}table{border-collapse:collapse;width:100%;font-size:13.5px;line-height:1.75}th,td{border:1px solid var(--line);padding:10px 12px;text-align:left;vertical-align:top}th{background:#edf2e9;color:#173c2d;font-weight:700}tr:nth-child(even){background:#fafbf8}img{max-width:100%;max-height:580px;object-fit:contain;display:block;margin:20px auto;border:1px solid #e1e6de;border-radius:6px}.model-source{background:#f5f7f2;padding:12px 14px;margin:16px 0;border-radius:6px}.model-source summary{cursor:pointer;font-weight:600;font-size:13px}footer{padding:25px;text-align:center;color:#607060;font-size:12px}#empty{padding:40px;background:white;border-radius:9px}@media(max-width:900px){.layout{display:block;padding:18px 15px}aside{position:static;max-height:none;margin-bottom:20px}nav{display:grid;grid-template-columns:1fr 1fr}header{padding:28px 20px}header h1{font-size:27px}article{padding:22px 18px}h2{font-size:24px}h3{font-size:19px}.stats{gap:20px}table{font-size:13px}th,td{min-width:95px;padding:8px}nav a{font-size:13px}}@media print{header{background:white;color:#174b3b;padding:0}header p,.stats span{color:#526451}.layout{display:block;max-width:none;padding:0}aside,.article-tools,footer{display:none}article{border:0;padding:0;break-before:page}article:first-child{break-before:auto}.table-scroll{overflow:visible}pre{white-space:pre-wrap}img{max-height:600px}article[hidden]{display:block}}
</style></head><body>
<header><h1>循物项目资料库</h1><p>源码基线 4b45940 · 应用 4.1.0 · 统一整理与验收 2026-12-09</p><div class="stats"><div><b>39</b> <span>后端测试通过</span></div><div><b>5</b> <span>图片测试通过</span></div><div><b>22</b> <span>浏览器检查通过</span></div><div><b>8</b> <span>当前界面截图</span></div></div></header>
<div class="layout"><aside><div class="search"><label for="search">搜索资料全文</label><input id="search" type="search" placeholder="例如：退款、分类、CSRF" autocomplete="off"><p id="search-status" role="status">12 篇当前资料，可离线阅读</p></div><details open><summary>资料目录</summary><nav>__NAV__</nav></details></aside><main>__SECTIONS__<p id="empty" hidden>没有匹配资料。可尝试业务名称、字段名或接口路径。</p></main></div><footer>当前知识维护在 Markdown 原文中。修改原文后需同步生成此离线入口。</footer>
<script>
const input=document.querySelector('#search');const articles=[...document.querySelectorAll('article')];const text=articles.map(a=>a.textContent.toLocaleLowerCase());function filter(){const query=input.value.trim().toLocaleLowerCase();let count=0;articles.forEach((a,i)=>{a.hidden=query&&!text[i].includes(query);if(!a.hidden)count++});document.querySelector('#search-status').textContent=query?`找到 ${count} 篇包含“${input.value.trim()}”的资料`:'12 篇当前资料，可离线阅读';document.querySelector('#empty').hidden=count>0;}input.addEventListener('input',filter);input.addEventListener('keydown',e=>{if(e.key==='Escape'){input.value='';filter()}});document.querySelectorAll('a[href^="#p"]').forEach(a=>a.addEventListener('click',()=>{input.value='';filter()}));
</script></body></html>'''
(DOCS/'index.html').write_text(template.replace('__NAV__',nav).replace('__SECTIONS__',sections),encoding='utf-8')

print('Updated docs/index.html')
