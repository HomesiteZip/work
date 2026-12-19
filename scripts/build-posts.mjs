// 게시물마다 검색엔진이 읽을 수 있는 정적 페이지(/work/xxxxxxxx/)와 sitemap.xml을 만듭니다.
// GitHub Actions에서 실행됩니다 (.github/workflows/pages.yml). 의존성 없음 (Node 20+).
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';

const SITE = 'https://st-zip.com';
const template = readFileSync('index.html', 'utf8');
const SUPABASE_URL = template.match(/const SUPABASE_URL\s*=\s*'([^']+)'/)[1];
const SUPABASE_ANON = template.match(/const SUPABASE_ANON\s*=\s*'([^']+)'/)[1];

const res = await fetch(`${SUPABASE_URL}/rest/v1/posts?select=*&order=sort_order.asc,created_at.desc`, {
  headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${SUPABASE_ANON}` },
});
if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
const posts = await res.json();

// 카테고리 → 한국어 검색어 (index.html의 CAT_KO와 같게 유지)
const CAT_KO = { GOODS: '굿즈(MD) 디자인', BRANDING: '브랜딩', POSTER: '포스터 디자인', EDITORIAL: '편집 디자인', ILLUSTRATION: '일러스트', WEB: '웹 디자인', SPACE: '공간 디자인', ORIGINAL: '자체 제작' };
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const linkify = (t) => t.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;">$1</a>');

// 영상 파일은 자동 재생·반복 video로 (index.html의 mediaTag와 같은 마크업)
const isVideo = (u) => /\.(mp4|webm|mov)(\?|#|$)/i.test(u || '');
const media = (u, a) => isVideo(u)
  ? `<video src="${esc(u)}" aria-label="${a}" autoplay muted loop playsinline preload="metadata"></video>`
  : `<img src="${esc(u)}" alt="${a}" loading="lazy">`;

// index.html의 buildDetailHTML과 같은 마크업 (화면이 바뀌어 보이지 않도록)
function detailHTML(p, cats, year) {
  const texts = p.description ? `<p class="detail-text">${linkify(esc(p.description).replace(/\n/g, '<br>'))}</p>` : '';
  const urls = p.images || [];
  const layout = (p.image_layout || []).length === urls.length ? p.image_layout : urls.map(() => 'single');
  const words = cats.map((c) => CAT_KO[c]).filter(Boolean).slice(0, 2).join(', ');
  const alt = (i) => esc(`${p.title}${words ? ' ' + words : ''} 이미지 ${i + 1}`);
  let imgs = '';
  for (let i = 0; i < urls.length; ) {
    if (layout[i] === 'pair' && i + 1 < urls.length) {
      imgs += `<div class="detail-image-pair"><figure class="detail-figure">${media(urls[i], alt(i))}</figure><figure class="detail-figure">${media(urls[i + 1], alt(i + 1))}</figure></div>`;
      i += 2;
    } else {
      imgs += `<figure class="detail-figure">${media(urls[i], alt(i))}</figure>`;
      i += 1;
    }
  }
  const tags = cats.map((c) => `<span class="cat-badge detail-cat-badge" data-category="${esc(c)}" data-go-category="${esc(c)}">${esc(c)}</span>`).join('');
  return `<div class="detail-left"><h1 class="detail-title">${esc(p.title)}</h1><div class="detail-meta"><div style="display: flex; gap: 6px; flex-wrap: wrap;">${tags}</div><span class="detail-date">${esc(year)}</span></div>${texts ? `<div class="detail-texts">${texts}</div>` : ''}</div><div class="detail-right"><div class="detail-images">${imgs}</div></div>`;
}

function summary(desc, title) {
  const body = String(desc || '').split('\n').map((l) => l.trim())
    .filter((l) => l && !/^(〰️|→|☑|☐|https?:)/.test(l)).join(' ');
  const s = (body || title).replace(/\s+/g, ' ');
  return s.length > 110 ? s.slice(0, 108) + '…' : s;
}

function setMeta(html, attr, key, value) {
  const re = new RegExp(`<meta ${attr}="${key}" content="[^"]*">`);
  const tag = `<meta ${attr}="${key}" content="${esc(value)}">`;
  return re.test(html) ? html.replace(re, tag) : html.replace('</head>', `${tag}\n</head>`);
}

rmSync('work', { recursive: true, force: true });
const urls = [{ loc: `${SITE}/`, lastmod: new Date().toISOString().slice(0, 10), priority: '1.0' }];

// 주소: /work/연도-영문주소/ (영문 주소가 없으면 /work/id앞8자리/)
const keyOf = (p) => (p.slug ? `${p.year || 'work'}-${p.slug}` : p.id.slice(0, 8));

