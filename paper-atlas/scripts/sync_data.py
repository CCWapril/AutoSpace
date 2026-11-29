import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = Path.home() / "gemini" / "AutoSpace" / "paper-knowledge-base"


def split_authors(value):
    return [author.strip() for author in value.split(";") if author.strip()]


def main():
    parser = argparse.ArgumentParser(description="Sync Paper Atlas website data from the paper knowledge base.")
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    args = parser.parse_args()
    source = args.source.expanduser().resolve()

    papers = json.loads((source / "papers.json").read_text(encoding="utf-8"))
    metadata_payload = json.loads((source / "data" / "arxiv_metadata.json").read_text(encoding="utf-8"))
    metadata = {record["arxiv_id"]: record for record in metadata_payload["records"]}

    normalized = []
    seen = set()
    for paper in papers:
        key = paper["key"]
        if key in seen:
            raise ValueError(f"Duplicate paper key: {key}")
        seen.add(key)
        date = paper["first_submitted"]
        year_match = re.search(r"(?:19|20)\d{2}", date)
        categories = [category.strip() for category in paper["categories"].split("|") if category.strip()]
        record_metadata = metadata.get(key, {})
        normalized.append({
            "id": key,
            "name": paper["name"],
            "titleZh": paper["title_zh"],
            "titleEn": paper["title_en"],
            "organizations": paper["organizations"],
            "date": date,
            "year": int(year_match.group()) if year_match else None,
            "arxivUrl": paper["arxiv_url"],
            "officialUrl": paper["official_url"],
            "paperUrl": paper["arxiv_url"] or paper["official_url"],
            "categories": categories,
            "notes": paper["notes"],
            "applicationNotes": paper["application_notes"],
            "authors": split_authors(paper["authors"]),
            "venue": paper["venue"],
            "summary": record_metadata.get("summary", ""),
            "verification": paper["verification"],
            "sourcePage": paper["source_page"],
            "hasDiagram": bool(paper["diagram_urls"]),
        })

    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "paper-knowledge-base",
        "count": len(normalized),
        "papers": normalized,
    }
    destination = ROOT / "data" / "papers.json"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Synced {len(normalized)} papers to {destination}")


if __name__ == "__main__":
    main()
