import hashlib
import json

import pipeline.harvest as h


def _isolate(tmp_path, monkeypatch):
    monkeypatch.setattr(h, "ROOT", tmp_path)
    monkeypatch.setattr(h, "RAW", tmp_path / "raw")
    monkeypatch.setattr(h, "FETCH_LOG", tmp_path / "raw" / "fetch-log.jsonl")


def test_sha256_file(tmp_path):
    p = tmp_path / "a.bin"
    data = b"x" * (3 * h.CHUNK + 7)  # nhiều block
    p.write_bytes(data)
    assert h.sha256_file(p) == hashlib.sha256(data).hexdigest()


def test_scan_inbox_registers_and_dedups(tmp_path, monkeypatch):
    _isolate(tmp_path, monkeypatch)
    inbox = tmp_path / "inbox"
    inbox.mkdir()
    (inbox / "mock_BandB test.pdf").write_bytes(b"%PDF-fake")
    (inbox / ".gitkeep").write_bytes(b"")

    sources = h.scan_inbox([], inbox)
    assert len(sources) == 1
    s = sources[0]
    sha = hashlib.sha256(b"%PDF-fake").hexdigest()
    assert s["url"] == "inbox://mock_BandB test.pdf"
    assert s["expected_sha256"] == sha and s["band"] == "B" and s["kind"] == "pdf"
    assert (tmp_path / "raw" / f"{sha[:12]}-mock_BandB_test.pdf").read_bytes() == b"%PDF-fake"

    again = h.scan_inbox(sources, inbox)  # chạy lại: không thêm, không log thêm
    assert again == sources
    lines = (tmp_path / "raw" / "fetch-log.jsonl").read_text(encoding="utf-8").splitlines()
    assert len(lines) == 1 and json.loads(lines[0])["status"] == "inbox"


def test_classify_filters():
    base = "https://tocfl.edu.tw/tocfl/assets/files/"
    assert h.classify(base + "mock/ls_mock5_test_BandB_t.pdf", "paper")["band"] == "B"
    assert h.classify(base + "mock/ls_mock5_test_BandA_en_t.pdf", "paper")["band"] == "A"
    assert h.classify(base + "mock/ls_mock5_test_BandA_ja_t.pdf", "paper") is None
    assert h.classify(base + "mock/ls_mock2_test_BandC_s_2022.pdf", "paper") is None
    assert h.classify(base + "mock/mock_test_BandB_answer_sheet.pdf", "paper") is None
    assert h.classify(base + "mock/Table5_Listening_A.pdf", "paper")["skill"] == "listening"
    mp3 = h.classify(base + "mock_database/C_L_Dialogue_MP3.rar", "bank")
    assert mp3["kind"] == "audio" and mp3["band"] == "C"
    assert h.classify(base + "mock_database/C_L_Dialogue_S.rar", "bank") is None
    assert h.classify(base + "mock_database/N_L_Part%20One_T.rar", "bank") is None
