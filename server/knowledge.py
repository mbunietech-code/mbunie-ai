"""What Mbunie AI learns from the internet: web search plus a growing knowledge base (SQLite FTS5).

The model's weights never change. Instead every page it reads is split into passages and stored here,
and the most relevant passages are given to the model with each question, with numbered sources.

Search sources (no API key needed): Wikipedia (English and Swahili) and Google News.
Optional: Brave Search API for the whole web (config "brave_api_key").
"""

import html
import ipaddress
import json
import re
import socket
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from collections import Counter

UA = "MbunieAI/1.0 (research assistant; https://mt.co.tz; support@mt.co.tz)"
STOPWORDS = set("""
a an and are as at be by can could did do does for from had has have how i in is it its me my of on or our please
should so tell than that the their them then there these they this to us was we were what when where which who why
will with would you your about explain give list show
na ya wa za la kwa ni je nini gani vipi kuhusu nieleze naomba tafadhali hii hiyo huu ule kama sana pia au lakini
current currently latest recent recently today now present new newest nowadays this year
sasa leo hivi karibuni mpya siku hizi mwaka huu nani wapi lini kwanini
upi ipi yupi kipi lipi zipi wepi wapi ngapi wangapi mingapi kiasi gani jinsi namna inaitwa anaitwa ilikuwa alikuwa
""".split())

# Swahili words translated for the English search (Swahili Wikipedia still gets the original words).
SW_EN = {"rais": "president", "waziri": "minister", "mkuu": "prime", "mji": "city", "jiji": "city", "nchi": "country",
         "historia": "history", "idadi": "population", "watu": "people", "bei": "price", "hali": "", "hewa": "weather",
         "mlima": "mount", "ziwa": "lake", "mto": "river", "bahari": "ocean", "chuo": "university", "kikuu": "",
         "uchaguzi": "election", "uchumi": "economy", "serikali": "government", "bunge": "parliament", "elimu": "education",
         "afya": "health", "ugonjwa": "disease", "dawa": "medicine", "kilimo": "agriculture", "biashara": "business",
         "benki": "bank", "fedha": "money", "shilingi": "shilling", "mpira": "football", "timu": "team", "mshindi": "winner",
         "muziki": "music", "msanii": "artist", "kampuni": "company", "teknolojia": "technology", "simu": "phone",
         "habari": "news", "vita": "war", "dini": "religion", "lugha": "language", "mwanzilishi": "founder",
         "afrika": "africa", "ulaya": "europe", "marekani": "united states", "uingereza": "united kingdom",
         "uchina": "china", "uhindi": "india", "misri": "egypt", "zaidi": "", "mrefu": "", "kubwa": "", "ndogo": "",
         "huduma": "services", "inatoa": "offer", "wanatoa": "offer", "mawasiliano": "contact", "anwani": "address",
         "ofisi": "office", "mahali": "location", "iko": "located", "bei": "price", "gharama": "cost", "mpango": "plan",
         "mipango": "plans", "kozi": "course", "masomo": "courses", "mafunzo": "training", "ufadhili": "scholarship",
         "kazi": "jobs", "wafanyakazi": "staff", "mmiliki": "owner", "mradi": "project", "miradi": "projects",
         "tovuti": "website", "kikoa": "domain", "darasa": "class", "madarasa": "classes", "utafiti": "research",
         "malipo": "payment", "kujiunga": "join", "jiunge": "join", "usajili": "registration", "akaunti": "account",
         "simu": "phone", "barua": "email", "pepe": "", "saa": "hours", "kufungua": "open", "zana": "tools"}
PHRASES = {"waziri mkuu": "prime minister", "mji mkuu": "capital", "chuo kikuu": "university", "hali ya hewa": "weather",
           "idadi ya watu": "population", "kombe la dunia": "world cup", "mrefu zaidi": "highest",
           "kubwa zaidi": "largest", "ndogo zaidi": "smallest", "maarufu zaidi": "most famous"}


def search_queries(question, always=False):
    """(english_query, swahili_query) for a question in English or Swahili. `always` translates Swahili words
    even when the question is not clearly Swahili (used for the knowledge base, where it costs nothing)."""
    words = keywords(question)
    if not (always or is_swahili(question)):
        return " ".join(words[:7]), ""
    text = " " + (question or "").lower() + " "
    for sw, en in PHRASES.items():
        text = text.replace(f" {sw} ", f" {en} ")
    en = [SW_EN.get(w, w) for w in keywords(text)]
    return " ".join(w for w in en if w)[:120], " ".join(words[:6])


