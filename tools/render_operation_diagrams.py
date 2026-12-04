"""Render shareable PNG diagrams for the Ágora pilot."""

from pathlib import Path
import math

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "imagenes"
OUT.mkdir(exist_ok=True)

FONT = "/System/Library/Fonts/Supplemental/Arial.ttf"
BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"

NAVY = "#15253D"
BLUE = "#2258A5"
TEAL = "#087F78"
GOLD = "#B76A12"
PALE = "#F5F8FC"
LINE = "#D8E2EF"
MUTED = "#53657D"
WHITE = "#FFFFFF"


def f(size, bold=False):
    return ImageFont.truetype(BOLD if bold else FONT, size)


def text(draw, xy, value, size=32, fill=NAVY, bold=False, anchor=None):
    draw.text(xy, value, font=f(size, bold), fill=fill, anchor=anchor)


def wrap(draw, value, size, max_width, bold=False):
    lines = []
    for paragraph in value.split("\n"):
        words = paragraph.split()
        if not words:
            lines.append("")
            continue
        line = words[0]
        for word in words[1:]:
            candidate = line + " " + word
            if draw.textbbox((0, 0), candidate, font=f(size, bold))[2] <= max_width:
                line = candidate
            else:
                lines.append(line)
                line = word
        lines.append(line)
    return lines


def lines(draw, xy, value, size=30, fill=MUTED, width=400, gap=8, bold=False):
    x, y = xy
    for line in wrap(draw, value, size, width, bold):
        text(draw, (x, y), line, size, fill, bold)
        y += size + gap
    return y


def canvas(width, height, subtitle, title, audience):
    im = Image.new("RGB", (width, height), WHITE)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, width, 14), fill=BLUE)
    text(d, (100, 66), "ÁGORA", 25, BLUE, True)
    text(d, (width - 100, 66), audience.upper(), 24, MUTED, True, "ra")
    text(d, (100, 112), title, 64, NAVY, True)
    lines(d, (102, 193), subtitle, 27, MUTED, width - 205)
    return im, d


def section(d, xy, label, color=BLUE):
    x, y = xy
    d.rounded_rectangle((x, y, x + 58, y + 48), radius=13, fill=color)
    text(d, (x + 29, y + 23), label[0], 24, WHITE, True, "mm")
    text(d, (x + 75, y + 8), label[1], 32, NAVY, True)


def card(d, box, number, title, body, accent=BLUE, fill=PALE, title_size=34, body_size=27):
    x0, y0, x1, y1 = box
    d.rounded_rectangle(box, radius=24, fill=fill, outline=LINE, width=3)
    d.rounded_rectangle((x0, y0, x0 + 10, y1), radius=5, fill=accent)
    if number:
        d.ellipse((x0 + 28, y0 + 29, x0 + 80, y0 + 81), fill=accent)
        text(d, (x0 + 54, y0 + 54), number, 25, WHITE, True, "mm")
        tx = x0 + 100
    else:
        tx = x0 + 36
    ty = y0 + 33
    ty = lines(d, (tx, ty), title, title_size, NAVY, x1 - tx - 30, 3, True)
    lines(d, (x0 + 38, ty + 21), body, body_size, MUTED, x1 - x0 - 78, 7)


def arrow(d, start, end, color=BLUE, width=5, head=15):
    x0, y0 = start
    x1, y1 = end
    theta = math.atan2(y1 - y0, x1 - x0)
    px, py = x1 - head * math.cos(theta), y1 - head * math.sin(theta)
    d.line((x0, y0, px, py), fill=color, width=width)
    side = head * 0.55
    a = (px + side * math.sin(theta), py - side * math.cos(theta))
    b = (px - side * math.sin(theta), py + side * math.cos(theta))
    d.polygon([(x1, y1), a, b], fill=color)


def footer(d, width, y, note):
    d.line((100, y, width - 100, y), fill=LINE, width=2)
    lines(d, (100, y + 28), note, 23, MUTED, width - 200, 5)


