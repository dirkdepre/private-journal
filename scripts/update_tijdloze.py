#!/usr/bin/env python3
"""
Download en comprimeer open data van https://tijdloze.rocks/website/opendata
naar ../data/tijdloze.json voor verrijking van de Private Journal Music-app.

Let op: songteksten (lyrics) worden bewust NIET meegenomen.
"""
import csv
import datetime as dt
import io
import json
import pathlib
import sys
import urllib.request
import zipfile

ZIP_URL = "https://tijdloze.rocks/data/tijdloze.zip"
OUT_PATH = pathlib.Path(__file__).resolve().parent.parent / "data" / "tijdloze.json"

csv.field_size_limit(sys.maxsize)


def read_tsv(zf: zipfile.ZipFile, name: str):
    raw = zf.read(name).decode("utf-8")
    return list(csv.DictReader(io.StringIO(raw), delimiter="\t"))


def split_aliases(val: str):
    if not val:
        return []
    return [line.strip() for line in str(val).splitlines() if line.strip()]


def build_dataset(zip_bytes: bytes) -> dict:
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        raw_artists = read_tsv(zf, "tijdloze/artist.tsv")
        raw_albums = read_tsv(zf, "tijdloze/album.tsv")
        raw_songs = read_tsv(zf, "tijdloze/song.tsv")
        raw_entries = read_tsv(zf, "tijdloze/list_entry.tsv")

    albums = {}
    for row in raw_albums:
        aid = str(row.get("id") or "").strip()
        if not aid:
            continue
        yr_raw = str(row.get("release_year") or "").strip()
        yr = int(yr_raw) if yr_raw.isdigit() else None
        albums[aid] = {
            "title": str(row.get("title") or "").strip(),
            "year": yr,
            "is_single": str(row.get("is_single") or "").strip().lower() == "t",
            "is_soundtrack": str(row.get("is_soundtrack") or "").strip().lower() == "t",
        }

    entries_by_song = {}
    latest_year = 0
    for row in raw_entries:
        sid = str(row.get("song_id") or "").strip()
        yr_raw = str(row.get("year") or "").strip()
        pos_raw = str(row.get("position") or "").strip()
        if not sid or not yr_raw.isdigit() or not pos_raw.isdigit():
            continue
        yr = int(yr_raw)
        pos = int(pos_raw)
        if yr > latest_year:
            latest_year = yr
        entries_by_song.setdefault(sid, []).append([yr, pos])

    artists = {}
    for row in raw_artists:
        aid = str(row.get("id") or "").strip()
        name = str(row.get("name") or "").strip()
        if not aid or not name:
            continue
        obj = {"n": name}
        cc = str(row.get("country_id") or "").strip().lower()
        if cc:
            obj["c"] = cc
        aliases = split_aliases(row.get("aliases") or "")
        if aliases:
            obj["al"] = aliases
        wn = str(row.get("url_wikinl") or "").strip()
        if wn:
            obj["wn"] = wn
        we = str(row.get("url_wikien") or "").strip()
        if we:
            obj["we"] = we
        artists[aid] = obj

    songs = []
    for row in raw_songs:
        sid = str(row.get("id") or "").strip()
        title = str(row.get("title") or "").strip()
        aid = str(row.get("artist_id") or "").strip()
        if not sid or not title or not aid:
            continue

        hist = entries_by_song.get(sid, [])
        # Sorteer oplopend op jaar; dedupliceer indien een jaar dubbel voorkomt (laagste pos behouden)
        per_year = {}
        for yr, pos in hist:
            if yr not in per_year or pos < per_year[yr]:
                per_year[yr] = pos
        sorted_hist = [[yr, per_year[yr]] for yr in sorted(per_year.keys())]

        best = min((p for _, p in sorted_hist), default=0)
        n100 = sum(1 for _, p in sorted_hist if p <= 100)
        n_total = len(sorted_hist)
        ly, lr = (sorted_hist[-1][0], sorted_hist[-1][1]) if sorted_hist else (0, 0)

        obj = {
            "id": int(sid) if sid.isdigit() else sid,
            "t": title,
            "a": aid,
            "b": best,
            "n100": n100,
            "n": n_total,
            "ly": ly,
            "lr": lr,
            "h": sorted_hist,
        }

        a2 = str(row.get("second_artist_id") or "").strip()
        if a2:
            obj["a2"] = a2
        aliases = split_aliases(row.get("aliases") or "")
        if aliases:
            obj["al"] = aliases

        alb_id = str(row.get("album_id") or "").strip()
        alb = albums.get(alb_id) if alb_id else None
        if alb:
            if alb["title"]:
                obj["alb"] = alb["title"]
            if alb["year"]:
                obj["y"] = alb["year"]

        sp = str(row.get("spotify_id") or "").strip()
        if sp:
            obj["sp"] = sp
        yt = str(row.get("youtube_video_id") or "").strip()
        if yt:
            obj["yt"] = yt

        songs.append(obj)

    return {
        "source": "https://tijdloze.rocks/website/opendata",
        "generated": dt.date.today().isoformat(),
        "latestYear": latest_year,
        "artists": artists,
        "songs": songs,
    }


def main():
    print(f"Downloading {ZIP_URL} ...")
    req = urllib.request.Request(ZIP_URL, headers={"User-Agent": "private-journal-tijdloze-sync/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        zip_bytes = resp.read()
    print(f"Downloaded {len(zip_bytes):,} bytes")

    dataset = build_dataset(zip_bytes)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(
        json.dumps(dataset, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    size = OUT_PATH.stat().st_size
    print(
        f"Wrote {OUT_PATH} ({size:,} bytes): "
        f"{len(dataset['artists'])} artists, {len(dataset['songs'])} songs, "
        f"latestYear={dataset['latestYear']}"
    )


if __name__ == "__main__":
    main()
