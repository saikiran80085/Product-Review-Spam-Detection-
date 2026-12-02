#!/usr/bin/env python3
"""
Python-based multi-platform e-commerce review scraper (Amazon, Flipkart, & general retail).
Extracts review text, star ratings, review dates, reviewer names, verified purchase status,
helpful vote counts, and product titles without any external LLM API calls.
"""

import concurrent.futures
import html as html_lib
import ipaddress
import json
import re
import socket
import subprocess
import sys
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from typing import Any, Dict, List, Optional, Tuple


class SimpleTextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.in_title = False
        self.captured_title = False
        self.title_parts: List[str] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        if tag.lower() == "title" and not self.captured_title:
            self.in_title = True

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "title" and self.in_title:
            self.in_title = False
            self.captured_title = True

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)


def detect_platform(url: str) -> str:
    lower = url.lower()
    if "amazon." in lower or "amzn." in lower or "a.co/" in lower:
        return "Amazon"
    if "flipkart." in lower or "fkrt." in lower:
        return "Flipkart"
    if "myntra." in lower:
        return "Myntra"
    if "snapdeal." in lower:
        return "Snapdeal"
    if "bestbuy." in lower:
        return "BestBuy"
    if "walmart." in lower:
        return "Walmart"
    return "Other"


def is_blocked_host(hostname: str) -> bool:
    host = hostname.strip().lower()
    if not host:
        return True
    if host in {"localhost", "metadata.google.internal"} or host.endswith(".localhost") or host.endswith(".local"):
        return True
    try:
        ip = ipaddress.ip_address(host)
        return ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast
    except ValueError:
        try:
            resolved = socket.gethostbyname(host)
            ip = ipaddress.ip_address(resolved)
            return ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast
        except Exception:
            return False


