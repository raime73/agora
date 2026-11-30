#!/usr/bin/env python3
"""Construye la ficha Word editable para crear una actividad Ágora."""

from pathlib import Path
from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "docs" / "PLANTILLA_DOCENTE_AGORA.docx"


def shade(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def field_table(doc, rows, show_hints=True):
    table = doc.add_table(rows=0, cols=2)
    table.style = "Table Grid"
    table.columns[0].width = Inches(2.45)
    table.columns[1].width = Inches(4.75)
    for label, code, hint, optional in rows:
        cells = table.add_row().cells
        cells[0].width = Inches(2.45)
        cells[1].width = Inches(4.75)
        cells[0].vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        cells[1].vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        shade(cells[0], "EAF0F1")
        p = cells[0].paragraphs[0]
        r = p.add_run(label)
        r.bold = True
        r.font.size = Pt(9)
        r = p.add_run(f"\n[{code}]")
        r.font.size = Pt(7)
        r.font.color.rgb = RGBColor(85, 104, 111)
        p2 = cells[1].paragraphs[0]
        r = p2.add_run("Opcional" if optional else "Escriba aquí")
        r.font.color.rgb = RGBColor(110, 120, 126)
        r.italic = True
        r.font.size = Pt(9)
        if hint and show_hints:
            p3 = cells[0].add_paragraph()
            r = p3.add_run(hint)
            r.font.color.rgb = RGBColor(95, 105, 111)
            r.font.size = Pt(7.5)
    doc.add_paragraph()


def main():
    doc = Document()
    sec = doc.sections[0]
    sec.top_margin = Inches(0.65)
    sec.bottom_margin = Inches(0.65)
    sec.left_margin = Inches(0.68)
    sec.right_margin = Inches(0.68)
    styles = doc.styles
    styles["Normal"].font.name = "Aptos"
    styles["Normal"].font.size = Pt(9)
    styles["Normal"].paragraph_format.space_after = Pt(5)
    styles["Title"].font.name = "Aptos Display"
    styles["Title"].font.size = Pt(22)
    styles["Title"].font.bold = True
    styles["Title"].font.color.rgb = RGBColor(0, 0, 0)
    title_border = styles["Title"]._element.get_or_add_pPr().find(qn("w:pBdr"))
    if title_border is not None:
        styles["Title"]._element.get_or_add_pPr().remove(title_border)
    for name, size in (("Heading 1", 15), ("Heading 2", 11)):
        styles[name].font.name = "Aptos Display"
        styles[name].font.size = Pt(size)
        styles[name].font.bold = True
        styles[name].font.color.rgb = RGBColor(25, 63, 69)
        styles[name].paragraph_format.space_before = Pt(11)
        styles[name].paragraph_format.space_after = Pt(5)

    doc.add_paragraph("Ficha docente para configurar una defensa oral en Ágora", "Title")
    doc.add_paragraph("Complete esta ficha para indicar qué conocimientos quiere observar en el trabajo y en la explicación del estudiante. La conversión a JSON conserva sus decisiones; si falta información esencial, se detendrá y señalará los campos pendientes.")
    doc.add_paragraph("Cómo llenarla", "Heading 1")
    doc.add_paragraph("Reemplace ‘Escriba aquí’ en la segunda columna. En campos que admiten varios elementos, sepárelos con punto y coma. Deje ‘Opcional’ si no aplica. Hay seis bloques de tema; deje vacíos los que no use. Si necesita más, solicite ampliar la plantilla. Los pesos de los temas usados deben sumar 100.")
    doc.add_paragraph("Defina qué comprensión espera observar, pero no escriba una respuesta que la IA deba decir al alumno. Ágora usará estas indicaciones para elegir preguntas breves sobre decisiones y evidencias del archivo, sin corregir ni dar pistas durante la entrevista.")

    doc.add_paragraph("1 Materia y docente", "Heading 1")
    field_table(doc, [
        ("Nombre de la materia", "course.title", "Ejemplo: Urbanismo II", False),
        ("Clave de la materia", "course.code", "Ejemplo: ARC-1039", False),
        ("Programa o carrera", "course.program", "Ejemplo: Arquitectura", False),
        ("Competencia de la materia", "course.competency", "Explique qué debe poder hacer el alumno en la materia.", False),
        ("Unidad o módulo", "course.unit_title", "Nombre de la unidad relacionada con este trabajo.", False),
        ("Competencia de la unidad", "course.unit_competency", "Capacidad que esta actividad debe poner en juego.", False),
        ("Nombre del docente", "course.teacher_name", "Nombre que verá el alumno en el catálogo.", False),
        ("Identificador de materia", "course.id", "Opcional; manténgalo estable si la materia ya existe en Ágora.", True),
        ("Fuente del programa", "course.source", "Opcional; programa, año o enlace interno.", True),
    ])

    doc.add_page_break()
    doc.add_paragraph("2 Actividad y entrega", "Heading 1")
    field_table(doc, [
        ("Nombre de la actividad", "assignment.title", "Nombre que seleccionará el alumno.", False),
        ("Caso o contexto", "assignment.context", "Lugar, problema, escenario o situación de aplicación.", False),
        ("Modalidad", "assignment.modality", "Indique si el trabajo es individual o en equipo y si la defensa es individual.", False),
        ("Autoría del reporte", "assignment.report_scope", "Escriba Equipo o Individual para indicar de quién es el archivo principal.", False),
        ("Ejes o variantes", "assignment.axes", "Separe con ;. Si no hay variantes, escriba General.", False),
        ("Objetivos de aprendizaje", "assignment.goals", "Separe con ;. Incluya lo que debe comprender y para qué sirve.", False),
        ("Partes del reporte", "assignment.report_look_for", "Separe con ;. Describa qué encontrará Ágora en el archivo principal.", False),
        ("Bitácora individual", "assignment.individual_look_for", "Opcional; separe con ; qué debe contener si se entrega aparte.", True),
        ("¿Archivo individual obligatorio?", "assignment.individual_required", "Escriba Sí o No. Ágora exigirá el archivo si indica Sí.", True),
        ("Principio de la actividad", "assignment.principle", "Opcional; idea que guía el aprendizaje auténtico.", True),
        ("Fuente de la consigna", "assignment.source", "Opcional; fecha, versión o documento de origen.", True),
        ("Identificador de actividad", "assignment.id", "Opcional; manténgalo estable sólo dentro de una misma versión.", True),
        ("Versión", "assignment.version", "Opcional; ejemplo 1.0.0.", True),
        ("Repreguntas adicionales", "assignment.extra_questions", "Opcional; número total adicional, de 0 a 10. Por defecto 3.", True),
        ("Repreguntas por tema", "assignment.followups_per_topic", "Opcional; de 0 a 5. Por defecto 2.", True),
    ])

    doc.add_page_break()
    doc.add_paragraph("3 Mapa de conocimientos", "Heading 1")
    doc.add_paragraph("Complete un bloque por conocimiento que merezca una pregunta propia. Describa el razonamiento que quiere observar, dónde podría aparecer en la entrega y qué decisión debe explicar el alumno. Los ejemplos o alternativas válidas orientan la valoración posterior; no se leen como pistas en la entrevista.")
    for number in range(1, 7):
        if number > 1:
            doc.add_page_break()
        doc.add_paragraph(f"Tema {number}", "Heading 2")
        prefix = f"topic.{number}."
        field_table(doc, [
            ("Nombre del conocimiento", prefix + "title", "Ejemplo: distinguir una hipótesis de un dato verificado.", False),
            ("Identificador breve", prefix + "id", "Opcional; si queda vacío se deriva del nombre.", True),
            ("Peso oral", prefix + "weight", "Número entero. La suma de todos los temas usados debe ser 100.", False),
            ("Comprensión esencial", prefix + "core", "¿Qué debe entender, más allá de repetir un concepto?", False),
            ("Por qué importa", prefix + "why", "¿Para qué sirve este conocimiento en la tarea o en otro contexto?", False),
            ("Foco de la pregunta", prefix + "focus", "Describa qué decisión o razonamiento conviene explorar; no redacte la pregunta final.", False),
            ("Archivo donde buscar", prefix + "sources", "report; individual_log. Use los códigos indicados y sepárelos con ;.", False),
            ("Pistas de localización", prefix + "cues", "Opcional; títulos, términos o secciones del trabajo; separe con ;.", True),
            ("Evidencia en la entrega", prefix + "evidence", "¿Qué tablas, citas, datos o decisiones podrían servir de ancla? Separe con ;.", False),
            ("Decisiones a explicar", prefix + "decisions", "¿Qué elección, descarte, comparación o cambio puede defender? Separe con ;.", False),
            ("Dimensiones de reflexión", prefix + "lenses", "Elija entre fundamento; verificación; conexión; alternativa; consecuencia; límite; transferencia; revisión; autoría.", False),
            ("Alternativas defendibles", prefix + "alternatives", "Opcional; distintas respuestas razonables si se justifican.", True),
            ("Supuestos que se deben evitar", prefix + "avoid", "Opcional; cosas que la IA no debe atribuir al alumno o al trabajo.", True),
            ("Evidencia oral suficiente", prefix + "anchor", "¿Qué explicación mostraría comprensión? No redacte una respuesta modelo.", False),
        ], show_hints=False)
    doc.add_paragraph("Revisión antes de convertir", "Heading 1")
    doc.add_paragraph("Compruebe que los pesos sumen 100, que cada tema describa una comprensión distinta y que los campos de evidencia y decisión puedan relacionarse con el trabajo que realmente se pidió.")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    main()
