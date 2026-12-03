import 'dotenv/config';
import { createServer } from 'node:http';
import {
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
  createHash,
} from 'node:crypto';
import { existsSync, readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { openDatabase } from './db/database.js';
import { migrateDatabase } from './db/migrate.js';
import { shopProducts, shopCategories } from '../src/shopData.js';

let db;


const DIST_DIR = resolve('dist');
const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function serveStatic(req, res, url) {
  if (!['GET', 'HEAD'].includes(req.method) || url.pathname.startsWith('/api/')) {
    return false;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return false;
  }

  if (pathname.startsWith('/uploads/products/')) {
    const filename=pathname.slice('/uploads/products/'.length);
    if(!/^[a-f0-9-]{36}\.(?:jpg|png|webp)$/.test(filename))return false;
    const uploadedPath=resolve('server/uploads/products',filename);
    if(!existsSync(uploadedPath)||!statSync(uploadedPath).isFile())return false;
    const content=readFileSync(uploadedPath),contentType=MIME_TYPES[extname(uploadedPath).toLowerCase()]||'application/octet-stream';
    res.writeHead(200,{'content-type':contentType,'content-length':content.length,'cache-control':'public, max-age=604800','x-content-type-options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:content);
    return true;
  }

  const requestedPath = resolve(DIST_DIR, pathname.replace(/^\/+/, ''));
  if (!requestedPath.startsWith(DIST_DIR + sep) && requestedPath !== DIST_DIR) {
    return false;
  }

  let filePath = requestedPath;
  if (existsSync(filePath) && statSync(filePath).isDirectory()) {
    filePath = resolve(filePath, 'index.html');
  }

  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    if (extname(pathname)) return false;
    filePath = resolve(DIST_DIR, 'index.html');
  }

  if (!existsSync(filePath) || !statSync(filePath).isFile()) return false;

  const content = readFileSync(filePath);
  const contentType = MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
  const isHtml = contentType.startsWith('text/html');

  res.writeHead(200, {
    'content-type': contentType,
    'content-length': content.length,
    'cache-control': isHtml ? 'no-cache' : 'public, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : content);
  return true;
}

const now = () => Date.now();

function asciiDigits(value) {
  return String(value || '').replace(/[۰-۹٠-٩]/g, digit =>
    String(
      digit.charCodeAt(0) -
      (digit >= '۰' && digit <= '۹' ? 1776 : 1632)
    )
  );
}


const safeEqual = (a, b) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);

  return left.length === right.length && timingSafeEqual(left, right);
};

function normalizePhone(value) {
  const digits = asciiDigits(value)
    .replace(/[\s()-]/g, '')
    .replace(/^\+/, '');

  const local = digits.startsWith('0098')
    ? digits.slice(4)
    : digits.startsWith('98')
      ? digits.slice(2)
      : digits;

  const national = local.startsWith('0')
    ? local.slice(1)
    : local;

  return /^9\d{9}$/.test(national)
    ? `+98${national}`
    : null;
}

function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });

  res.end(JSON.stringify(data));
}

const MAX_REQUEST_BYTES = 1_100_000;

function readJson(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    function onData(chunk) {
      if (settled) return;

      totalBytes += chunk.length;

      if (totalBytes > MAX_REQUEST_BYTES) {
        settled = true;
        chunks.length = 0;

        req.removeListener('data', onData);
        req.resume();

        const error = new Error('request too large');
        error.statusCode = 413;
        reject(error);
        return;
      }

      chunks.push(chunk);
    }

    req.on('data', onData);

    req.on('end', () => {
      if (settled) return;

      settled = true;

      try {
        const body = Buffer.concat(chunks).toString('utf8');
        resolveBody(JSON.parse(body || '{}'));
      } catch {
        const error = new Error('invalid JSON');
        error.statusCode = 400;
        reject(error);
      }
    });

    req.on('error', error => {
      if (settled) return;

      settled = true;
      reject(error);
    });
  });
}

function cookieValue(req, key) {
  const cookie = req.headers.cookie
    ?.split(';')
    .map(item => item.trim())
    .find(item => item.startsWith(`${key}=`));

  return cookie
    ? decodeURIComponent(cookie.slice(key.length + 1))
    : '';
}

async function consultationThread(req) {
  const token = cookieValue(req, 'mh_consultation_thread');
  if (!token) return null;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  return (await db.prepare('SELECT id,name,phone,status FROM consultation_requests WHERE thread_token_hash=?').get(tokenHash)) || null;
}

function setConsultationThreadCookie(token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `mh_consultation_thread=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/api/consultations; Max-Age=7776000${secure}`;
}

async function sessionUser(req) {
  const token = cookieValue(req, 'mh_session');

  if (!token) return null;

  const digest = createHash('sha256')
    .update(token)
    .digest('hex');

  const session = (await db
    .prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .get(digest, now()));

  if (!session) return null;
  const user = await db.prepare(`
    SELECT id, phone, mother_name AS motherName, baby_name AS babyName, baby_birth AS babyBirth,
      username, password_hash AS passwordHash
    FROM users WHERE id = ?
  `).get(session.user_id);
  if (!user) return null;
  const accountComplete = Boolean(user.motherName && user.babyName && user.username && user.passwordHash);
  delete user.passwordHash;
  return { ...user, accountComplete };
}

async function createUserSession(userId) {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const stamp = now();
  const expiry = stamp + 30 * 24 * 60 * 60_000;
  await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(stamp);
  // The production database still has legacy session columns in addition to
  // user_id. Populate them explicitly so its NOT NULL constraints are met.
  await db.prepare(`INSERT INTO sessions(token_hash,role,conversation_id,expires_at,created_at,user_id)
    VALUES(?,?,?,?,?,?)`).run(tokenHash, 'visitor', null, expiry, stamp, userId);
  return token;
}

const passwordLoginAttempts = new Map();

function setSessionCookie(token) {
  const secure = process.env.NODE_ENV === 'production'
    ? '; Secure'
    : '';

  return `mh_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure}`;
}

function setAdminSessionCookie(token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `mh_admin_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure}`;
}

function clearAdminSessionCookie() {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `mh_admin_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`;
}

async function adminSession(req) {
  const token = cookieValue(req, 'mh_admin_session');
  if (!token) return null;
  const digest = createHash('sha256').update(token).digest('hex');
  const session = (await db.prepare(`
    SELECT s.id AS session_id, a.id, a.username, a.full_name
    FROM admin_sessions s
    JOIN admin_users a ON a.id = s.admin_id
    WHERE s.token_hash = ? AND s.revoked_at IS NULL
      AND s.expires_at > ? AND a.is_active = 1
  `).get(digest, new Date().toISOString()));
  return session || null;
}

async function writeAudit(req, actorId, action, resourceType = null, resourceId = null, metadata = null) {
  (await db.prepare(`
    INSERT INTO audit_logs(
      actor_type, actor_id, action, resource_type, resource_id,
      ip_address, user_agent, metadata_json
    ) VALUES('admin', ?, ?, ?, ?, ?, ?, ?)
  `).run(
    actorId, action, resourceType, resourceId,
    req.socket?.remoteAddress || null,
    String(req.headers['user-agent'] || '').slice(0, 500) || null,
    metadata ? JSON.stringify(metadata) : null
  ));
}

function adminPasswordMatches(password, stored) {
  const [salt, expected] = String(stored || '').split(':');
  if (!salt || !expected) return false;
  const actual = scryptSync(password, salt, 64).toString('hex');
  return safeEqual(actual, expected);
}

function hashAdminPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

function validateArticle(body) {
  const title = String(body.title || '').trim().slice(0, 180);
  const slug = String(body.slug || '').trim().toLowerCase();
  const content = String(body.content || '').trim();
  if (title.length < 3 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || content.length < 20) return null;
  const keywords = Array.isArray(body.keywords) ? body.keywords.map(x => String(x).trim()).filter(Boolean).slice(0, 40) : [];
  return {
    title, slug, content: content.slice(0, 500000),
    excerpt: String(body.excerpt || '').trim().slice(0, 500),
    category: String(body.category || 'تغذیه کودک').trim().slice(0, 80),
    metaTitle: String(body.metaTitle || title).trim().slice(0, 180),
    metaDescription: String(body.metaDescription || body.excerpt || '').trim().slice(0, 320),
    keywords, authorName: String(body.authorName || '').trim().slice(0, 100),
    reviewerName: String(body.reviewerName || '').trim().slice(0, 100),
    sourceNotes: String(body.sourceNotes || '').trim().slice(0, 2000),
    status: body.status === 'published' ? 'published' : 'draft'
  };
}

