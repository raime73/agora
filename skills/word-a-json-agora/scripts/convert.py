#!/usr/bin/env python3
"""Convierte la ficha docente DOCX de Ágora a los JSON de materia y actividad v2."""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

NS = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
PLACEHOLDERS = {"", "Escriba aquí", "Opcional", "No aplica"}
LENSES = {"fundamento", "verificación", "conexión", "alternativa", "consecuencia", "límite", "transferencia", "revisión", "autoría"}


def cell_text(cell: ET.Element) -> str:
    paragraphs = []
    for paragraph in cell.findall(".//w:p", NS):
        pieces = []
        for node in paragraph.iter():
            if node.tag == f"{{{NS['w']}}}t":
                pieces.append(node.text or "")
            elif node.tag == f"{{{NS['w']}}}br":
                pieces.append("\n")
        paragraphs.append("".join(pieces))
    return "\n".join(part for part in paragraphs if part).strip()


def fields_from_docx(docx_path: Path) -> dict[str, str]:
    with zipfile.ZipFile(docx_path) as archive:
        root = ET.fromstring(archive.read("word/document.xml"))
    fields = {}
    for row in root.findall(".//w:tr", NS):
        cells = row.findall("w:tc", NS)
        if len(cells) < 2:
            continue
        label = cell_text(cells[0])
        match = re.search(r"\[([a-z][a-z0-9_.]*)\]", label)
        if not match:
            continue
        code = match.group(1)
        if code in fields:
            raise ValueError(f"Campo duplicado en Word: {code}")
        value = cell_text(cells[1]).strip()
        fields[code] = "" if value in PLACEHOLDERS else value
    if not fields:
        raise ValueError("No encontré códigos de campo de Ágora en la primera columna.")
    return fields


def slug(value: str) -> str:
    plain = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", plain))[:70]


def items(value: str) -> list[str]:
    return [part.strip(" -•\t") for part in re.split(r"[;\n]+", value) if part.strip(" -•\t")]


def required(fields: dict[str, str], key: str, errors: list[str]) -> str:
    value = fields.get(key, "").strip()
    if not value:
        errors.append(f"Falta {key}.")
    return value