def validate_url(raw_url: str) -> urllib.parse.ParseResult:
    parsed = urllib.parse.urlparse(raw_url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("Please enter a valid http:// or https:// product URL.")
    hostname = parsed.hostname or ""
    if is_blocked_host(hostname):
        raise ValueError("Private or local network URLs cannot be fetched.")
    return parsed


def clean_text(raw: str) -> str:
    unescaped = html_lib.unescape(raw)
    unescaped = re.sub(r"[\u200b-\u200f\u202a-\u202e\ufeff]", "", unescaped)
    unescaped = re.sub(r"<br\s*/?>", " ", unescaped, flags=re.I)
    unescaped = re.sub(r"<[^>]+>", " ", unescaped)
    return re.sub(r"\s+", " ", unescaped).strip()


def parse_rating(val: Any, default: float = 4.0) -> float:
    if isinstance(val, (int, float)):
        return max(1.0, min(5.0, float(val)))
    if isinstance(val, str):
        m = re.search(r"(\d+(?:\.\d+)?)", val)
        if m:
            return max(1.0, min(5.0, float(m.group(1))))
    return default


def resolve_shortlink(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    if host not in {"amzn.in", "amzn.to", "a.co", "dl.flipkart.com", "fkrt.it"}:
        return url
    try:
        res = subprocess.run(
            [
                "curl",
                "-sL",
                "-o",
                "/dev/null",
                "-w",
                "%{url_effective}",
                "--max-time",
                "8",
                "-A",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
                url,
            ],
            capture_output=True,
            text=True,
            timeout=10,
        )
        final_url = (res.stdout or "").strip()
        if res.returncode == 0 and final_url.startswith("http"):
            validate_url(final_url)
            return final_url
    except Exception:
        pass
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
            },
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            final_url = resp.geturl()
            validate_url(final_url)
            return final_url
    except Exception:
        return url


def deduplicate_reviews(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen = set()
    out: List[Dict[str, Any]] = []
    for item in items:
        raw_text = re.sub(r"[\u200b-\u200f\u202a-\u202e\ufeff]", "", str(item.get("reviewText", "")))
        text = re.sub(r"\s+", " ", raw_text).strip()
        if len(text) < 3:
            continue
        # Normalize fingerprint ignoring leading/trailing ellipsis or title prefixes
        norm = re.sub(r"[^a-z0-9]", "", text.lower())[:120]
        if not norm or norm in seen:
            continue
        seen.add(norm)
        out.append(
            {
                "reviewerName": re.sub(r"\s+", " ", str(item.get("reviewerName") or "Customer")).strip()[:60],
                "rating": parse_rating(item.get("rating"), 4.0),
                "reviewText": text[:1800],
                "reviewDate": (str(item.get("reviewDate") or "").strip()[:60]) or None,
                "verifiedPurchase": bool(item.get("verifiedPurchase", False)),
                "helpfulVotes": max(0, int(item.get("helpfulVotes") or 0)),
            }
        )
    return out


# =============================================================================
# 1. FLIPKART MULTI-SORT CONCURRENT SCRAPER
# =============================================================================
def build_flipkart_review_url(product_url: str, page: int, sort_order: str) -> str:
    parsed = urllib.parse.urlparse(product_url)
    path = re.sub(r"/p/(itm[a-zA-Z0-9]+)", r"/product-reviews/\1", parsed.path, flags=re.I)
    qs = urllib.parse.parse_qs(parsed.query)
    params = {}
    if "pid" in qs and qs["pid"]:
        params["pid"] = qs["pid"][0]
    params["page"] = str(page)
    params["sortOrder"] = sort_order
    query_str = urllib.parse.urlencode(params)
    return urllib.parse.urlunparse((parsed.scheme, parsed.netloc, path, "", query_str, ""))


def fetch_flipkart_page(url: str) -> Tuple[Optional[str], List[Dict[str, Any]]]:
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Flipkart/7.0 (Linux; Android 13)",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "en-IN,en;q=0.9",
            },
        )
        with urllib.request.urlopen(req, timeout=12) as resp:
            if resp.status != 200:
                return None, []
            html = resp.read().decode("utf-8", "ignore")
    except Exception:
        return None, []

    title_m = re.search(r"<title[^>]*>([\s\S]*?)</title>", html, flags=re.I)
    raw_title = clean_text(title_m.group(1)) if title_m else ""
    clean_title: Optional[str] = None
    if raw_title:
        t = re.sub(r"Reviews:\s*Latest Review of\s*", "", raw_title, flags=re.I)
        t = re.sub(r"\|.*$", "", t)
        t = re.sub(r"Price in India.*$", "", t, flags=re.I)
        t = re.sub(r"\s+", " ", t).strip()
        words = t.split(" ")
        half = len(words) // 2
        if len(words) >= 4 and len(words) % 2 == 0 and " ".join(words[:half]).lower() == " ".join(words[half:]).lower():
            t = " ".join(words[:half])
        if t and "online shopping" not in t.lower():
            clean_title = t

    reviews: List[Dict[str, Any]] = []
    state_title: Optional[str] = None
    m = re.search(r"window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});?\s*</script>", html)
    if m:
        try:
            state = json.loads(m.group(1))

            def walk(node: Any) -> None:
                nonlocal state_title
                if isinstance(node, dict):
                    if (
                        not state_title
                        and isinstance(node.get("titles"), dict)
                        and isinstance(node["titles"].get("title"), str)
                    ):
                        candidate = clean_text(node["titles"]["title"])
                        if len(candidate) > 4:
                            state_title = candidate

                    if isinstance(node.get("text"), str) and isinstance(node.get("rating"), (int, float)) and "author" in node:
                        title_part = clean_text(str(node.get("title") or ""))
                        body_part = clean_text(str(node.get("text") or ""))
                        combined = (
                            f"{title_part}. {body_part}"
                            if title_part and body_part and not body_part.lower().startswith(title_part.lower())
                            else (body_part or title_part)
                        )
                        prop_map = node.get("reviewPropertyMap") or {}
                        verified = bool(
                            (isinstance(prop_map, dict) and prop_map.get("VERIFIED_PURCHASE"))
                            or node.get("certifiedBuyer")
                        )
                        helpful = 0
                        if isinstance(node.get("helpfulCount"), (int, float)):
                            helpful = int(node["helpfulCount"])
                        elif isinstance(node.get("upvote"), dict):
                            helpful = int((node["upvote"].get("value") or {}).get("count") or 0)

                        loc = node.get("location")
                        loc_str = ""
                        if isinstance(loc, dict) and loc.get("city"):
                            loc_str = f"{loc.get('city')}"
                        created = str(node.get("created") or "").strip()
                        date_str = f"{created} · {loc_str}".strip(" ·") if (created or loc_str) else None

                        reviews.append(
                            {
                                "reviewerName": str(node.get("author") or "Flipkart Buyer"),
                                "rating": parse_rating(node.get("rating")),
                                "reviewText": combined,
                                "reviewDate": date_str,
                                "verifiedPurchase": verified,
                                "helpfulVotes": helpful,
                            }
                        )
                        return
                    for v in node.values():
                        walk(v)
                elif isinstance(node, list):
                    for item in node:
                        walk(item)

            walk(state)
        except Exception:
            pass

    return state_title or clean_title, reviews