function validateStoreProduct(body) {
  const slug=String(body.slug||'').trim().toLowerCase();
  const name=String(body.name||'').trim().slice(0,180);
  const category=String(body.category||'').trim().slice(0,80);
  const summary=String(body.summary||'').trim().slice(0,1200);
  const imageUrl=String(body.imageUrl||'').trim().slice(0,1000);
  const priceRial=Number(body.priceRial);
  const stock=Number(body.stock);
  let validImage=!imageUrl;
  if(imageUrl.startsWith('/')&&!imageUrl.startsWith('//'))validImage=/^\/(?:uploads|assets|images)\/[a-zA-Z0-9_./-]+$/.test(imageUrl);
  else if(imageUrl){try{validImage=new URL(imageUrl).protocol==='https:'}catch{validImage=false}}
  if(name.length<2||! /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||!shopCategories.some(item=>item.id===category)||!Number.isSafeInteger(priceRial)||priceRial<0||priceRial>10_000_000_000||!Number.isInteger(stock)||stock<0||stock>1_000_000||!validImage)return null;
  const payload=body.payload&&typeof body.payload==='object'&&!Array.isArray(body.payload)?body.payload:{};
  if(JSON.stringify(payload).length>300_000)return null;
  return {slug,name,category,summary,imageUrl,priceRial,stock,status:body.status==='published'?'published':'draft',payload};
}