def teacher():
    w, h = 2080, 1600
    im, d = canvas(w, h, "Flujo de preparación, defensa y revisión académica", "Operación para el docente", "Guía docente")
    margin, gap = 100, 32
    cw = (w - 2 * margin - 2 * gap) // 3
    xs = [margin + i * (cw + gap) for i in range(3)]
    section(d, (100, 270), ("1", "Preparar la actividad"))
    y0, y1 = 340, 555
    card(d, (xs[0], y0, xs[0] + cw, y1), "1", "Ficha Word", "El docente define materia, trabajo, temas relevantes y criterios.")
    card(d, (xs[1], y0, xs[1] + cw, y1), "2", "Conversión", "La skill valida campos y pesos; crea los JSON de materia y actividad.")
    card(d, (xs[2], y0, xs[2] + cw, y1), "3", "Revisión", "El docente revisa el JSON. Ágora lo carga al iniciar.")
    for i in range(2):
        arrow(d, (xs[i] + cw + 3, 447), (xs[i + 1] - 6, 447))
    section(d, (100, 635), ("2", "Recibir y entrevistar"), TEAL)
    y0, y1 = 705, 920
    card(d, (xs[0], y0, xs[0] + cw, y1), "4", "Entrega", "El alumno vincula reporte, bitácora individual y sus datos.", TEAL)
    card(d, (xs[1], y0, xs[1] + cw, y1), "5", "Defensa oral", "La IA pregunta por comprensión y decisiones, sin dar respuestas ni corregir.", TEAL)
    card(d, (xs[2], y0, xs[2] + cw, y1), "6", "Registro", "Se guardan diálogo, audio y video; al final, la encuesta de experiencia.", TEAL)
    for i in range(2):
        arrow(d, (xs[i] + cw + 3, 812), (xs[i + 1] - 6, 812), TEAL)
    section(d, (100, 1000), ("3", "Revisar el aprendizaje"), GOLD)
    y0, y1 = 1070, 1290
    card(d, (xs[0], y0, xs[0] + cw, y1), "7", "Abrir /admin", "El docente revisa entrega, diálogo, video y encuesta.", GOLD)
    card(d, (xs[1], y0, xs[1] + cw, y1), "8", "Valoración propuesta", "La IA cita respuestas y aplica criterios; si falta evidencia, pide revisión humana.", GOLD)
    card(d, (xs[2], y0, xs[2] + cw, y1), "9", "Revisión docente", "El maestro registra su revisión y decide la valoración académica.", GOLD)
    for i in range(2):
        arrow(d, (xs[i] + cw + 3, 1180), (xs[i + 1] - 6, 1180), GOLD)
    d.rounded_rectangle((100, 1335, w - 100, 1450), radius=22, fill="#EAF6F3")
    text(d, (132, 1360), "Análisis de rostro y voz: opcional y posterior", 31, TEAL, True)
    lines(d, (132, 1404), "Sólo si el estudiante lo autoriza; no forma parte de la nota.", 25, MUTED, w - 264)
    footer(d, w, 1485, "Piloto local: la ficha Word se convierte con una skill. La valoración oral requiere calibración docente antes de una calificación oficial.")
    return im


def student():
    w, h = 2080, 1960
    im, d = canvas(w, h, "Tu defensa se basa en lo que entregaste y en lo que explicas", "Recorrido para el alumno", "Guía del estudiante")
    left, right = 100, 1980
    card(d, (left, 275, right, 425), "1", "Selecciona tu actividad", "Elige materia, docente y trabajo. Identifícate con nombre y matrícula.", BLUE, title_size=33, body_size=27)
    arrow(d, (1040, 430), (1040, 485))
    text(d, (100, 485), "2   Vincula tu entrega", 34, NAVY, True)
    mid = 1040
    card(d, (100, 548, mid - 17, 728), None, "Si aún no está registrada", "Sube el reporte y, cuando corresponda, tu bitácora individual.", TEAL, "#F1FAF8", 32, 27)
    card(d, (mid + 17, 548, right, 728), None, "Si ya está registrada", "Búscala por nombre y matrícula; después elige la entrega correcta.", TEAL, "#F1FAF8", 32, 27)
    arrow(d, (540, 735), (900, 790), TEAL)
    arrow(d, (1540, 735), (1180, 790), TEAL)
    card(d, (left, 800, right, 945), "3", "Lee y acepta", "La pantalla explica grabación y uso de datos. El análisis facial y vocal es opcional.", BLUE, title_size=33, body_size=27)
    arrow(d, (1040, 952), (1040, 1005))
    card(d, (left, 1015, right, 1160), "4", "Prueba tus dispositivos", "Permite cámara y micrófono y comprueba la vista previa. Aún no se graba.", BLUE, title_size=33, body_size=27)
    arrow(d, (1040, 1167), (1040, 1220))
    card(d, (left, 1230, right, 1375), "5", "Lee las instrucciones", "Una pantalla aparte explica las preguntas y anuncia el botón que inicia la grabación.", BLUE, title_size=33, body_size=27)
    arrow(d, (1040, 1382), (1040, 1435))
    card(d, (left, 1445, right, 1590), "6", "Inicia y responde", "Al pulsar el botón final empiezan la entrevista y la grabación. Puedes pensar y hacer pausas.", TEAL, "#F1FAF8", 33, 27)
    arrow(d, (1040, 1597), (1040, 1650), TEAL)
    card(d, (left, 1660, right, 1805), "7", "Encuesta y cierre", "Se detiene la grabación. Respondes siete afirmaciones; no afectan la nota.", GOLD, "#FFF8EE", 33, 27)
    footer(d, w, 1840, "Ágora no te da pistas ni una calificación durante la entrevista. La grabación empieza sólo después del último clic.")
    return im