def scrape_flipkart(url: str) -> Dict[str, Any]:
    # Fetch across multiple sort orders & pages concurrently to gather 80-150+ diverse reviews
    targets: List[str] = []
    for p in range(1, 7):
        targets.append(build_flipkart_review_url(url, p, "MOST_HELPFUL"))
    for p in range(1, 6):
        targets.append(build_flipkart_review_url(url, p, "MOST_RECENT"))
    for p in range(1, 4):
        targets.append(build_flipkart_review_url(url, p, "NEGATIVE_FIRST"))
    for p in range(1, 4):
        targets.append(build_flipkart_review_url(url, p, "POSITIVE_FIRST"))

    title: Optional[str] = None
    all_reviews: List[Dict[str, Any]] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(fetch_flipkart_page, targets))
        for page_title, page_reviews in results:
            if not title and page_title:
                title = page_title
            all_reviews.extend(page_reviews)

    deduped = deduplicate_reviews(all_reviews)
    if deduped:
        return {
            "success": True,
            "name": title or "Flipkart Product",
            "platform": "Flipkart",
            "resolvedUrl": url,
            "fetchMethod": "Python Concurrent Multi-Sort Flipkart Scraper",
            "reviews": deduped[:150],
        }

    return {
        "success": False,
        "name": title or "Flipkart Product",
        "platform": "Flipkart",
        "resolvedUrl": url,
        "reviews": [],
        "message": "Could not extract reviews from this Flipkart link. Ensure the URL points to a Flipkart product page (flipkart.com/.../p/itm...).",
    }


# =============================================================================
# 2. AMAZON PYTHON SCRAPER (Direct HTML + Rendered Markdown + Aspect Quotes)
# =============================================================================
def extract_amazon_asin(url: str) -> Optional[str]:
    m = re.search(
        r"/(?:dp|gp/product|gp/aw/d|product-reviews|portal/customer-reviews)/([A-Z0-9]{10})",
        url,
        flags=re.I,
    )
    if m:
        return m.group(1).upper()
    qm = re.search(r"[?&]asin=([A-Z0-9]{10})", url, flags=re.I)
    return qm.group(1).upper() if qm else None


def parse_helpful_count(text: str) -> int:
    if not text:
        return 0
    if "one person found this helpful" in text.lower():
        return 1
    m = re.search(r"([\d,]+)\s+people\s+found\s+this\s+helpful", text, flags=re.I)
    if m:
        return int(m.group(1).replace(",", ""))
    return 0