def keywords(text, limit=8):
    words = re.findall(r"[\w'-]+", (text or "").lower())
    return [w for w in words if w not in STOPWORDS and len(w) > 1][:limit]


def is_swahili(text):
    sw = {"ni", "na", "ya", "wa", "za", "la", "cha", "kwa", "nini", "gani", "habari", "je", "kuhusu", "nieleze", "vipi",
          "sana", "hii", "zaidi", "upi", "ipi", "yupi", "nani", "wapi", "lini", "mji", "mkuu", "rais", "mlima", "mrefu",
          "kubwa", "ndogo", "watu", "nchi", "kwanini", "naomba", "tafadhali", "ngapi", "afrika", "historia", "eleza",
          "huduma", "inatoa", "mawasiliano", "iko", "yao", "zao", "wake", "kampuni", "bei", "mipango", "masomo", "jinsi"}
    words = re.findall(r"\w+", (text or "").lower())
    return sum(w in sw for w in words) >= 2


def is_private(url):
    host = urllib.parse.urlsplit(url).hostname or ""
    try:
        addrs = {ai[4][0] for ai in socket.getaddrinfo(host, None)}
    except OSError:
        return True
    for a in addrs:
        ip = ipaddress.ip_address(a.split("%")[0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return True
    return False


def http_get(url, timeout=15, limit=3_000_000):
    if not url.startswith(("http://", "https://")) or is_private(url):
        raise ValueError("Only public http(s) addresses can be read.")
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en,sw;q=0.8"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read(limit).decode(r.headers.get_content_charset() or "utf-8", "replace"), r.geturl()


def page_text(raw):
    title = re.search(r"(?is)<title[^>]*>(.*?)</title>", raw)
    raw = re.sub(r"(?is)<(script|style|noscript|svg|nav|footer|header|form|aside)[^>]*>.*?</\1>", " ", raw)
    raw = re.sub(r"(?i)<br\s*/?>|</(p|div|li|h[1-6]|tr|section|article)>", "\n", raw)
    text = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    lines = [re.sub(r"[ \t]+", " ", l).strip() for l in text.splitlines()]
    prose = [l for l in lines if len(l.split()) >= 6]  # keep sentences, drop menus and buttons
    return (html.unescape(title.group(1)).strip() if title else ""), "\n".join(prose)


def page_lines(raw):
    """Readable lines of a company page: keeps short lines with facts (prices, phones, emails) too."""
    title = re.search(r"(?is)<title[^>]*>(.*?)</title>", raw)
    links = re.findall(r'(?i)href=["\']([^"\'#]+)', raw)
    raw = re.sub(r"(?is)<(script|style|noscript|svg|template)[^>]*>.*?</\1>", " ", raw)
    raw = re.sub(r"(?i)<br\s*/?>|</(p|div|li|h[1-6]|tr|td|th|section|article|span|a|button|label)>", "\n", raw)
    text = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    seen, out = set(), []
    for line in (re.sub(r"\s+", " ", l).strip() for l in text.splitlines()):
        informative = len(line.split()) >= 2 or re.search(r"\d|@|\.(co|com|tz|org)\b", line)
        if line and len(line) > 2 and informative and line not in seen and "${" not in line:
            seen.add(line)
            out.append(line)
    return (html.unescape(title.group(1)).strip() if title else ""), out, links


SKIP_URL = re.compile(r"(login|logout|register|signup|sign-up|password|cart|checkout|account|wp-admin|/admin|/lang/|"
                      r"\.(jpe?g|png|gif|webp|svg|ico|pdf|zip|rar|mp[34]|avi|mov|css|js|json|xml|woff2?|ttf)$)", re.I)


def chunks(text, size=1100):
    out, cur = [], ""
    for para in re.split(r"\n+", text):
        para = para.strip()
        if not para:
            continue
        if len(cur) + len(para) + 1 > size and cur:
            out.append(cur)
            cur = ""
        cur = (cur + "\n" + para).strip() if len(para) < size else para[:size]
    if cur:
        out.append(cur)
    return out


# ------------------------------------------------------------------ search --

def search_wikipedia(query, lang="en", n=2, chars=2400):
    q = urllib.parse.quote(query)
    api = f"https://{lang}.wikipedia.org/w/api.php"
    raw, _ = http_get(f"{api}?action=query&list=search&srsearch={q}&srlimit={n}&format=json&utf8=1")
    hits = json.loads(raw).get("query", {}).get("search", [])
    out = []
    for h in hits:
        title = h["title"]
        raw, _ = http_get(f"{api}?action=query&prop=extracts&explaintext=1&redirects=1&format=json&titles={urllib.parse.quote(title)}")
        pages = json.loads(raw).get("query", {}).get("pages", {})
        text = next(iter(pages.values()), {}).get("extract", "")
        if text:
            out.append({"title": f"{title} (Wikipedia{'' if lang == 'en' else ', ' + lang})",
                        "url": f"https://{lang}.wikipedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}",
                        "text": text[:chars * 3], "kind": "wikipedia"})
    return out


def search_news(query, n=3):
    raw, _ = http_get("https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q=" + urllib.parse.quote(query))
    items = re.findall(r"(?s)<item>(.*?)</item>", raw)[:n]
    out = []
    for it in items:
        tag = lambda t: html.unescape(re.sub(r"<[^>]+>", " ", (re.search(rf"(?s)<{t}>(.*?)</{t}>", it) or [None, ""])[1])).strip()
        if tag("title"):
            out.append({"title": tag("title"), "url": tag("link"), "text": f"{tag('title')}. Published {tag('pubDate')}.",
                        "kind": "news"})
    return out


def search_brave(query, key, n=4):
    req = urllib.request.Request("https://api.search.brave.com/res/v1/web/search?count=%d&q=%s" % (n, urllib.parse.quote(query)),
                                 headers={"Accept": "application/json", "X-Subscription-Token": key, "User-Agent": UA})
    with urllib.request.urlopen(req, timeout=15) as r:
        data = json.load(r)
    return [{"title": w.get("title", ""), "url": w.get("url", ""), "kind": "web",
             "text": html.unescape(re.sub(r"<[^>]+>", "", w.get("description", "")))}
            for w in data.get("web", {}).get("results", [])]


def web_search(query, brave_key=None, swahili=False, sw_query=None):
    """Runs the searches in parallel and returns [{title, url, text, kind}] (best first)."""
    jobs = [("wiki-en", lambda: search_wikipedia(query, "en")), ("news", lambda: search_news(query))]
    if swahili:
        jobs.insert(1, ("wiki-sw", lambda: search_wikipedia(sw_query or query, "sw", n=1)))
    if brave_key:
        jobs.insert(0, ("brave", lambda: search_brave(query, brave_key)))
    results, threads = {}, []
    for name, fn in jobs:
        def run(name=name, fn=fn):
            try:
                results[name] = fn()
            except (urllib.error.URLError, OSError, ValueError, json.JSONDecodeError):
                results[name] = []
        t = threading.Thread(target=run, daemon=True)
        t.start()
        threads.append(t)
    for t in threads:
        t.join(20)
    out = []
    for name, _ in jobs:
        out += results.get(name, [])
    return out


def best_passages(text, words, limit):
    """The paragraphs of `text` that mention the question's words most, up to `limit` characters."""
    paras = [p for p in re.split(r"\n+", text) if len(p.split()) >= 6]
    score = lambda p: sum(w[:5] in p.lower() for w in set(words))
    keep, total = [], 0
    for i, p in sorted(enumerate(paras), key=lambda x: (-score(x[1]), x[0])):
        if total > limit or (keep and score(p) == 0):
            break
        keep.append((i, p))
        total += len(p)
    return "\n".join(p for _, p in sorted(keep))[:limit] or text[:limit]


# --------------------------------------------------------------- knowledge --

class Knowledge:
    def __init__(self, path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS docs (id INTEGER PRIMARY KEY, url TEXT UNIQUE, title TEXT, kind TEXT,
                added REAL, added_by TEXT, chars INTEGER);
            CREATE VIRTUAL TABLE IF NOT EXISTS passages USING fts5(title, content, doc_id UNINDEXED);
        """)

    def add(self, url, title, text, kind="web", added_by="auto"):
        """Stores (or refreshes) a page. Returns the number of passages saved."""
        parts = chunks(text)
        if not parts:
            return 0
        with self.lock:
            old = self.db.execute("SELECT id FROM docs WHERE url = ?", (url,)).fetchone()
            if old:
                self.db.execute("DELETE FROM passages WHERE doc_id = ?", (old["id"],))
                self.db.execute("DELETE FROM docs WHERE id = ?", (old["id"],))
            cur = self.db.execute("INSERT INTO docs (url, title, kind, added, added_by, chars) VALUES (?, ?, ?, ?, ?, ?)",
                                  (url, title or url, kind, time.time(), added_by, len(text)))
            self.db.executemany("INSERT INTO passages (title, content, doc_id) VALUES (?, ?, ?)",
                                [(title, p, cur.lastrowid) for p in parts])
            self.db.commit()
        return len(parts)

    def search(self, query, k=3):
        en, _ = search_queries(query, always=True)
        words = list(dict.fromkeys(keywords(en) + keywords(query)))
        if not words:
            return []
        expr = " OR ".join('"' + w.replace('"', "") + '"' for w in words[:12])
        try:
            rows = self.db.execute(
                "SELECT passages.title, passages.content, docs.url, docs.kind, bm25(passages) AS score "
                "FROM passages JOIN docs ON docs.id = passages.doc_id WHERE passages MATCH ? "
                "ORDER BY score LIMIT ?", (expr, k * 3)).fetchall()
        except sqlite3.OperationalError:
            return []
        # A question that names a company/site ("Mbunietech") only gets that company's pages.
        named = [w for w in keywords(query) if len(w) >= 5 and self.db.execute(
            "SELECT 1 FROM docs WHERE instr(title, ' · ') > 0 AND lower(substr(title, 1, instr(title, ' · '))) LIKE ? LIMIT 1",
            (f"%{w}%",)).fetchone()]  # only the company-name part of titles ("Mbunietech · Services")
        out, seen = [], set()
        if named and len([w for w in words if not any(w in n or n in w for n in named)]) <= 2:
            # a general question about a company ("What does X offer?"): start with its Home/About pages
            for r in self.db.execute(
                    "SELECT passages.title, passages.content, docs.url, docs.kind FROM passages JOIN docs ON docs.id = passages.doc_id "
                    "WHERE lower(passages.title) LIKE ? AND (passages.title LIKE '%· Home%' OR passages.title LIKE '%· About%') "
                    "ORDER BY passages.rowid LIMIT 2", (f"%{named[0]}%",)).fetchall():
                if r["url"] not in seen:
                    seen.add(r["url"])
                    out.append({"title": r["title"], "url": r["url"], "text": r["content"], "kind": "memory"})
        for r in rows:
            if len(out) >= k:
                break
            if named and not any(w in r["title"].lower() for w in named):
                continue
            hits = sum(w[:5] in (r["title"] + " " + r["content"]).lower() for w in set(words))
            if r["url"] in seen or hits < min(2, len(words)):
                continue  # weak matches only confuse small models
            seen.add(r["url"])
            out.append({"title": r["title"], "url": r["url"], "text": r["content"], "kind": "memory"})
            if len(out) >= k:
                break
        return out

    def list(self, query="", limit=200):
        if query:
            rows = self.db.execute("SELECT * FROM docs WHERE title LIKE ? OR url LIKE ? ORDER BY added DESC LIMIT ?",
                                   (f"%{query}%", f"%{query}%", limit)).fetchall()
        else:
            rows = self.db.execute("SELECT * FROM docs ORDER BY added DESC LIMIT ?", (limit,)).fetchall()
        return [dict(r) for r in rows]

    def stats(self):
        q = lambda sql: self.db.execute(sql).fetchone()[0]
        return {"documents": q("SELECT COUNT(*) FROM docs"), "passages": q("SELECT COUNT(*) FROM passages"),
                "characters": q("SELECT COALESCE(SUM(chars), 0) FROM docs")}

    def delete(self, doc_id):
        with self.lock:
            self.db.execute("DELETE FROM passages WHERE doc_id = ?", (int(doc_id),))
            self.db.execute("DELETE FROM docs WHERE id = ?", (int(doc_id),))
            self.db.commit()

    # ------------------------------------------------------------ learning --
    def learn_url(self, url, added_by):
        raw, final = http_get(url)
        title, text = page_text(raw)
        m = re.match(r"https?://(\w+)\.wikipedia\.org/wiki/([^#?]+)", final)
        if m:  # Wikipedia: use the clean article text instead of the HTML
            wiki = search_wikipedia(urllib.parse.unquote(m.group(2)).replace("_", " "), m.group(1), n=1, chars=20000)
            if wiki:
                title, text = wiki[0]["title"], wiki[0]["text"]
        if len(text) < 200:
            raise ValueError("That page has too little readable text to learn from.")
        return {"title": title or final, "url": final, "passages": self.add(final, title or final, text, "page", added_by)}

    def crawl_site(self, start, added_by, name="", max_pages=60, delay=0.8):
        """Reads a whole website (same host only, robots.txt respected) and stores every page.
        `name` (for example "Mbunietech") is added to each page title so questions that use the
        company's name find its pages."""
        if not re.match(r"https?://", start):
            start = "https://" + start.strip().strip("/")
        _, final = http_get(start)  # validates the address (public http(s) only) and follows redirects
        host = urllib.parse.urlsplit(final).hostname.removeprefix("www.")
        self.forget_site(host)  # learning a site again replaces what was stored before
        robots = urllib.robotparser.RobotFileParser(f"{urllib.parse.urlsplit(final).scheme}://{urllib.parse.urlsplit(final).netloc}/robots.txt")
        try:
            robots.read()
        except (OSError, ValueError):
            robots = None
        queue, seen, pages = [final], set(), []
        seen_final, seen_content = set(), set()
        while queue and len(pages) < max_pages:
            url = queue.pop(0)
            if url in seen:
                continue
            seen.add(url)
            if SKIP_URL.search(urllib.parse.urlsplit(url).path) or (robots and not robots.can_fetch(UA, url)):
                continue
            try:
                raw, got = http_get(url, timeout=20)
            except (urllib.error.URLError, OSError, ValueError):
                continue
            g = urllib.parse.urlsplit(got)
            if (g.hostname or "").removeprefix("www.") != host or "<html" not in raw[:3000].lower() \
                    or SKIP_URL.search(g.path):
                continue  # left the site, not a web page, or redirected to a login page
            got = urllib.parse.urlunsplit((g.scheme, host, g.path.rstrip("/") or "/", g.query, ""))
            title, lines, links = page_lines(raw)
            digest = hash("\n".join(lines))
            if got in seen_final or digest in seen_content:
                continue  # the same page under another address (www., ?query, trailing slash)
            seen_final.add(got)
            seen_content.add(digest)
            pages.append((got, title, lines))
            for href in links:
                if href.startswith(("mailto:", "tel:", "javascript:")) or "${" in href:
                    continue
                nxt = urllib.parse.urljoin(got, href).split("#")[0].rstrip("/")
                if (urllib.parse.urlsplit(nxt).hostname or "").startswith("www."):
                    nxt = nxt.replace("://www.", "://", 1)
                p = urllib.parse.urlsplit(nxt)
                if (p.hostname or "").removeprefix("www.") == host and p.scheme in ("http", "https") and nxt not in seen \
                        and nxt not in queue and len(queue) < 600 and not SKIP_URL.search(p.path):
                    queue.append(nxt)
            time.sleep(delay)  # be gentle with the website
        # Menus and footers repeat on every page: keep them only once (on the first page).
        common = Counter(l for _, _, ls in pages for l in set(ls))
        limit = max(3, len(pages) * 0.5)
        saved = []
        for i, (url, title, lines) in enumerate(pages):
            body = [l for l in lines if i == 0 or common[l] < limit]
            text = "\n".join(body)
            if len(text) < 60:
                continue
            page = re.split(r"\s+[-|–—·]\s+", title)[0].strip() or title  # drop the site's tagline
            label = f"{name} · {page}" if name and name.lower() not in page.lower() else (page if name else title)
            label = f"{label} ({host})"
            n = self.add(url, label, (f"{name} ({host})\n" if name else "") + text, "site", added_by)
            saved.append({"title": label, "url": url, "passages": n})
        if not saved:
            raise ValueError("No readable pages were found on that website.")
        return saved

    def forget_site(self, host):
        host = host.removeprefix("www.")
        ids = [r["id"] for r in self.db.execute("SELECT id, url FROM docs").fetchall()
               if (urllib.parse.urlsplit(r["url"]).hostname or "").removeprefix("www.") == host]
        for i in ids:
            self.delete(i)
        return len(ids)

    def learn_topic(self, topic, added_by, brave_key=None, pages=3):
        learned = []
        en, sw = search_queries(topic)
        for r in web_search(en or topic, brave_key, bool(sw), sw):
            if r["kind"] == "news":
                continue
            n = self.add(r["url"], r["title"], r["text"], r["kind"], added_by)
            learned.append({"title": r["title"], "url": r["url"], "passages": n})
            if len(learned) >= pages:
                break
        if not learned:
            raise ValueError("Nothing useful was found for that topic.")
        return learned