for (const p of posts) {
  const id8 = p.id.slice(0, 8);
  const key = keyOf(p);
  const url = `${SITE}/work/${key}/`;
  const cats = (p.category || '').split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
  const year = p.year === 'before2017' ? 'Before 2017' : (p.year || '');
  const title = `${p.title} | 스집 S-ZIP`;
  const desc = summary(p.description, p.title);
  const image = (!isVideo(p.cover_image) && p.cover_image) || (p.images || []).find((u) => !isVideo(u)) || `${SITE}/img/link_thumb.jpg`;

  let html = template.replace('<head>', '<head>\n<base href="/">');
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = html.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`);
  html = setMeta(html, 'name', 'description', desc);
  html = setMeta(html, 'property', 'og:type', 'article');
  html = setMeta(html, 'property', 'og:title', title);
  html = setMeta(html, 'property', 'og:description', desc);
  html = setMeta(html, 'property', 'og:image', image);
  html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'name', 'twitter:title', title);
  html = setMeta(html, 'name', 'twitter:description', desc);
  html = setMeta(html, 'name', 'twitter:image', image);
  const ld = { '@context': 'https://schema.org', '@type': 'CreativeWork', name: p.title, url, image: (p.images || []).filter((u) => !isVideo(u)).length ? (p.images || []).filter((u) => !isVideo(u)) : [image],
    description: desc, genre: cats, dateCreated: /^\d{4}$/.test(p.year || '') ? p.year : undefined,
    creator: { '@type': 'Organization', name: '스집 (S-ZIP)', url: `${SITE}/` } };
  html = html.replace('</head>', `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n</head>`);
  // 처음부터 상세 화면이 보이도록 (자바스크립트 없이도 내용이 읽힘)
  html = html.replace('<div id="view-index" class="view-container active">', '<div id="view-index" class="view-container">');
  html = html.replace('<div id="view-detail" class="view-container">', '<div id="view-detail" class="view-container active">');
  html = html.replace('<div class="detail-content" id="detailContent"></div>', `<div class="detail-content" id="detailContent">${detailHTML(p, cats, year)}</div>`);

  mkdirSync(`work/${key}`, { recursive: true });
  writeFileSync(`work/${key}/index.html`, html);
  // 예전 주소(/work/id앞8자리/)로 들어오면 새 주소로 이동
  if (key !== id8) {
    mkdirSync(`work/${id8}`, { recursive: true });
    writeFileSync(`work/${id8}/index.html`, `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>${esc(title)}</title><link rel="canonical" href="${url}"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=/work/${key}/"><script>location.replace(${JSON.stringify(`/work/${key}/`)} + location.hash)</script></head><body><a href="${url}">${esc(title)}</a></body></html>`);
  }
  urls.push({ loc: url, lastmod: String(p.updated_at || p.created_at || '').slice(0, 10), priority: '0.8' });
}

// ABOUT · CONTACT 정적 페이지 (/about/, /contact/)
const PAGES = [
  { dir: 'about', view: 'view-about', title: 'ABOUT | 스집 S-ZIP',
    desc: '스집(S-ZIP) 소개와 작업 연혁. 공연·뮤지컬 굿즈(MD), 포스터, 일러스트, 편집·패키지 디자인을 기획부터 제작 감리, 납품까지 진행합니다.' },
  { dir: 'service', view: 'view-service', title: 'SERVICE · 굿즈(MD) 제작 안내 | 스집 S-ZIP',
    desc: '스집(S-ZIP) 작업 영역과 제작 안내. 공연·뮤지컬 굿즈(MD) 기획·디자인·제작, 포스터·홍보물, 일러스트, 편집·패키지 디자인과 품목별 제작 기간을 안내합니다.' },
  { dir: 'contact', view: 'view-contact', title: 'CONTACT · 작업 의뢰 | 스집 S-ZIP',
    desc: '스집(S-ZIP) 작업 의뢰 및 문의. 굿즈(MD) 제작, 포스터·그래픽 디자인, 일러스트 의뢰서를 남겨주시면 24시간 내로 회신드립니다.' },
];
for (const pg of PAGES) {
  const url = `${SITE}/${pg.dir}/`;
  let html = template.replace('<head>', '<head>\n<base href="/">');
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(pg.title)}</title>`);
  html = html.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`);
  html = setMeta(html, 'name', 'description', pg.desc);
  html = setMeta(html, 'property', 'og:title', pg.title);
  html = setMeta(html, 'property', 'og:description', pg.desc);
  html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'name', 'twitter:title', pg.title);
  html = setMeta(html, 'name', 'twitter:description', pg.desc);
  html = html.replace('<div id="view-index" class="view-container active">', '<div id="view-index" class="view-container">');
  html = html.replace(`<div id="${pg.view}" class="view-container">`, `<div id="${pg.view}" class="view-container active">`);
  rmSync(pg.dir, { recursive: true, force: true });
  mkdirSync(pg.dir, { recursive: true });
  writeFileSync(`${pg.dir}/index.html`, html);
  urls.splice(1, 0, { loc: url, lastmod: new Date().toISOString().slice(0, 10), priority: '0.9' });
}

// 없는 주소로 들어와도 사이트가 열리도록 (GitHub Pages는 404.html을 보여줌)
writeFileSync('404.html', template.replace('<head>', '<head>\n<base href="/">\n<meta name="robots" content="noindex">'));

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
  .map((u) => `  <url>\n    <loc>${u.loc}</loc>\n${u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : ''}    <priority>${u.priority}</priority>\n  </url>`)
  .join('\n')}\n</urlset>\n`;
writeFileSync('sitemap.xml', sitemap);
console.log(`게시물 페이지 ${posts.length}개, sitemap.xml 생성 완료`);