def parse(fields: dict[str, str]) -> tuple[dict, dict]:
    errors = []
    course_title = required(fields, "course.title", errors)
    course_code = required(fields, "course.code", errors)
    course_program = required(fields, "course.program", errors)
    course_competency = required(fields, "course.competency", errors)
    unit_title = required(fields, "course.unit_title", errors)
    unit_competency = required(fields, "course.unit_competency", errors)
    teacher_name = required(fields, "course.teacher_name", errors)
    assignment_title = required(fields, "assignment.title", errors)
    case_study = required(fields, "assignment.context", errors)
    modality = required(fields, "assignment.modality", errors)
    report_scope_raw = required(fields, "assignment.report_scope", errors).lower()
    report_scope = {"equipo": "team", "team": "team", "individual": "individual"}.get(report_scope_raw)
    if report_scope_raw and not report_scope: errors.append("assignment.report_scope debe ser Equipo o Individual.")
    axes = items(required(fields, "assignment.axes", errors))
    goals = items(required(fields, "assignment.goals", errors))
    report_look_for = items(required(fields, "assignment.report_look_for", errors))
    individual_look_for = items(fields.get("assignment.individual_look_for", ""))
    individual_required_raw = fields.get("assignment.individual_required", "").strip().lower()
    if individual_required_raw and individual_required_raw not in {"sí", "si", "no", "true", "false", "1", "0"}:
        errors.append("assignment.individual_required debe ser Sí o No.")
    course_id = fields.get("course.id") or slug(f"{course_code}-{course_title}")
    assignment_id = fields.get("assignment.id") or slug(f"{course_id}-{assignment_title}")
    version = fields.get("assignment.version") or "1.0.0"
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{2,79}", course_id): errors.append("course.id debe tener 3 a 80 caracteres minúsculos, números o guiones.")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{2,99}", assignment_id): errors.append("assignment.id debe tener 3 a 100 caracteres minúsculos, números o guiones.")
    if not re.fullmatch(r"\d+\.\d+\.\d+", version): errors.append("assignment.version debe usar número mayor.menor.parche.")
    if not axes: errors.append("Debe haber al menos un eje; usa General si no hay ejes.")
    if not goals: errors.append("Debe haber al menos un objetivo de aprendizaje.")
    if not report_look_for: errors.append("Describe qué partes del reporte se esperan.")

    topic_numbers = sorted({int(m.group(1)) for key in fields if (m := re.fullmatch(r"topic\.(\d+)\.[a-z_]+", key)) and fields[key]})
    topics, oral = [], []
    if not topic_numbers: errors.append("Falta al menos un tema de conocimiento.")
    for number in topic_numbers:
        prefix = f"topic.{number}."
        def get(name: str) -> str: return required(fields, prefix + name, errors)
        title = get("title")
        topic_id = fields.get(prefix + "id") or slug(title)
        weight_text = get("weight")
        try: weight = int(weight_text)
        except ValueError: weight = 0; errors.append(f"{prefix}weight debe ser entero.")
        if weight < 1 or weight > 100: errors.append(f"{prefix}weight debe estar entre 1 y 100.")
        sources = items(get("sources"))
        if not sources or any(item not in {"report", "individual_log"} for item in sources): errors.append(f"{prefix}sources sólo acepta report o individual_log.")
        lenses = items(get("lenses"))
        if not lenses or any(item not in LENSES for item in lenses): errors.append(f"{prefix}lenses contiene una dimensión desconocida.")
        topic = {
            "criterion_id": topic_id, "title": title, "weight": weight,
            "core_understanding": get("core"), "why_relevant": get("why"), "question_focus": get("focus"),
            "artifact_sources": sources, "artifact_cues": items(fields.get(prefix + "cues", "")),
            "evidence_to_find": items(get("evidence")), "decisions_to_probe": items(get("decisions")),
            "reflection_lenses": lenses, "acceptable_variations": items(fields.get(prefix + "alternatives", "")),
            "avoid_assuming": items(fields.get(prefix + "avoid", "")),
        }
        if len(topic["core_understanding"]) < 20: errors.append(f"{prefix}core necesita al menos 20 caracteres.")
        if len(topic["why_relevant"]) < 10: errors.append(f"{prefix}why necesita al menos 10 caracteres.")
        if len(topic["question_focus"]) < 10: errors.append(f"{prefix}focus necesita al menos 10 caracteres.")
        if not topic["evidence_to_find"]: errors.append(f"{prefix}evidence debe nombrar evidencia del trabajo.")
        if not topic["decisions_to_probe"]: errors.append(f"{prefix}decisions debe nombrar una decisión a explorar.")
        topics.append(topic)
        oral.append({"id": topic_id, "label": title, "weight": weight, "anchor": get("anchor")})
    if sum(topic["weight"] for topic in topics) != 100: errors.append("Los pesos de los temas deben sumar 100.")
    if len({topic["criterion_id"] for topic in topics}) != len(topics): errors.append("Los identificadores de tema deben ser únicos.")
    if any(not re.fullmatch(r"[a-z0-9][a-z0-9-]*", topic["criterion_id"]) for topic in topics): errors.append("Los identificadores de tema sólo aceptan minúsculas, números y guiones.")
    try: extras = int(fields.get("assignment.extra_questions") or "3")
    except ValueError: extras = -1
    try: per_topic = int(fields.get("assignment.followups_per_topic") or "2")
    except ValueError: per_topic = -1
    if not 0 <= extras <= 10: errors.append("assignment.extra_questions debe estar entre 0 y 10.")
    if not 0 <= per_topic <= 5: errors.append("assignment.followups_per_topic debe estar entre 0 y 5.")
    if errors: raise ValueError("\n".join(errors))

    course = {
        "schema_version": "agora-course-v1", "course_id": course_id, "title": course_title,
        "code": course_code, "program": course_program,
        "instructors": [{"id": slug(teacher_name), "name": teacher_name}],
        "course_competency": course_competency,
        "unit": {"id": slug(unit_title), "title": unit_title, "competency": unit_competency, "steps": []},
        "source": fields.get("course.source") or "Ficha docente Ágora",
    }
    assignment = {
        "schema_version": "agora-assignment-v2", "assignment_id": assignment_id, "version": version,
        "course_id": course_id, "title": assignment_title, "case_study": case_study,
        "modality": modality, "principle": fields.get("assignment.principle") or "La IA pregunta para observar comprensión; no da respuestas durante la defensa.",
        "source": fields.get("assignment.source") or "Ficha docente Ágora",
        "axes": axes, "learning_goals": goals,
        "artifact_expectations": {
            "report": {"scope": report_scope, "required": True, "look_for": report_look_for},
            "individual_log": {"scope": "individual", "required": individual_required_raw in {"sí", "si", "true", "1"}, "look_for": individual_look_for},
        },
        "knowledge_topics": topics, "oral_rubric": oral, "report_rubric": [],
        "interview_policy": {
            "target_questions": len(topics), "max_questions": len(topics) + extras,
            "max_followups_per_topic": per_topic,
            "style": "Curioso, breve y neutral; una pregunta por turno basada en la entrega o en la respuesta previa.",
            "prohibitions": ["No corregir ni calificar en voz alta", "No enseñar ni sugerir respuestas", "No felicitar por aparente acierto", "No atribuir al estudiante una decisión colectiva sin preguntarlo", "No inferir conocimiento desde rostro o voz"],
        },
        "question_generation": {
            "selection_rule": "Elegir una decisión o evidencia concreta del archivo por tema; si falta, preguntar por el proceso sin inventar hechos.",
            "one_question_at_a_time": True, "no_expected_answer_in_question": True,
            "no_correction_during_interview": True,
        },
    }
    return course, assignment


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("docx", type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--force", action="store_true", help="Sobrescribir JSON existentes en el directorio indicado")
    args = parser.parse_args()
    try:
        course, assignment = parse(fields_from_docx(args.docx))
        outputs = [args.output_dir / "courses" / f"{course['course_id']}.json", args.output_dir / "assignments" / f"{assignment['assignment_id']}.json"]
        existing = [str(path) for path in outputs if path.exists()]
        if existing and not args.force: raise ValueError("Los archivos ya existen; usa otra carpeta o --force:\n" + "\n".join(existing))
        for path, data in zip(outputs, (course, assignment)):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(json.dumps({"course": str(outputs[0]), "assignment": str(outputs[1]), "topics": len(assignment["knowledge_topics"])}, ensure_ascii=False))
        return 0
    except (OSError, zipfile.BadZipFile, KeyError, ValueError) as error:
        print(f"No se generó JSON: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
