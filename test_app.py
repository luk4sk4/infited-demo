import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

import app


SOURCE = {
    "title": "Example source", "url": "https://example.org/reference",
    "kind": "Wikipedia", "evidence": "Introduction", "text": "A verified source passage.",
}
STATUSES = {"Web": "No results", "Wikipedia": "1 result", "Britannica": "No results"}


class ResearchFlow(unittest.TestCase):
    def setUp(self):
        patcher = patch.object(app, "warm")  # las pruebas no cargan el modelo de verdad
        patcher.start()
        self.addCleanup(patcher.stop)
        temporary = tempfile.TemporaryDirectory(dir=app.ROOT, prefix=".test-")
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        application = app.create_app(self.directory)
        application.testing = True
        self.client = application.test_client()

    def ask(self, question):
        return self.client.post("/api/research", json={"question": question})

    def test_empty_vault_then_a_related_note_and_audio(self):
        def generate(instruction, data, schema, **_options):
            if schema["properties"].get("query"):
                return {"query": "roman concrete"}
            if "earlier" in data:
                return {"links": [{"id": data["earlier"][0]["id"], "reason": "Both cover the same mechanism."}]}
            return {
                "title": data["question"],
                "paragraphs": [{"text": "A sourced finding.", "citations": [1]}],
            }

        with (
            patch.object(app.research, "search", return_value=([SOURCE], dict(STATUSES))) as search,
            patch.object(app, "generate", side_effect=generate),
            patch.object(app, "embed", return_value=np.array([1, 0], dtype="<f4")),
        ):
            self.assertEqual(self.client.get("/api/notes").json, [])
            first = self.ask("Roman concrete")
            self.assertEqual(first.status_code, 201, first.json)
            self.assertEqual(first.json["related"], [])
            self.assertEqual(first.json["sources"][0]["url"], SOURCE["url"])
            second = self.ask("Concrete repair")
            self.assertEqual(second.status_code, 201, second.json)
            self.assertEqual(second.json["related"][0]["id"], first.json["id"])
            self.assertEqual(search.call_count, 4)  # cada pregunta, en su idioma y en inglés
        page = self.directory / "pages" / (second.json["page"] + ".md")
        self.assertIn("[[" + first.json["page"] + "]]", page.read_text(encoding="utf-8"))
        self.assertEqual(len(self.client.get("/api/notes").json), 2)

        def render_audio(directory, note):
            assets = directory / "assets"
            assets.mkdir()
            (assets / (note["id"] + ".wav")).write_bytes(b"test audio")

        endpoint = f"/api/notes/{second.json['id']}/audio"
        with patch.object(app, "render_audio", side_effect=render_audio) as render:
            self.assertTrue(self.client.post(endpoint).json["audio"])
            self.assertTrue(self.client.post(endpoint).json["audio"])
            render.assert_called_once()
        with self.client.get(endpoint) as audio:
            self.assertEqual(audio.data, b"test audio")
        self.assertIn("[Escuchar]", page.read_text(encoding="utf-8"))

    def test_searches_in_english_too_and_mixes_the_papers_in(self):
        paper = {**SOURCE, "kind": "Crossref", "evidence": "Abstract", "url": "https://doi.org/10.1/example"}
        answers = [{"query": "octopus arm neurons"},
                   {"title": "Pulpos", "paragraphs": [{"text": "Lo dice el paper.", "citations": [2]}]}]

        def search(question, papers):
            return ([paper, SOURCE], {"Crossref": "1 resultado"}) if papers else ([SOURCE], {})

        with (
            patch.object(app.research, "search", side_effect=search) as searched,
            patch.object(app, "generate", side_effect=answers),
            patch.object(app, "embed", return_value=np.array([1, 0], dtype="<f4")),
        ):
            result = self.ask("¿Por qué los pulpos tienen neuronas en los brazos?")
        self.assertCountEqual([c.args for c in searched.call_args_list],
                              [("Por qué los pulpos tienen neuronas en los brazos", False), ("octopus arm neurons", True)])
        self.assertEqual(result.status_code, 201, result.json)
        self.assertEqual(len(result.json["sources"]), 1)
        self.assertEqual(result.json["statuses"], {"Crossref": "1 resultado"})

    def test_no_readable_evidence_keeps_vault_empty(self):
        snippet = {**SOURCE, "evidence": "Search snippet"}
        with (
            patch.object(app.research, "search", return_value=([snippet], STATUSES)),
            patch.object(app, "generate", return_value={"query": "concrete"}) as generate,
        ):
            result = self.ask("Scientific study of concrete")
        self.assertEqual(result.status_code, 502)
        self.assertEqual(result.json["statuses"], STATUSES)
        generate.assert_called_once()  # solo la búsqueda: sin fuentes no se escribe nada
        self.assertEqual(self.client.get("/api/notes").json, [])

    def test_validates_question_and_local_origin(self):
        self.assertEqual(self.ask(" ").status_code, 400)
        self.assertEqual(self.client.get("/investigar", base_url="http://external.example").status_code, 400)
        response = self.client.post(
            "/api/research", json={"question": "Test"}, headers={"Origin": "https://external.example"},
        )
        self.assertEqual(response.status_code, 403)


if __name__ == "__main__":
    unittest.main()