def architecture():
    w, h = 2300, 1570
    im, d = canvas(w, h, "Qué componente hace cada paso en el piloto local", "Arquitectura de operación", "Mapa técnico")
    x1, x2, x3 = 100, 845, 1590
    cw = 610
    section(d, (100, 278), ("1", "Configuración docente"))
    card(d, (x1, 350, x1 + cw, 560), None, "Ficha Word", "Define materia, actividad, temas y criterios.", BLUE)
    card(d, (x2, 350, x2 + cw, 560), None, "Skill de conversión", "Valida y genera los JSON sin inventar decisiones docentes.", BLUE)
    card(d, (x3, 350, x3 + cw, 560), None, "JSON de Ágora", "Materia, actividad, mapa de conocimientos y reglas de pregunta.", BLUE)
    arrow(d, (x1 + cw + 8, 455), (x2 - 9, 455))
    arrow(d, (x2 + cw + 8, 455), (x3 - 9, 455))
    d.line((1895, 565, 1895, 615, 1150, 615, 1150, 725), fill=TEAL, width=5, joint="curve")
    d.polygon([(1150, 735), (1136, 713), (1164, 713)], fill=TEAL)

    section(d, (100, 660), ("2", "Defensa y registro"), TEAL)
    card(d, (x1, 735, x1 + cw, 970), None, "Navegador del alumno", "Vincula entrega, acepta grabación, prueba dispositivos e inicia la entrevista.", TEAL, "#F1FAF8")
    card(d, (x2, 735, x2 + cw, 970), None, "Servidor Node.js", "Vincula entrega y sesión, extrae texto, guarda turnos y valida citas.", TEAL, "#F1FAF8")
    card(d, (x3, 735, x3 + cw, 970), None, "Modelos de OpenAI", "GPT-6 Sol planea y valora; Realtime-2 pronuncia; gpt-live-transcribe pasa voz a texto.", TEAL, "#F1FAF8")
    arrow(d, (x1 + cw + 8, 850), (x2 - 9, 850), TEAL)
    arrow(d, (x2 + cw + 8, 850), (x3 - 9, 850), TEAL)
    arrow(d, (1150, 980), (1150, 1048), GOLD)

    section(d, (100, 1065), ("3", "Revisión posterior"), GOLD)
    card(d, (x1, 1140, x1 + cw, 1360), None, "Archivos locales", "Entregas, turnos, audio, video, encuesta y valoración.", GOLD, "#FFF8EE")
    card(d, (x2, 1140, x2 + cw, 1360), None, "Panel /admin", "Revisa evidencia y encuesta; registra la revisión docente.", GOLD, "#FFF8EE")
    card(d, (x3, 1140, x3 + cw, 1360), None, "Análisis opcional", "Scripts de paciente simulado: señales de rostro y voz, fuera de la nota.", GOLD, "#FFF8EE")
    arrow(d, (x1 + cw + 8, 1250), (x2 - 9, 1250), GOLD)
    footer(d, w, 1415, "Los archivos y el servidor están en la máquina local. No hay conexión institucional, base de datos ni publicación automática de notas.")
    return im


if __name__ == "__main__":
    for name, builder in [
        ("agora-docente.png", teacher),
        ("agora-estudiante.png", student),
        ("agora-arquitectura.png", architecture),
    ]:
        image = builder()
        target = OUT / name
        image.save(target, optimize=True)
        print(target)