def infer_quote_rating(text: str, topic_hint: str = "") -> float:
    lower = text.lower()
    neg_cues = ["issue", "problem", "bad", "poor", "not good", "worst", "drain", "drains", "heat", "heats", "heating", "slow", "lag", "broken", "stopped", "damage", "defective", "downside", "disappointed", "overheating"]
    pos_cues = ["excellent", "great", "good", "superb", "best", "love", "loved", "nice", "awesome", "amazing", "worth", "seamless", "smooth", "fast", "crisp", "must buy", "recommend", "happy"]
    neg_hits = sum(1 for w in neg_cues if w in lower)
    pos_hits = sum(1 for w in pos_cues if w in lower)
    if topic_hint.lower() in {"heat", "heating", "battery drain"} and neg_hits > 0:
        return 2.0 if pos_hits == 0 else 3.0
    if neg_hits > pos_hits:
        return 2.0
    if neg_hits > 0 and pos_hits > 0:
        return 3.0
    if pos_hits >= 2:
        return 5.0
    return 4.0


def parse_amazon_direct_html(html: str) -> Tuple[Optional[str], List[Dict[str, Any]]]:
    title_match = re.search(r'id="productTitle"[^>]*>([\s\S]*?)</span>', html)
    title = clean_text(title_match.group(1)) if title_match else None

    reviews: List[Dict[str, Any]] = []
    blocks = re.split(r'<div[^>]+data-hook="review"', html)
    for blk in blocks[1:]:
        author_m = re.search(r'class="a-profile-name"[^>]*>([^<]+)<', blk)
        rating_m = re.search(r'data-hook="review-(?:star-)?rating"[^>]*>[\s\S]*?(\d(?:\.\d)?)\s+out of 5', blk)
        rtitle_m = re.search(r'data-hook="review-title"[^>]*>[\s\S]*?<span[^>]*>([^<]+)</span>', blk)
        date_m = re.search(r'data-hook="review-date"[^>]*>([^<]+)<', blk)
        body_m = re.search(r'data-hook="review-body"[^>]*>([\s\S]*?)</span>\s*</div>', blk)
        helpful_m = re.search(r'data-hook="helpful-vote-statement"[^>]*>([^<]+)<', blk)
        verified = 'data-hook="avp-badge"' in blk

        body = clean_text(body_m.group(1)) if body_m else ""
        rtitle = clean_text(rtitle_m.group(1)) if rtitle_m else ""
        if not body and not rtitle:
            continue
        combined = f"{rtitle}. {body}" if (rtitle and body and not body.lower().startswith(rtitle.lower())) else (body or rtitle)
        date_str = clean_text(date_m.group(1)) if date_m else None
        if date_str:
            date_str = re.sub(r"^Reviewed in\s+.*?\s+on\s+", "", date_str, flags=re.I).strip()

        reviews.append(
            {
                "reviewerName": clean_text(author_m.group(1)) if author_m else "Amazon Customer",
                "rating": parse_rating(rating_m.group(1) if rating_m else 4),
                "reviewText": combined,
                "reviewDate": date_str,
                "verifiedPurchase": verified,
                "helpfulVotes": parse_helpful_count(helpful_m.group(1) if helpful_m else ""),
            }
        )
    return title, reviews