const consultationAttemptTimes = new Map();
const consultationMessageTimes = new Map();

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'POST' && [
    '/api/auth/request-otp',
    '/api/auth/verify-otp',
    '/api/admin/auth/verify-otp',
  ].includes(url.pathname)) {
    return sendJson(res, 410, { error: 'ورود پیامکی غیرفعال است؛ با نام کاربری و رمز عبور وارد شو.' });
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(res, 200, { ok: true });
  }

  try {
    if (req.method === 'GET' && url.pathname === '/api/consultations/messages') {
      const thread = await consultationThread(req);
      if (!thread) return sendJson(res, 200, { hasThread: false, messages: [] });
      const messages = (await db.prepare(`SELECT sender,message,created_at AS createdAt FROM consultation_messages WHERE request_id=? ORDER BY created_at,id`).all(thread.id));
      return sendJson(res, 200, { hasThread: true, status: thread.status, messages });
    }
    if (req.method === 'POST' && url.pathname === '/api/consultations/messages') {
      const thread = await consultationThread(req);
      if (!thread) return sendJson(res, 401, { error: 'گفت‌وگوی فعالی پیدا نشد. از دکمهٔ مشاوره یک درخواست تازه بفرست.' });
      const stamp = now();
      const recent = (consultationMessageTimes.get(thread.id) || []).filter(time => time > stamp - 10 * 60_000);
      if (recent.length >= 25) return sendJson(res, 429, { error: 'پیام‌های زیادی فرستاده‌ای؛ کمی بعد دوباره تلاش کن.' });
      recent.push(stamp); consultationMessageTimes.set(thread.id, recent);
      const message = String((await readJson(req)).message || '').trim().slice(0, 3000);
      if (message.length < 2) return sendJson(res, 400, { error: 'متن پیام را بنویس.' });
      const createdAt = new Date(stamp).toISOString();
      (await db.prepare('INSERT INTO consultation_messages(request_id,sender,message,created_at) VALUES(?,?,?,?)').run(thread.id, 'parent', message, createdAt));
      (await db.prepare("UPDATE consultation_requests SET status='new',updated_at=? WHERE id=?").run(createdAt, thread.id));
      return sendJson(res, 201, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/consultations') {
      const body = await readJson(req);
      if (String(body.website || '').trim()) return sendJson(res, 201, { ok: true });
      const ip = String(req.socket?.remoteAddress || 'unknown');
      const stamp = now();
      const attempts = (consultationAttemptTimes.get(ip) || []).filter(time => time > stamp - 60 * 60_000);
      if (attempts.length >= 5) return sendJson(res, 429, { error: 'تعداد درخواست‌ها زیاد است؛ کمی بعد دوباره تلاش کن.' });
      attempts.push(stamp); consultationAttemptTimes.set(ip, attempts);
      if (consultationAttemptTimes.size > 2000) {
        for (const [key, times] of consultationAttemptTimes) if (!times.some(time => time > stamp - 60 * 60_000)) consultationAttemptTimes.delete(key);
      }
      const name = String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
      const phone = normalizePhone(body.phone);
      const topic = String(body.topic || '');
      const message = String(body.message || '').trim().slice(0, 3000);
      if (name.length < 2 || !phone || !['family-health','child-growth','mehrana','other'].includes(topic) || message.length < 10 || body.consent !== true) {
        return sendJson(res, 400, { error: 'نام، شماره همراه معتبر، موضوع و متن سؤال را بررسی کن و رضایت استفاده از شماره را تأیید کن.' });
      }
      const createdAt = new Date().toISOString();
      const token = randomBytes(32).toString('hex');
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const requestId = await db.transaction(async tx => {
        const result = await tx.prepare(`INSERT INTO consultation_requests(name,phone,topic,message,status,created_at,updated_at,thread_token_hash) VALUES(?,?,?,?, 'new', ?, ?, ?)`).run(name, phone, topic, message, createdAt, createdAt, tokenHash);
        const id = Number(result.lastInsertRowid);
        await tx.prepare('INSERT INTO consultation_messages(request_id,sender,message,created_at) VALUES(?,?,?,?)').run(id, 'parent', message, createdAt);
        return id;
      });
      return sendJson(res, 201, { ok: true, id: requestId }, { 'set-cookie': setConsultationThreadCookie(token) });
    }
    const contentTypes = ['food','breastfeeding','activity','milestone','sleep_guide','reminder'];
    if (req.method === 'GET' && url.pathname === '/api/content') {
      const type = url.searchParams.get('type') || '';
      if (!contentTypes.includes(type)) return sendJson(res, 400, { error: 'نوع محتوا معتبر نیست.' });
      const items = (await db.prepare(`SELECT id,content_type AS type,title,slug,summary,category,min_age_months AS minAgeMonths,max_age_months AS maxAgeMonths,tags_json AS tagsJson,author_name AS authorName,reviewer_name AS reviewerName,source_title AS sourceTitle,source_pages AS sourcePages,reviewed_at AS reviewedAt,sort_order AS sortOrder,published_at AS publishedAt FROM feature_content WHERE content_type=? AND status='published' ORDER BY sort_order, min_age_months, title`).all(type));
      return sendJson(res, 200, { items: items.map(x => ({...x,tags:JSON.parse(x.tagsJson||'[]')})) }, { 'cache-control': 'public, max-age=60, s-maxage=300' });
    }
    const publicContentMatch = url.pathname.match(/^\/api\/content\/(food|breastfeeding|activity|milestone|sleep_guide|reminder)\/([a-z0-9-]+)$/);
    if (req.method === 'GET' && publicContentMatch) {
      const item = (await db.prepare(`SELECT id,content_type AS type,title,slug,summary,body,category,min_age_months AS minAgeMonths,max_age_months AS maxAgeMonths,tags_json AS tagsJson,author_name AS authorName,reviewer_name AS reviewerName,source_notes AS sourceNotes,source_title AS sourceTitle,source_pages AS sourcePages,reviewed_at AS reviewedAt,sort_order AS sortOrder,published_at AS publishedAt FROM feature_content WHERE content_type=? AND slug=? AND status='published'`).get(publicContentMatch[1], publicContentMatch[2]));
      return item ? sendJson(res, 200, { item: {...item,tags:JSON.parse(item.tagsJson||'[]')} }, { 'cache-control': 'public, max-age=60, s-maxage=300' }) : sendJson(res, 404, { error: 'محتوا پیدا نشد.' });
    }
    if (req.method === 'GET' && url.pathname === '/api/articles') {
      const articles = (await db.prepare(`SELECT title,slug,excerpt,category,meta_title AS metaTitle,meta_description AS metaDescription,author_name AS authorName,reviewer_name AS reviewerName,published_at AS publishedAt
        FROM articles WHERE status='published' ORDER BY published_at DESC`).all());
      return sendJson(res, 200, { articles }, { 'cache-control': 'public, max-age=60, s-maxage=300' });
    }
    const publicArticleMatch = url.pathname.match(/^\/api\/articles\/([a-z0-9-]+)$/);
    if (req.method === 'GET' && publicArticleMatch) {
      const article = (await db.prepare(`SELECT title,slug,excerpt,content,category,meta_title AS metaTitle,meta_description AS metaDescription,author_name AS authorName,reviewer_name AS reviewerName,source_notes AS sourceNotes,published_at AS publishedAt
        FROM articles WHERE slug=? AND status='published'`).get(publicArticleMatch[1]));
      return article ? sendJson(res, 200, { article }, { 'cache-control': 'public, max-age=60, s-maxage=300' }) : sendJson(res, 404, { error: 'مقاله پیدا نشد.' });
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/auth/login') {
      const body = await readJson(req);
      const username = String(body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!/^[a-zA-Z0-9_.-]{3,50}$/.test(username) || password.length < 1 || password.length > 200) {
        return sendJson(res, 400, { error: 'نام کاربری یا رمز عبور معتبر نیست.' });
      }

      const stamp = now();
      // Store login-attempt timestamps in epoch seconds. PostgreSQL INTEGER is
      // 32-bit, so inserting Date.now() (milliseconds) overflows it.
      const attemptStamp = Math.floor(stamp / 1000);
      (await db.prepare('DELETE FROM admin_login_attempts WHERE attempted_at < ?').run(attemptStamp - 24 * 60 * 60));
      const recentFailures = (await db.prepare(`
        SELECT COUNT(*) AS count FROM admin_login_attempts
        WHERE username = ? AND succeeded = 0 AND attempted_at > ?
      `).get(username, attemptStamp - 15 * 60)).count;
      if (recentFailures >= 5) {
        return sendJson(res, 429, { error: 'تلاش‌های ورود بیش از حد بوده است. ۱۵ دقیقه بعد دوباره تلاش کن.' });
      }

      const admin = (await db.prepare(`
        SELECT id, username, password_hash, full_name, phone, is_active, two_factor_enabled
        FROM admin_users WHERE username = ?
      `).get(username));
      const valid = Boolean(admin && admin.is_active === 1 && adminPasswordMatches(password, admin.password_hash));
      (await db.prepare('INSERT INTO admin_login_attempts(username, attempted_at, succeeded) VALUES(?,?,?)')
        .run(username, attemptStamp, valid ? 1 : 0));

      if (!valid) {
        if (admin) await writeAudit(req, admin.id, 'admin.login_failed', 'admin_user', String(admin.id));
        return sendJson(res, 401, { error: 'نام کاربری یا رمز عبور اشتباه است.' });
      }
      const stampDate = new Date(stamp);
      const token = randomBytes(32).toString('base64url');
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const expiresAt = new Date(stampDate.getTime() + 8 * 60 * 60_000).toISOString();
      await db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ? OR revoked_at IS NOT NULL').run(stampDate.toISOString());
      await db.prepare('INSERT INTO admin_sessions(admin_id,token_hash,expires_at,created_at) VALUES(?,?,?,?)').run(admin.id,tokenHash,expiresAt,stampDate.toISOString());
      await db.prepare('UPDATE admin_users SET last_login_at=?,updated_at=? WHERE id=?').run(stampDate.toISOString(),stampDate.toISOString(),admin.id);
      await writeAudit(req,admin.id,'admin.login_success','admin_user',String(admin.id));
      return sendJson(res,200,{ok:true,admin:{id:admin.id,username:admin.username,fullName:admin.full_name}},{'set-cookie':setAdminSessionCookie(token)});
    }

    if (req.method === 'GET' && url.pathname === '/api/admin/auth/me') {
      const admin = await adminSession(req);
      return admin
        ? sendJson(res, 200, { admin: { id: admin.id, username: admin.username, fullName: admin.full_name } })
        : sendJson(res, 401, { error: 'نشست مدیر معتبر نیست.' });
    }

    if (req.method === 'POST' && url.pathname === '/api/admin/auth/logout') {
      const token = cookieValue(req, 'mh_admin_session');
      const admin = await adminSession(req);
      if (token) {
        const digest = createHash('sha256').update(token).digest('hex');
        (await db.prepare('UPDATE admin_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL')
          .run(new Date().toISOString(), digest));
      }
      if (admin) await writeAudit(req, admin.id, 'admin.logout', 'admin_user', String(admin.id));
      return sendJson(res, 200, { ok: true }, { 'set-cookie': clearAdminSessionCookie() });
    }

    if (req.method === 'GET' && url.pathname === '/api/site-content') {
      const type=url.searchParams.get('type')||''; if(!['page','banner','menu','category','media'].includes(type)) return sendJson(res,400,{error:'نوع محتوا معتبر نیست.'});
      const rows=(await db.prepare(`SELECT id,title,slug,summary,body,payload_json AS payloadJson,sort_order AS sortOrder FROM site_content WHERE content_type=? AND status='published' ORDER BY sort_order,title`).all(type));
      return sendJson(res,200,{items:rows.map(x=>({...x,payload:JSON.parse(x.payloadJson||'{}')}))});
    }

    if (req.method === 'GET' && url.pathname === '/api/store/products') {
      const rows = await db.prepare(`SELECT id,slug,name,category,summary,image_url AS imageUrl,price_rial AS priceRial,stock,status,payload_json AS payloadJson FROM store_products WHERE status='published' ORDER BY name`).all();
      return sendJson(res, 200, { items: rows.map(row => ({ ...JSON.parse(row.payloadJson || '{}'), ...row, priceRial: Number(row.priceRial) })) });
    }

    if (req.method === 'POST' && url.pathname === '/api/store/orders') {
      const customer = await sessionUser(req);
      if (!customer) return sendJson(res, 401, { error: 'برای اینکه سفارش در فهرست شخصی‌ات ذخیره شود، اول وارد حساب مهرانا شو.' });
      const body = await readJson(req);
      const customerName = String(body.customerName || '').trim().slice(0, 100);
      const phone = normalizePhone(body.phone);
      const address = String(body.address || '').trim().slice(0, 1000);
      const notes = String(body.notes || '').trim().slice(0, 500);
      const requestedItems = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
      if (customerName.length < 2 || !phone || address.length < 10 || requestedItems.length < 1) return sendJson(res, 400, { error: 'نام، شماره همراه، نشانی کامل و دست‌کم یک کالا را وارد کن.' });
      const transfer = await db.prepare('SELECT bank_name AS bankName,card_number AS cardNumber,card_holder AS cardHolder,instructions FROM store_payment_settings WHERE id=1').get();
      if (!transfer?.cardNumber || !transfer?.cardHolder) return sendJson(res, 503, { error: 'ثبت کارت‌به‌کارت فروشگاه هنوز از پنل مدیریت تکمیل نشده است؛ بعداً دوباره تلاش کن.' });
      const orderItems = [];
      let subtotal = 0;
      for (const requested of requestedItems) {
        const slug = String(requested.slug || '');
        const quantity = Number(requested.quantity);
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) return sendJson(res, 400, { error: 'تعداد یا شناسهٔ یکی از کالاها معتبر نیست.' });
        const product = await db.prepare(`SELECT slug,name,image_url AS imageUrl,price_rial AS priceRial,stock FROM store_products WHERE slug=? AND status='published'`).get(slug);
        if (!product || Number(product.priceRial) < 1 || Number(product.stock) < quantity) return sendJson(res, 409, { error: 'یکی از کالاها قیمت یا موجودی قابل سفارش ندارد؛ سبد را تازه‌سازی کن.' });
        subtotal += Number(product.priceRial) * quantity;
        if (!Number.isSafeInteger(subtotal) || subtotal > 10_000_000_000_000) return sendJson(res, 400, { error: 'مبلغ سفارش از محدودهٔ مجاز بیشتر است.' });
        orderItems.push({ ...product, price: Number(product.priceRial), quantity });
      }
      const orderCode = `MH-${Date.now().toString(36).toUpperCase()}-${randomBytes(6).toString('hex').toUpperCase()}`;
      const stamp = new Date().toISOString();
      let orderId;
      try {
      orderId = await db.transaction(async tx => {
        for (const item of orderItems) {
          const reserved = await tx.prepare("UPDATE store_products SET stock=stock-?,updated_at=? WHERE slug=? AND status='published' AND stock>=? AND price_rial=?").run(item.quantity,stamp,item.slug,item.quantity,item.price);
          if (!reserved.changes) throw new Error('STORE_STOCK_CHANGED');
        }
        const created = await tx.prepare(`INSERT INTO store_orders(order_code,customer_name,phone,address,notes,subtotal_rial,status,user_id,created_at,updated_at) VALUES(?,?,?,?,?,?,'awaiting_payment',?,?,?)`).run(orderCode,customerName,phone,address,notes,subtotal,customer.id,stamp,stamp);
        for (const item of orderItems) await tx.prepare(`INSERT INTO store_order_items(order_id,product_slug,product_name,image_url,unit_price_rial,quantity) VALUES(?,?,?,?,?,?)`).run(created.lastInsertRowid,item.slug,item.name,item.imageUrl,item.price,item.quantity);
        return created.lastInsertRowid;
      });
      } catch (error) {
        if (error.message === 'STORE_STOCK_CHANGED') return sendJson(res,409,{error:'قیمت یا موجودی یکی از کالاها تغییر کرده؛ سبد را تازه‌سازی کن.'});
        throw error;
      }
      return sendJson(res, 201, { ok: true, orderId, orderCode, phone, status: 'awaiting_payment', subtotalRial: subtotal, paymentMethod: 'card_transfer', transferDetails: transfer || null, message: 'سفارش ثبت شد؛ مبلغ را کارت‌به‌کارت کن و شماره پیگیری را همین‌جا ثبت کن.' });
    }

    if (req.method === 'POST' && url.pathname === '/api/store/orders/transfer-confirmation') {
      const body = await readJson(req);
      const orderCode = String(body.orderCode || '').trim().slice(0, 60);
      const phone = normalizePhone(body.phone);
      const reference = String(body.reference || '').trim().slice(0, 80);
      if (!/^MH-[A-Z0-9-]{8,50}$/.test(orderCode) || !phone || reference.length < 4 || !/^[\p{L}\p{N}\s._/-]+$/u.test(reference)) {
        return sendJson(res, 400, { error: 'کد سفارش، شماره همراه یا شماره پیگیری را بررسی کن.' });
      }
      const updated = await db.prepare("UPDATE store_orders SET payment_reference=?,updated_at=? WHERE order_code=? AND phone=? AND status='awaiting_payment'").run(reference, new Date().toISOString(), orderCode, phone);
      if (!updated.changes) return sendJson(res, 404, { error: 'سفارش در انتظار پرداختی با این کد و شماره همراه پیدا نشد.' });
      return sendJson(res, 200, { ok: true, message: 'شماره پیگیری برای بررسی مدیر ثبت شد؛ وضعیت سفارش پس از تطبیق وجه به‌روزرسانی می‌شود.' });
    }

    if (req.method === 'POST' && url.pathname === '/api/store/orders/receipt') {
      const body = await readJson(req);
      const orderCode = String(body.orderCode || '').trim().slice(0, 60);
      const phone = normalizePhone(body.phone);
      const mimeType = String(body.mimeType || '');
      const data = String(body.data || '');
      const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mimeType];
      if (!/^MH-[A-Z0-9-]{8,50}$/.test(orderCode) || !phone || !extension || !data || data.length > 980_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return sendJson(res, 400, { error: 'کد سفارش، شماره همراه یا تصویر رسید معتبر نیست.' });
      const bytes = Buffer.from(data, 'base64');
      const valid = extension === 'jpg' ? bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff : extension === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : bytes.length > 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
      if (!valid || bytes.length > 720_000) return sendJson(res, 400, { error: 'رسید باید تصویر معتبر JPG، PNG یا WebP و حداکثر ۷۰۰ کیلوبایت باشد.' });
      const order = await db.prepare("SELECT id,receipt_path AS receiptPath FROM store_orders WHERE order_code=? AND phone=? AND status='awaiting_payment'").get(orderCode, phone);
      if (!order) return sendJson(res, 404, { error: 'سفارش در انتظار پرداختی با این کد و شماره همراه پیدا نشد.' });
      const filename = `${randomUUID()}.${extension}`;
      const directory = resolve('server/uploads/receipts');
      mkdirSync(directory, { recursive: true });
      writeFileSync(resolve(directory, filename), bytes, { flag: 'wx', mode: 0o640 });
      const stamp = new Date().toISOString();
      await db.prepare('UPDATE store_orders SET receipt_path=?,receipt_mime_type=?,receipt_uploaded_at=?,updated_at=? WHERE id=?').run(filename, mimeType, stamp, stamp, order.id);
      return sendJson(res, 201, { ok: true, message: 'تصویر رسید ثبت شد و برای بررسی به مدیر فروشگاه رسید.' });
    }

    if (req.method === 'POST' && url.pathname === '/api/store/orders/track') {
      const body = await readJson(req);
      const orderCode = String(body.orderCode || '').trim().slice(0, 60);
      const phone = normalizePhone(body.phone);
      if (!/^MH-[A-Z0-9-]{8,50}$/.test(orderCode) || !phone) return sendJson(res, 400, { error: 'کد سفارش و شماره همراه را بررسی کن.' });
      const order = await db.prepare('SELECT order_code AS orderCode,subtotal_rial AS subtotalRial,status,created_at AS createdAt,updated_at AS updatedAt FROM store_orders WHERE order_code=? AND phone=?').get(orderCode, phone);
      if (!order) return sendJson(res, 404, { error: 'سفارشی با این کد و شماره همراه پیدا نشد.' });
      return sendJson(res, 200, { order: { ...order, subtotalRial: Number(order.subtotalRial) } });
    }

    if (req.method === 'GET' && url.pathname === '/api/store/orders/my') {
      const customer = await sessionUser(req);
      if (!customer) return sendJson(res, 401, { error: 'برای دیدن سفارش‌ها وارد حساب مهرانا شو.' });
      const orders = await db.prepare(`SELECT id,order_code AS orderCode,subtotal_rial AS subtotalRial,status,payment_reference AS paymentReference,created_at AS createdAt,updated_at AS updatedAt FROM store_orders WHERE user_id=? ORDER BY created_at DESC LIMIT 100`).all(customer.id);
      const items = orders.length ? await db.prepare(`SELECT order_id AS orderId,product_name AS productName,quantity,unit_price_rial AS unitPriceRial FROM store_order_items WHERE order_id IN (${orders.map(() => '?').join(',')}) ORDER BY id`).all(...orders.map(order => order.id)) : [];
      return sendJson(res, 200, { items: orders.map(order => ({ ...order, subtotalRial: Number(order.subtotalRial), products: items.filter(item => item.orderId === order.id).map(item => ({ ...item, unitPriceRial: Number(item.unitPriceRial) })) })) });
    }

    if (url.pathname.startsWith('/api/admin/')) {
      const admin = await adminSession(req);
      if (!admin) return sendJson(res, 401, { error: 'برای دسترسی مدیر ابتدا وارد شو.' });
      if (req.method === 'GET' && url.pathname === '/api/admin/store/payment-settings') {
        const settings = await db.prepare('SELECT bank_name AS bankName,card_number AS cardNumber,card_holder AS cardHolder,instructions FROM store_payment_settings WHERE id=1').get();
        return sendJson(res, 200, { settings: settings || { bankName: '', cardNumber: '', cardHolder: '', instructions: '' } });
      }
      if (req.method === 'PUT' && url.pathname === '/api/admin/store/payment-settings') {
        const body = await readJson(req);
        const bankName = String(body.bankName || '').trim().slice(0, 80);
        const cardNumber = String(body.cardNumber || '').replace(/[\s-]/g, '');
        const cardHolder = String(body.cardHolder || '').trim().slice(0, 100);
        const instructions = String(body.instructions || '').trim().slice(0, 500);
        if (cardNumber && !/^\d{16}$/.test(cardNumber)) return sendJson(res, 400, { error: 'شماره کارت باید ۱۶ رقم باشد.' });
        if (cardNumber && cardHolder.length < 2) return sendJson(res, 400, { error: 'نام صاحب کارت را کامل وارد کن.' });
        await db.prepare(`INSERT INTO store_payment_settings(id,bank_name,card_number,card_holder,instructions,updated_at) VALUES(1,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET bank_name=excluded.bank_name,card_number=excluded.card_number,card_holder=excluded.card_holder,instructions=excluded.instructions,updated_at=excluded.updated_at`).run(bankName,cardNumber,cardHolder,instructions,new Date().toISOString());
        await writeAudit(req,admin.id,'admin.store_payment_settings_updated','store_payment_settings','1');
        return sendJson(res,200,{ok:true});
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/store/images') {
        const body=await readJson(req), mimeType=String(body.mimeType||''), data=String(body.data||'');
        const extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[mimeType];
        if(!extension||!data||data.length>980_000||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))return sendJson(res,400,{error:'عکس باید JPG، PNG یا WebP و حداکثر حدود ۷۰۰ کیلوبایت باشد.'});
        const bytes=Buffer.from(data,'base64');
        const valid=extension==='jpg'?bytes.length>3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff:extension==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes.length>12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
        if(!valid||bytes.length>720_000)return sendJson(res,400,{error:'ساختار عکس معتبر نیست یا حجم آن بیشتر از ۷۰۰ کیلوبایت است.'});
        const filename=`${randomUUID()}.${extension}`,directory=resolve('server/uploads/products');
        mkdirSync(directory,{recursive:true});writeFileSync(resolve(directory,filename),bytes,{flag:'wx',mode:0o640});
        await writeAudit(req,admin.id,'admin.store_product_image_uploaded','store_product_image',filename,{mimeType,bytes:bytes.length});
        return sendJson(res,201,{ok:true,imageUrl:`/uploads/products/${filename}`});
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/store/products') {
        const rows = await db.prepare(`SELECT id,slug,name,category,summary,image_url AS imageUrl,price_rial AS priceRial,stock,status,payload_json AS payloadJson,created_at AS createdAt,updated_at AS updatedAt FROM store_products ORDER BY updated_at DESC`).all();
        return sendJson(res, 200, { items: rows.map(row => ({ ...JSON.parse(row.payloadJson || '{}'), ...row, priceRial: Number(row.priceRial) })) });
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/store/products') {
        const body = await readJson(req);
        const product = validateStoreProduct(body);
        if (!product) return sendJson(res, 400, { error: 'عنوان، نشانی انگلیسی، قیمت، موجودی و پیوند تصویر را بررسی کن.' });
        const stamp = new Date().toISOString();
        try {
          const created = await db.prepare(`INSERT INTO store_products(slug,name,category,summary,image_url,price_rial,stock,status,payload_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(product.slug,product.name,product.category,product.summary,product.imageUrl,product.priceRial,product.stock,product.status,JSON.stringify(product.payload),stamp,stamp);
          await writeAudit(req,admin.id,'admin.store_product_created','store_product',String(created.lastInsertRowid),{status:product.status});
          return sendJson(res,201,{ok:true,id:Number(created.lastInsertRowid)});
        } catch(error) { if(String(error.message).includes('UNIQUE')) return sendJson(res,409,{error:'این نشانی محصول قبلاً ثبت شده است.'}); throw error; }
      }
      const storeProductMatch = url.pathname.match(/^\/api\/admin\/store\/products\/(\d+)$/);
      if (storeProductMatch && req.method === 'PUT') {
        const id=Number(storeProductMatch[1]), body=await readJson(req), product=validateStoreProduct(body);
        if(!product)return sendJson(res,400,{error:'عنوان، نشانی انگلیسی، قیمت، موجودی و پیوند تصویر را بررسی کن.'});
        const stamp=new Date().toISOString();
        try {
          const updated=await db.prepare(`UPDATE store_products SET slug=?,name=?,category=?,summary=?,image_url=?,price_rial=?,stock=?,status=?,payload_json=?,updated_at=? WHERE id=?`).run(product.slug,product.name,product.category,product.summary,product.imageUrl,product.priceRial,product.stock,product.status,JSON.stringify(product.payload),stamp,id);
          if(!updated.changes)return sendJson(res,404,{error:'محصول پیدا نشد.'});
          await writeAudit(req,admin.id,'admin.store_product_updated','store_product',String(id),{status:product.status});
          return sendJson(res,200,{ok:true});
        } catch(error) { if(String(error.message).includes('UNIQUE'))return sendJson(res,409,{error:'این نشانی محصول قبلاً ثبت شده است.'});throw error; }
      }
      if(storeProductMatch&&req.method==='DELETE'){
        const id=Number(storeProductMatch[1]);const deleted=await db.prepare('DELETE FROM store_products WHERE id=?').run(id);
        if(!deleted.changes)return sendJson(res,404,{error:'محصول پیدا نشد.'});
        await writeAudit(req,admin.id,'admin.store_product_deleted','store_product',String(id));
        return sendJson(res,200,{ok:true});
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/store/orders') {
        const orders=await db.prepare(`SELECT id,order_code AS orderCode,customer_name AS customerName,phone,address,notes,subtotal_rial AS subtotalRial,status,payment_provider AS paymentProvider,payment_reference AS paymentReference,receipt_path AS receiptPath,receipt_uploaded_at AS receiptUploadedAt,created_at AS createdAt,updated_at AS updatedAt FROM store_orders ORDER BY created_at DESC LIMIT 300`).all();
        const items=await db.prepare(`SELECT order_id AS orderId,product_slug AS productSlug,product_name AS productName,image_url AS imageUrl,unit_price_rial AS unitPriceRial,quantity FROM store_order_items ORDER BY id`).all();
        return sendJson(res,200,{items:orders.map(order=>({...order,hasReceipt:Boolean(order.receiptPath),receiptPath:undefined,subtotalRial:Number(order.subtotalRial),products:items.filter(item=>item.orderId===order.id).map(item=>({...item,unitPriceRial:Number(item.unitPriceRial)}))}))});
      }
      const storeReceiptMatch=url.pathname.match(/^\/api\/admin\/store\/orders\/(\d+)\/receipt$/);
      if(storeReceiptMatch&&req.method==='GET'){
        const order=await db.prepare('SELECT receipt_path AS receiptPath,receipt_mime_type AS receiptMimeType FROM store_orders WHERE id=?').get(Number(storeReceiptMatch[1]));
        if(!order?.receiptPath)return sendJson(res,404,{error:'برای این سفارش هنوز تصویری از رسید ثبت نشده است.'});
        const file=resolve('server/uploads/receipts',order.receiptPath);
        if(!existsSync(file))return sendJson(res,404,{error:'فایل رسید پیدا نشد.'});
        return sendJson(res,200,{mimeType:order.receiptMimeType,data:readFileSync(file).toString('base64')});
      }
      const storeOrderMatch=url.pathname.match(/^\/api\/admin\/store\/orders\/(\d+)$/);
      if(storeOrderMatch&&req.method==='PUT'){
        const id=Number(storeOrderMatch[1]),{status}=await readJson(req);
        if(!['awaiting_payment','paid','processing','shipped','completed','cancelled'].includes(status))return sendJson(res,400,{error:'وضعیت انتخاب‌شده معتبر نیست.'});
        const stamp=new Date().toISOString();
        const existing=await db.prepare('SELECT status FROM store_orders WHERE id=?').get(id);
        if(!existing)return sendJson(res,404,{error:'سفارش پیدا نشد.'});
        if(existing.status==='cancelled'&&status!=='cancelled')return sendJson(res,409,{error:'سفارش لغوشده را نمی‌توان دوباره فعال کرد؛ سفارش تازه ثبت شود.'});
        await db.transaction(async tx=>{
          if(status==='cancelled'&&existing.status!=='cancelled'){
            const items=await tx.prepare('SELECT product_slug AS slug,quantity FROM store_order_items WHERE order_id=?').all(id);
            for(const item of items)await tx.prepare('UPDATE store_products SET stock=stock+?,updated_at=? WHERE slug=?').run(item.quantity,stamp,item.slug);
          }
          await tx.prepare('UPDATE store_orders SET status=?,updated_at=? WHERE id=?').run(status,stamp,id);
        });
        await writeAudit(req,admin.id,'admin.store_order_status_updated','store_order',String(id),{status});
        return sendJson(res,200,{ok:true});
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/consultations') {
        const items = (await db.prepare(`SELECT id,name,phone,topic,message,status,created_at AS createdAt FROM consultation_requests ORDER BY CASE status WHEN 'new' THEN 0 ELSE 1 END, created_at DESC`).all());
        await writeAudit(req, admin.id, 'admin.consultations_listed', 'consultation_request');
        return sendJson(res, 200, { items });
      }
      const consultationMessagesMatch = url.pathname.match(/^\/api\/admin\/consultations\/(\d+)\/messages$/);
      if (consultationMessagesMatch && req.method === 'GET') {
        const id = Number(consultationMessagesMatch[1]);
        const exists = (await db.prepare('SELECT 1 FROM consultation_requests WHERE id=?').get(id));
        if (!exists) return sendJson(res, 404, { error: 'گفت‌وگو پیدا نشد.' });
        const messages = (await db.prepare(`SELECT sender,message,created_at AS createdAt FROM consultation_messages WHERE request_id=? ORDER BY created_at,id`).all(id));
        return sendJson(res, 200, { messages });
      }
      if (consultationMessagesMatch && req.method === 'POST') {
        const id = Number(consultationMessagesMatch[1]);
        const exists = (await db.prepare('SELECT 1 FROM consultation_requests WHERE id=?').get(id));
        if (!exists) return sendJson(res, 404, { error: 'گفت‌وگو پیدا نشد.' });
        const message = String((await readJson(req)).message || '').trim().slice(0, 3000);
        if (message.length < 2) return sendJson(res, 400, { error: 'متن پاسخ را بنویس.' });
        const createdAt = new Date().toISOString();
        (await db.prepare('INSERT INTO consultation_messages(request_id,sender,message,created_at) VALUES(?,?,?,?)').run(id, 'admin', message, createdAt));
        (await db.prepare("UPDATE consultation_requests SET status='answered',updated_at=? WHERE id=?").run(createdAt, id));
        await writeAudit(req, admin.id, 'admin.consultation_message_sent', 'consultation_request', String(id));
        return sendJson(res, 201, { ok: true });
      }
      const consultationMatch = url.pathname.match(/^\/api\/admin\/consultations\/(\d+)$/);
      if (consultationMatch && req.method === 'PUT') {
        const id = Number(consultationMatch[1]);
        const body = await readJson(req);
        if (!['new','answered'].includes(body.status)) return sendJson(res, 400, { error: 'وضعیت انتخاب‌شده معتبر نیست.' });
        const updatedAt = new Date().toISOString();
        const result = (await db.prepare('UPDATE consultation_requests SET status=?,updated_at=? WHERE id=?').run(body.status, updatedAt, id));
        if (!result.changes) return sendJson(res, 404, { error: 'درخواست پیدا نشد.' });
        await writeAudit(req, admin.id, 'admin.consultation_status_updated', 'consultation_request', String(id), { status: body.status });
        return sendJson(res, 200, { ok: true });
      }
      if (consultationMatch && req.method === 'DELETE') {
        const id = Number(consultationMatch[1]);
        const result = (await db.prepare('DELETE FROM consultation_requests WHERE id=?').run(id));
        if (!result.changes) return sendJson(res, 404, { error: 'درخواست پیدا نشد.' });
        await writeAudit(req, admin.id, 'admin.consultation_deleted', 'consultation_request', String(id));
        return sendJson(res, 200, { ok: true });
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/site-content') {
        const type = url.searchParams.get('type') || '';
        if (!['page','banner','menu','category','media'].includes(type)) return sendJson(res,400,{error:'نوع محتوا معتبر نیست.'});
        const rows = (await db.prepare(`SELECT id,content_type AS type,title,slug,summary,body,payload_json AS payloadJson,sort_order AS sortOrder,status,created_at AS createdAt,updated_at AS updatedAt FROM site_content WHERE content_type=? ORDER BY sort_order,updated_at DESC`).all(type));
        return sendJson(res,200,{items:rows.map(x=>({...x,payload:JSON.parse(x.payloadJson||'{}')}))});
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/site-content') {
        const b=await readJson(req), type=String(b.type||''), title=String(b.title||'').trim().slice(0,180), slug=String(b.slug||'').trim().toLowerCase();
        if(!['page','banner','menu','category','media'].includes(type)||title.length<2||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return sendJson(res,400,{error:'نوع، عنوان و نشانی انگلیسی را بررسی کن.'});
        const stamp=new Date().toISOString(), status=b.status==='published'?'published':'draft';
        try { const r=(await db.prepare(`INSERT INTO site_content(content_type,title,slug,summary,body,payload_json,sort_order,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`).run(type,title,slug,String(b.summary||'').slice(0,1000),String(b.body||'').slice(0,500000),JSON.stringify(b.payload&&typeof b.payload==='object'?b.payload:{}),Number.isInteger(Number(b.sortOrder))?Number(b.sortOrder):0,status,stamp,stamp)); await writeAudit(req,admin.id,'admin.site_content_created','site_content',String(r.lastInsertRowid),{type,status}); return sendJson(res,201,{ok:true,id:Number(r.lastInsertRowid)}); }
        catch(e){if(String(e.message).includes('UNIQUE'))return sendJson(res,409,{error:'این نشانی در این گروه قبلاً ثبت شده است.'});throw e;}
      }
      const siteContentMatch=url.pathname.match(/^\/api\/admin\/site-content\/(\d+)$/);
      if(siteContentMatch&&req.method==='PUT'){
        const id=Number(siteContentMatch[1]), b=await readJson(req), old=(await db.prepare('SELECT * FROM site_content WHERE id=?').get(id)); if(!old)return sendJson(res,404,{error:'محتوا پیدا نشد.'});
        const title=String(b.title||'').trim().slice(0,180),slug=String(b.slug||'').trim().toLowerCase(); if(title.length<2||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))return sendJson(res,400,{error:'عنوان و نشانی انگلیسی معتبر لازم است.'});
        const stamp=new Date().toISOString(),status=b.status==='published'?'published':'draft';
        try{(await db.prepare(`UPDATE site_content SET title=?,slug=?,summary=?,body=?,payload_json=?,sort_order=?,status=?,updated_at=? WHERE id=?`).run(title,slug,String(b.summary||'').slice(0,1000),String(b.body||'').slice(0,500000),JSON.stringify(b.payload&&typeof b.payload==='object'?b.payload:{}),Number.isInteger(Number(b.sortOrder))?Number(b.sortOrder):0,status,stamp,id));await writeAudit(req,admin.id,'admin.site_content_updated','site_content',String(id),{type:old.content_type,status});return sendJson(res,200,{ok:true});}
        catch(e){if(String(e.message).includes('UNIQUE'))return sendJson(res,409,{error:'این نشانی در این گروه قبلاً ثبت شده است.'});throw e;}
      }
      if(siteContentMatch&&req.method==='DELETE'){const id=Number(siteContentMatch[1]);const r=(await db.prepare('DELETE FROM site_content WHERE id=?').run(id));if(!r.changes)return sendJson(res,404,{error:'محتوا پیدا نشد.'});await writeAudit(req,admin.id,'admin.site_content_deleted','site_content',String(id));return sendJson(res,200,{ok:true});}
      if (req.method === 'GET' && url.pathname === '/api/admin/dashboard') {
        await writeAudit(req, admin.id, 'admin.dashboard_viewed', 'admin_dashboard');
        const motherCount = (await db.prepare('SELECT COUNT(*) AS count FROM users').get()).count;
        return sendJson(res, 200, { admin: { id: admin.id, username: admin.username, fullName: admin.full_name }, stats: { mothers: motherCount } });
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/content') {
        const type = url.searchParams.get('type') || '';
        if (!contentTypes.includes(type)) return sendJson(res, 400, { error: 'نوع محتوا معتبر نیست.' });
        const items = (await db.prepare(`SELECT id,content_type AS type,title,slug,summary,body,category,min_age_months AS minAgeMonths,max_age_months AS maxAgeMonths,tags_json AS tagsJson,author_name AS authorName,reviewer_name AS reviewerName,source_notes AS sourceNotes,source_title AS sourceTitle,source_pages AS sourcePages,reviewed_at AS reviewedAt,sort_order AS sortOrder,status,published_at AS publishedAt,created_at AS createdAt,updated_at AS updatedAt FROM feature_content WHERE content_type=? ORDER BY sort_order, updated_at DESC`).all(type));
        await writeAudit(req, admin.id, 'admin.feature_content_listed', 'feature_content', type);
        return sendJson(res, 200, { items: items.map(x => ({...x,tags:JSON.parse(x.tagsJson||'[]')})) });
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/content') {
        const body = await readJson(req); const type = String(body.type || '');
        const title = String(body.title || '').trim().slice(0,180); const slug = String(body.slug || '').trim().toLowerCase(); const contentBody = String(body.body || '').trim();
        const minAge = body.minAgeMonths === null || body.minAgeMonths === '' ? null : Number(body.minAgeMonths);
        const maxAge = body.maxAgeMonths === null || body.maxAgeMonths === '' ? null : Number(body.maxAgeMonths);
        if (!contentTypes.includes(type) || title.length < 3 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || contentBody.length < 20 || (minAge !== null && (!Number.isInteger(minAge)||minAge<0||minAge>60)) || (maxAge !== null && (!Number.isInteger(maxAge)||maxAge<0||maxAge>60)) || (minAge !== null && maxAge !== null && maxAge < minAge)) return sendJson(res,400,{error:'عنوان، نشانی، متن و بازه سنی را بررسی کن.'});
        const status = body.status === 'published' ? 'published' : 'draft'; const stamp = new Date().toISOString(); const tags = Array.isArray(body.tags) ? body.tags.map(x=>String(x).trim()).filter(Boolean).slice(0,40) : [];
        try { const result = (await db.prepare(`INSERT INTO feature_content(content_type,title,slug,summary,body,category,min_age_months,max_age_months,tags_json,author_name,reviewer_name,source_notes,source_title,source_pages,reviewed_at,sort_order,status,published_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(type,title,slug,String(body.summary||'').trim().slice(0,1000),contentBody.slice(0,500000),String(body.category||'').trim().slice(0,100),minAge,maxAge,JSON.stringify(tags),String(body.authorName||'').trim().slice(0,100),String(body.reviewerName||'').trim().slice(0,100),String(body.sourceNotes||'').trim().slice(0,5000),String(body.sourceTitle||'').trim().slice(0,250),String(body.sourcePages||'').trim().slice(0,100),String(body.reviewedAt||'').trim().slice(0,30),Number.isInteger(Number(body.sortOrder))?Number(body.sortOrder):0,status,status==='published'?stamp:null,stamp,stamp)); await writeAudit(req,admin.id,'admin.feature_content_created','feature_content',String(result.lastInsertRowid),{type,status}); return sendJson(res,201,{ok:true,id:Number(result.lastInsertRowid)}); }
        catch(error){if(String(error.message).includes('UNIQUE'))return sendJson(res,409,{error:'این نشانی در این بخش قبلاً استفاده شده است.'});throw error;}
      }
      const featureContentMatch = url.pathname.match(/^\/api\/admin\/content\/(\d+)$/);
      if (featureContentMatch && req.method === 'PUT') {
        const id=Number(featureContentMatch[1]); const body=await readJson(req); const existing=(await db.prepare('SELECT * FROM feature_content WHERE id=?').get(id)); if(!existing)return sendJson(res,404,{error:'محتوا پیدا نشد.'});
        const title=String(body.title||'').trim().slice(0,180); const slug=String(body.slug||'').trim().toLowerCase(); const contentBody=String(body.body||'').trim(); const minAge=body.minAgeMonths===null||body.minAgeMonths===''?null:Number(body.minAgeMonths); const maxAge=body.maxAgeMonths===null||body.maxAgeMonths===''?null:Number(body.maxAgeMonths);
        if(title.length<3||! /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||contentBody.length<20||(minAge!==null&&(!Number.isInteger(minAge)||minAge<0||minAge>60))||(maxAge!==null&&(!Number.isInteger(maxAge)||maxAge<0||maxAge>60))||(minAge!==null&&maxAge!==null&&maxAge<minAge))return sendJson(res,400,{error:'عنوان، نشانی، متن و بازه سنی را بررسی کن.'});
        const status=body.status==='published'?'published':'draft'; const stamp=new Date().toISOString(); const tags=Array.isArray(body.tags)?body.tags.map(x=>String(x).trim()).filter(Boolean).slice(0,40):[]; const publishedAt=status==='published'?(existing.published_at||stamp):null;
        try{(await db.prepare(`UPDATE feature_content SET title=?,slug=?,summary=?,body=?,category=?,min_age_months=?,max_age_months=?,tags_json=?,author_name=?,reviewer_name=?,source_notes=?,source_title=?,source_pages=?,reviewed_at=?,sort_order=?,status=?,published_at=?,updated_at=? WHERE id=?`).run(title,slug,String(body.summary||'').trim().slice(0,1000),contentBody.slice(0,500000),String(body.category||'').trim().slice(0,100),minAge,maxAge,JSON.stringify(tags),String(body.authorName||'').trim().slice(0,100),String(body.reviewerName||'').trim().slice(0,100),String(body.sourceNotes||'').trim().slice(0,5000),String(body.sourceTitle||'').trim().slice(0,250),String(body.sourcePages||'').trim().slice(0,100),String(body.reviewedAt||'').trim().slice(0,30),Number.isInteger(Number(body.sortOrder))?Number(body.sortOrder):0,status,publishedAt,stamp,id));await writeAudit(req,admin.id,'admin.feature_content_updated','feature_content',String(id),{type:existing.content_type,status});return sendJson(res,200,{ok:true});}
        catch(error){if(String(error.message).includes('UNIQUE'))return sendJson(res,409,{error:'این نشانی در این بخش قبلاً استفاده شده است.'});throw error;}
      }
      if (featureContentMatch && req.method === 'DELETE') { const id=Number(featureContentMatch[1]);const result=(await db.prepare('DELETE FROM feature_content WHERE id=?').run(id));if(!result.changes)return sendJson(res,404,{error:'محتوا پیدا نشد.'});await writeAudit(req,admin.id,'admin.feature_content_deleted','feature_content',String(id));return sendJson(res,200,{ok:true}); }
      if (req.method === 'GET' && url.pathname === '/api/admin/articles') {
        const articles = (await db.prepare(`SELECT id,title,slug,excerpt,content,category,meta_title AS metaTitle,
          meta_description AS metaDescription,keywords_json AS keywordsJson,author_name AS authorName,
          reviewer_name AS reviewerName,source_notes AS sourceNotes,status,published_at AS publishedAt,
          created_at AS createdAt,updated_at AS updatedAt FROM articles ORDER BY updated_at DESC`).all());
        await writeAudit(req, admin.id, 'admin.articles_listed', 'article');
        return sendJson(res, 200, { articles: articles.map(a => ({...a, keywords: JSON.parse(a.keywordsJson || '[]')})) });
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/articles') {
        const body = await readJson(req);
        const article = validateArticle(body);
        if (!article) return sendJson(res, 400, { error: 'عنوان، نشانی، و محتوای مقاله را بررسی کن.' });
        const stamp = new Date().toISOString();
        try {
          const result = (await db.prepare(`INSERT INTO articles(title,slug,excerpt,content,category,meta_title,meta_description,keywords_json,author_name,reviewer_name,source_notes,status,published_at,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(article.title,article.slug,article.excerpt,article.content,article.category,article.metaTitle,article.metaDescription,JSON.stringify(article.keywords),article.authorName,article.reviewerName,article.sourceNotes,article.status,article.status==='published'?stamp:null,stamp,stamp));
          await writeAudit(req, admin.id, 'admin.article_created', 'article', String(result.lastInsertRowid), {status:article.status});
          return sendJson(res, 201, { ok: true, id: Number(result.lastInsertRowid) });
        } catch (error) {
          if (String(error.message).includes('UNIQUE')) return sendJson(res, 409, { error: 'این نشانی قبلاً استفاده شده است.' });
          throw error;
        }
      }
      const articleMatch = url.pathname.match(/^\/api\/admin\/articles\/(\d+)$/);
      if (articleMatch && req.method === 'PUT') {
        const id = Number(articleMatch[1]);
        const body = await readJson(req);
        const article = validateArticle(body);
        if (!article) return sendJson(res, 400, { error: 'عنوان، نشانی، و محتوای مقاله را بررسی کن.' });
        const existing = (await db.prepare('SELECT id,status,published_at FROM articles WHERE id=?').get(id));
        if (!existing) return sendJson(res, 404, { error: 'مقاله پیدا نشد.' });
        const stamp = new Date().toISOString();
        const publishedAt = article.status === 'published' ? (existing.published_at || stamp) : null;
        try {
          (await db.prepare(`UPDATE articles SET title=?,slug=?,excerpt=?,content=?,category=?,meta_title=?,meta_description=?,keywords_json=?,author_name=?,reviewer_name=?,source_notes=?,status=?,published_at=?,updated_at=? WHERE id=?`)
            .run(article.title,article.slug,article.excerpt,article.content,article.category,article.metaTitle,article.metaDescription,JSON.stringify(article.keywords),article.authorName,article.reviewerName,article.sourceNotes,article.status,publishedAt,stamp,id));
          await writeAudit(req, admin.id, 'admin.article_updated', 'article', String(id), {status:article.status});
          return sendJson(res, 200, { ok: true });
        } catch (error) {
          if (String(error.message).includes('UNIQUE')) return sendJson(res, 409, { error: 'این نشانی قبلاً استفاده شده است.' });
          throw error;
        }
      }
      if (articleMatch && req.method === 'DELETE') {
        const id = Number(articleMatch[1]);
        const result = (await db.prepare('DELETE FROM articles WHERE id=?').run(id));
        if (!result.changes) return sendJson(res, 404, { error: 'مقاله پیدا نشد.' });
        await writeAudit(req, admin.id, 'admin.article_deleted', 'article', String(id));
        return sendJson(res, 200, { ok: true });
      }
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/register') {
      const body = await readJson(req);
      const username = String(body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      const motherName = String(body.motherName || '').trim().slice(0, 80);
      const babyName = String(body.babyName || '').trim().slice(0, 80);
      const babyBirth = String(body.babyBirth || '').trim();
      const phone = normalizePhone(body.phone);
      if (!/^[a-z0-9_.-]{3,30}$/.test(username) || password.length < 8 || password.length > 128 || motherName.length < 2 || !babyName || !phone || !/^\d{4}-\d{2}-\d{2}$/.test(babyBirth) || babyBirth > new Date().toISOString().slice(0,10)) return sendJson(res,400,{error:'اطلاعات ثبت‌نام را بررسی کن؛ نام کاربری، رمز، نام‌ها، شماره تماس و تاریخ تولد لازم‌اند.'});
      if (await db.prepare('SELECT id FROM users WHERE username=? OR phone=?').get(username,phone)) return sendJson(res,409,{error:'نام کاربری یا شماره تماس قبلاً برای حسابی ثبت شده است.'});
      const salt=randomBytes(16).toString('hex'),passwordHash=`${salt}:${scryptSync(password,salt,64).toString('hex')}`,id=randomUUID();
      await db.prepare('INSERT INTO users(id,phone,mother_name,baby_name,baby_birth,username,password_hash,created_at) VALUES(?,?,?,?,?,?,?,?)').run(id,phone,motherName,babyName,babyBirth,username,passwordHash,now());
      const token=await createUserSession(id),user={id,phone,motherName,babyName,babyBirth,username,accountComplete:true};
      return sendJson(res,201,{user},{'set-cookie':setSessionCookie(token)});
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/complete-profile') {
      const user = await sessionUser(req);
      if (!user) return sendJson(res, 401, { error: 'برای ادامه ابتدا شماره موبایل را تأیید کن.' });
      const body = await readJson(req);
      if (user.accountComplete) {
        const babyBirth = String(body.babyBirth || '').trim();
        if (user.babyBirth) return sendJson(res, 409, { error: 'تاریخ تولد کودک قبلاً ثبت شده است.' });
        if (!/^\d{4}-\d{2}-\d{2}$/.test(babyBirth) || babyBirth > new Date().toISOString().slice(0,10)) return sendJson(res, 400, { error: 'تاریخ تولد معتبر و مربوط به امروز یا گذشته را انتخاب کن.' });
        await db.prepare('UPDATE users SET baby_birth=? WHERE id=?').run(babyBirth, user.id);
        return sendJson(res, 200, { user: await sessionUser(req) });
      }
      const motherName = String(body.motherName || '').trim().slice(0, 80);
      const babyName = String(body.babyName || '').trim().slice(0, 80);
      const babyBirth = String(body.babyBirth || '').trim();
      const username = String(body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (motherName.length < 2 || babyName.length < 1) return sendJson(res, 400, { error: 'نام مادر و نام نوزاد را کامل وارد کن.' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(babyBirth) || babyBirth > new Date().toISOString().slice(0,10)) return sendJson(res, 400, { error: 'تاریخ تولد معتبر و مربوط به امروز یا گذشته را انتخاب کن.' });
      if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) return sendJson(res, 400, { error: 'نام کاربری باید ۳ تا ۳۰ حرف انگلیسی، عدد یا یکی از . _ - باشد.' });
      if (password.length < 8 || password.length > 128) return sendJson(res, 400, { error: 'رمز عبور باید دست‌کم ۸ نویسه داشته باشد.' });
      const existing = await db.prepare('SELECT id FROM users WHERE username = ?').get(username);
      if (existing) return sendJson(res, 409, { error: 'این نام کاربری قبلاً انتخاب شده؛ نام دیگری بنویس.' });
      const salt = randomBytes(16).toString('hex');
      const passwordHash = `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
      await db.prepare('UPDATE users SET mother_name=?, baby_name=?, baby_birth=?, username=?, password_hash=? WHERE id=?')
        .run(motherName, babyName, babyBirth, username, passwordHash, user.id);
      const updated = await sessionUser(req);
      return sendJson(res, 200, { user: updated });
    }

    if (req.method === 'POST' && url.pathname === '/api/auth/password-login') {
      const body = await readJson(req);
      const username = String(body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      const attemptKey = `${req.socket.remoteAddress || 'unknown'}:${username}`;
      const stamp = now();
      const attempts = (passwordLoginAttempts.get(attemptKey) || []).filter(time => stamp - time < 15 * 60_000);
      if (attempts.length >= 8) return sendJson(res, 429, { error: 'تلاش‌های زیادی انجام شده؛ ۱۵ دقیقه دیگر دوباره امتحان کن.' });
      attempts.push(stamp);
      passwordLoginAttempts.set(attemptKey, attempts);
      const user = /^[a-z0-9_.-]{3,30}$/.test(username)
        ? await db.prepare('SELECT id, phone, mother_name AS motherName, baby_name AS babyName, baby_birth AS babyBirth, username, password_hash AS passwordHash FROM users WHERE username=?').get(username)
        : null;
      const [salt, expected] = String(user?.passwordHash || '').split(':');
      const candidate = salt && expected && password.length <= 128 ? scryptSync(password, salt, 64).toString('hex') : '';
      if (!user || !candidate || !safeEqual(candidate, expected)) return sendJson(res, 401, { error: 'نام کاربری یا رمز عبور درست نیست.' });
      passwordLoginAttempts.delete(attemptKey);
      const token = await createUserSession(user.id);
      const responseUser = { id: user.id, phone: user.phone, motherName: user.motherName || '', babyName: user.babyName || '', babyBirth: user.babyBirth || '', username: user.username, accountComplete: Boolean(user.motherName && user.babyName && user.passwordHash) };
      return sendJson(res, 200, { user: responseUser }, { 'set-cookie': setSessionCookie(token) });
    }

    if (req.method === 'GET' && url.pathname === '/api/auth/me') {
      const user = await sessionUser(req);

      return user
        ? sendJson(res, 200, { user })
        : sendJson(res, 401, { error: 'وارد حساب نشدی.' });
    }

    if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
      const token = cookieValue(req, 'mh_session');

      if (token) {
        (await db.prepare('DELETE FROM sessions WHERE token_hash = ?')
          .run(createHash('sha256').update(token).digest('hex')));
      }

      return sendJson(
        res,
        200,
        { ok: true },
        {
          'set-cookie':
            'mh_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0',
        }
      );
    }

    if (
      url.pathname === '/api/account/data' &&
      ['GET', 'PUT'].includes(req.method)
    ) {
      const user = await sessionUser(req);

      if (!user) {
        return sendJson(res, 401, {
          error: 'برای ادامه وارد حساب شو.',
        });
      }

      if (req.method === 'GET') {
        const row = (await db
          .prepare('SELECT data_json FROM users WHERE id = ?')
          .get(user.id));

        let data = {};

        try {
          data = JSON.parse(row?.data_json || '{}');
        } catch {
          /* Return safe empty defaults. */
        }

        return sendJson(res, 200, { data });
      }

      const body = await readJson(req);
      const data = body.data;

      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        JSON.stringify(data).length > 1_000_000
      ) {
        return sendJson(res, 400, {
          error: 'اطلاعات ارسالی معتبر نیست یا بیش از حد بزرگ است.',
        });
      }

      (await db.prepare('UPDATE users SET data_json = ? WHERE id = ?')
        .run(JSON.stringify(data), user.id));

      return sendJson(res, 200, { ok: true });
    }

    if (serveStatic(req, res, url)) return;

    return sendJson(res, 404, {
      error: 'مسیر پیدا نشد.',
    });

  } catch (error) {
    console.error('API error:', error);

    const status = error.statusCode || 400;

    const message = status === 413
      ? 'حجم اطلاعات ارسالی بیش از حد مجاز است.'
      : 'در پردازش درخواست مشکلی پیش آمد.';

    return sendJson(res, status, { error: message });
  }
});

async function startServer() {
  db = await openDatabase();
  await migrateDatabase(db);
  const storeStamp=new Date().toISOString();
  for(const product of shopProducts){
    await db.prepare(`INSERT INTO store_products(slug,name,category,summary,image_url,price_rial,stock,status,payload_json,created_at,updated_at) VALUES(?,?,?,?,?,0,0,'published',?,?,?) ON CONFLICT(slug) DO NOTHING`).run(product.slug,product.name,product.category,product.summary,'',JSON.stringify(product),storeStamp,storeStamp);
  }

  const port = Number(process.env.PORT || process.env.API_PORT || 8787);
  const host = process.env.API_HOST || '0.0.0.0';
  server.listen(port, host, () => {
    console.info(`Mehrana server listening on ${host}:${port}`);
  });
}

startServer().catch(error => {
  console.error('Failed to start Mehrana server:', error);
  process.exit(1);
});