def parse_amazon_jina_markdown(md: str) -> Tuple[Optional[str], List[Dict[str, Any]]]:
    title: Optional[str] = None
    tm = re.search(r"^Title:\s*(.+)$", md, flags=re.M)
    if tm:
        candidate = tm.group(1).strip()
        candidate = re.sub(r"^Amazon\.[a-z.]+:\s*", "", candidate, flags=re.I)
        candidate = re.sub(r"\s*:\s*Amazon\.[a-z.]+.*$", "", candidate, flags=re.I)
        candidate = re.sub(r"\s*:\s*(?:Electronics|Computers & Accessories|Home & Kitchen|Beauty & Personal Care|Cell Phones & Accessories)$", "", candidate, flags=re.I)
        candidate = re.sub(r"\s+", " ", candidate).strip()
        lower_c = candidate.lower()
        if (
            candidate
            and lower_c not in {"amazon.in", "amazon.com", "page not found"}
            and "sign in" not in lower_c
            and "sorry" not in lower_c
            and "robot" not in lower_c
        ):
            title = candidate

    normalized = re.sub(r"[\u200b-\u200f\u202a-\u202e\ufeff]", "", md.replace("\r", ""))
    full_reviews: List[Dict[str, Any]] = []

    # 1. Full dated customer review cards (Reviewer, Rating, Title, Date, Verified, Helpful, Body)
    pattern = re.compile(
        r"(?:\*?\s*(?:\[!\[Image[^\]]*\]\([^)]*\)\s*([^\]\n]+?)\]\([^)]*\)|!\[Image[^\]]*\]\([^)]*\)\s*([^\n_]+?))\s*)"
        r"_([1-5](?:\.\d)?)\s+out of 5 stars_\s*#{2,6}\s*(?:\[([^\]]+)\]\([^)]*\)|([^\n]+?))\s*"
        r"(Reviewed in [^\n]*?\b\d{4}\b)([^\n]*?)"
        r"([\s\S]*?)"
        r"(?=\[Read more|\n\s*Helpful\b|\n\s*Sending feedback|\n\s*\[Report\]|\n\s*\[See more reviews|\n\s*\*\s+\[!\[Image|\n\s*### Top reviews|$)",
        flags=re.I,
    )

    for m in pattern.finditer(normalized):
        author = (m.group(1) or m.group(2) or "Amazon Customer")
        author = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", author)
        author = re.sub(r"\[[^\]]*\]\([^)]*\)", "", author)
        author = re.sub(r"\s+", " ", author).strip()
        if not author or author.startswith("http") or author.startswith("!["):
            author = "Amazon Customer"

        rating = parse_rating(m.group(3))
        rev_title = (m.group(4) or m.group(5) or "").strip()
        raw_date_line = m.group(6).strip()
        date_match = re.search(r"\bon\s+(.+)$", raw_date_line, flags=re.I)
        review_date = date_match.group(1).strip() if date_match else raw_date_line

        meta_tail = m.group(7) or ""
        body_raw = m.group(8) or ""
        verified = ("Verified Purchase" in meta_tail) or ("Verified Purchase" in body_raw)

        tail_slice = normalized[m.end() : m.end() + 180]
        helpful_votes = parse_helpful_count(tail_slice)

        body = re.sub(r"^(?:\[[^\]]+\]\([^)]*\)\s*)+", "", body_raw.strip())
        body = re.sub(r"Brief content visible, double tap to read full content\.", "", body, flags=re.I)
        body = re.sub(r"Full content visible, double tap to read brief content\.", "", body, flags=re.I)
        body = re.sub(r"\[[^\]]*\]\([^)]*\)", " ", body)
        body = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", body)
        body = re.sub(r"\s+", " ", body).strip()
        if body in {".", "..", "..."}:
            body = ""

        if not body and not rev_title:
            continue
        full_text = (
            f"{rev_title}. {body}"
            if rev_title and body and not body.lower().startswith(rev_title.lower())
            else (body or rev_title)
        )

        full_reviews.append(
            {
                "reviewerName": author,
                "rating": rating,
                "reviewText": full_text,
                "reviewDate": review_date,
                "verifiedPurchase": verified,
                "helpfulVotes": helpful_votes,
            }
        )

    # 2. Extract ALL distinct aspect-highlighted customer review quotes ("Customers say" across Amazon.in & Amazon.com)
    quote_reviews: List[Dict[str, Any]] = []
    topic_pattern = r'(\d[\d,]*\s+customers\s+mention\s+(?:"[^"]+"|[^\n,]{2,40})[^\n]*)'
    aspect_sections = re.split(topic_pattern, normalized, flags=re.I)
    current_topic = "Customer Feedback"
    for chunk in aspect_sections:
        topic_m = re.match(r'\d[\d,]*\s+customers\s+mention\s+"?([^",\n]+)"?', chunk, flags=re.I)
        if topic_m:
            current_topic = topic_m.group(1).strip().title()
            continue

        # Variant A (Amazon.in): quoted review snippet followed by [Read more]
        found_in_chunk = False
        for qm in re.finditer(r'"([^"]{15,500})"\s*\[Read more\](?:\([^)]*\))?', chunk, flags=re.I):
            q_text = re.sub(r"^\.\.\.|\.\.\.$", "", qm.group(1)).strip()
            q_text = re.sub(r"\s+", " ", q_text)
            if len(q_text) < 15:
                continue
            found_in_chunk = True
            quote_reviews.append(
                {
                    "reviewerName": f"Verified Buyer ({current_topic})",
                    "rating": infer_quote_rating(q_text, current_topic),
                    "reviewText": q_text,
                    "reviewDate": None,
                    "verifiedPurchase": True,
                    "helpfulVotes": 0,
                }
            )

        # Variant B (Amazon.com): paragraph quote ending with [Read more](https://.../srp/-/R...)
        if not found_in_chunk:
            for qm in re.finditer(r'(?:^|\n)\s*([^\n]{15,600}?)\s*\[Read more\]\([^)]*\)', chunk, flags=re.I):
                q_text = qm.group(1).strip()
                if q_text.lower().startswith("customers ") or "customers mention" in q_text.lower():
                    continue
                q_text = re.sub(r'^["“\s.]+|["”\s.]+$', "", q_text)
                q_text = re.sub(r"\s+", " ", q_text).strip()
                if len(q_text) < 15:
                    continue
                quote_reviews.append(
                    {
                        "reviewerName": f"Verified Buyer ({current_topic})",
                        "rating": infer_quote_rating(q_text, current_topic),
                        "reviewText": q_text,
                        "reviewDate": None,
                        "verifiedPurchase": True,
                        "helpfulVotes": 0,
                    }
                )

    # Combine full dated reviews first, then unique aspect quotes not already covered by full reviews
    combined = list(full_reviews)
    existing_norm = {re.sub(r"[^a-z0-9]", "", r["reviewText"].lower())[:60] for r in full_reviews}
    for qr in quote_reviews:
        q_norm = re.sub(r"[^a-z0-9]", "", qr["reviewText"].lower())[:50]
        if any(q_norm in ex or ex in q_norm for ex in existing_norm):
            continue
        combined.append(qr)

    return title, deduplicate_reviews(combined)


def fetch_via_curl(url: str, timeout: int = 8) -> Optional[str]:
    try:
        res = subprocess.run(
            [
                "curl",
                "-sL",
                "--compressed",
                "--max-time",
                str(timeout),
                "-A",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
                "-H",
                "Accept-Language: en-IN,en-US;q=0.9,en;q=0.8",
                url,
            ],
            capture_output=True,
            text=True,
            timeout=timeout + 2,
        )
        if res.returncode == 0 and res.stdout:
            return res.stdout
    except Exception:
        pass
    return None


def fetch_jina_markdown(target_url: str, no_cache: bool = False, timeout: int = 18) -> Optional[str]:
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
    if no_cache:
        headers["X-No-Cache"] = "true"
    try:
        req = urllib.request.Request(f"https://r.jina.ai/{target_url}", headers=headers)
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                return resp.read().decode("utf-8", "ignore")
    except Exception:
        pass
    return None


def scrape_amazon(url: str) -> Dict[str, Any]:
    parsed = urllib.parse.urlparse(url)
    asin = extract_amazon_asin(url)
    canonical = f"{parsed.scheme}://{parsed.netloc}/dp/{asin}" if asin else url
    mobile_url = f"{parsed.scheme}://{parsed.netloc}/gp/aw/d/{asin}" if asin else None
    detected_title: Optional[str] = None

    # Tier 1: Direct HTML fetch via curl (captures full DOM when served inline)
    direct_html = fetch_via_curl(canonical, timeout=5)
    if direct_html and len(direct_html) > 10000:
        t, direct_revs = parse_amazon_direct_html(direct_html)
        if t:
            detected_title = t
        if len(direct_revs) >= 8:
            return {
                "success": True,
                "name": detected_title or "Amazon Product",
                "platform": "Amazon",
                "resolvedUrl": canonical,
                "fetchMethod": "Python Direct HTML Amazon Scraper",
                "reviews": deduplicate_reviews(direct_revs)[:150],
            }

    # Tier 2: Rendered page via Jina Reader across canonical, original slug, and mobile endpoints
    candidates: List[Tuple[str, bool]] = [(canonical, False)]
    if url != canonical:
        candidates.append((url, False))
    if mobile_url and mobile_url != url:
        candidates.append((mobile_url, False))

    for target_url, no_cache in candidates:
        md = fetch_jina_markdown(target_url, no_cache=no_cache, timeout=12)
        if not md or len(md) < 800:
            continue
        t, jina_revs = parse_amazon_jina_markdown(md)
        if t and not detected_title:
            detected_title = t
        if jina_revs:
            return {
                "success": True,
                "name": detected_title or "Amazon Product",
                "platform": "Amazon",
                "resolvedUrl": canonical,
                "fetchMethod": "Python Amazon Multi-Section Scraper",
                "reviews": jina_revs[:150],
            }

    return {
        "success": False,
        "name": detected_title or "Amazon Product",
        "platform": "Amazon",
        "resolvedUrl": canonical,
        "reviews": [],
        "message": "Amazon returned a bot checkpoint for this product URL. Try pasting the reviews or uploading a CSV/JSON export below.",
    }


# =============================================================================
# 3. GENERAL E-COMMERCE SCRAPER (Schema.org JSON-LD / Microdata / Jina)
# =============================================================================
def scrape_generic(url: str, platform: str) -> Dict[str, Any]:
    html = fetch_via_curl(url, timeout=12)
    title: Optional[str] = None
    reviews: List[Dict[str, Any]] = []

    if html:
        title_m = re.search(r"<title[^>]*>([\s\S]*?)</title>", html, flags=re.I)
        title = clean_text(title_m.group(1))[:120] if title_m else None

        # JSON-LD Product review[]
        for jm in re.finditer(r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>([\s\S]*?)</script>', html, flags=re.I):
            try:
                data = json.loads(jm.group(1).strip())
                nodes = data if isinstance(data, list) else [data]
                for node in nodes:
                    if isinstance(node, dict) and isinstance(node.get("review"), list):
                        for r in node["review"]:
                            if not isinstance(r, dict):
                                continue
                            body = clean_text(str(r.get("reviewBody") or r.get("description") or ""))
                            if len(body) >= 4:
                                author = r.get("author")
                                author_name = author.get("name") if isinstance(author, dict) else str(author or "Verified User")
                                r_rating = (r.get("reviewRating") or {}).get("ratingValue", 4) if isinstance(r.get("reviewRating"), dict) else 4
                                reviews.append(
                                    {
                                        "reviewerName": author_name,
                                        "rating": parse_rating(r_rating),
                                        "reviewText": body,
                                        "reviewDate": str(r.get("datePublished") or "") or None,
                                        "verifiedPurchase": True,
                                        "helpfulVotes": 0,
                                    }
                                )
            except Exception:
                pass

    deduped = deduplicate_reviews(reviews)
    if deduped:
        return {
            "success": True,
            "name": title or f"{platform} Product",
            "platform": platform,
            "resolvedUrl": url,
            "fetchMethod": "Python JSON-LD Structured Scraper",
            "reviews": deduped[:150],
        }

    return {
        "success": False,
        "name": title or f"{platform} Product",
        "platform": platform,
        "resolvedUrl": url,
        "reviews": [],
        "message": f"No public review blocks were exposed on this {platform} page. Paste the reviews or upload a CSV/JSON file below.",
    }


def main() -> None:
    if len(sys.argv) < 2:
        print(json.dumps({"success": False, "name": "Invalid Request", "platform": "Other", "reviews": [], "message": "URL argument is required."}))
        return

    raw_url = sys.argv[1]
    try:
        validate_url(raw_url)
    except ValueError as err:
        print(json.dumps({"success": False, "name": "Invalid URL", "platform": "Other", "reviews": [], "message": str(err)}))
        return

    resolved = resolve_shortlink(raw_url)
    platform = detect_platform(resolved)

    if platform == "Flipkart":
        result = scrape_flipkart(resolved)
    elif platform == "Amazon":
        result = scrape_amazon(resolved)
    else:
        result = scrape_generic(resolved, platform)

    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
