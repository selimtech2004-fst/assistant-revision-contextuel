"""
Identité SYNEL : fabrique le logo (piste B « L'appui » : la page de cahier et l'écran s'appuient l'un sur l'autre)
et les icônes de l'application à partir d'une seule géométrie.

Écrit :
  public/marque/synel-logo.svg            logo complet (symbole + « SYNEL » en Archivo, vectorisé), fond clair
  public/marque/synel-logo-clair.svg      logo complet, version claire pour fond sombre
  public/marque/synel-symbole.svg         symbole seul, fond clair
  public/marque/synel-symbole-clair.svg   symbole seul, fond sombre
  public/marque/synel-symbole-petit.svg   symbole simplifié pour 16–24 px (favicon)
  public/favicon.ico (16, 32, 48), public/icones/icone-32.png, -192, -512, -masquable-512, -apple-180.png
  src/app/ui/logo/logo.html               gabarit du composant <app-logo> : couleurs par classes (variables du mode)
  docs/logo/synel-versions.png            planche des trois versions (README, rapport, slides)

Les PNG sont rendus par Chrome sans interface (--headless), le .ico assemblé avec Pillow.
Lancer avec un Python qui a fontTools et Pillow :  py -3.13 scripts/logo/fabriquer.py
"""

from __future__ import annotations

import math
import os
import pathlib
import subprocess
import tempfile

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image

RACINE = pathlib.Path(__file__).resolve().parents[2]
POLICE = RACINE / "src/styles/fonts/Archivo-wdth-wght.ttf"
MARQUE = RACINE / "public/marque"
ICONES = RACINE / "public/icones"
CHROME = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")

ENCRE, PAPIER, BLEU, ROUGE = "#16181D", "#FBFBF8", "#1F4FD1", "#E5484D"
BLEU_CLAIR = "#8FB0FF"

# Couleurs des deux versions : trait de la page, fond de la page, marge, lignes Seyès, écran, lignes de l'écran.
CLAIR_SUR_PAPIER = dict(trait=ENCRE, page=PAPIER, marge=ROUGE, lignes=BLEU, ecran=BLEU, texte_ecran=PAPIER, mot=ENCRE)
CLAIR_SUR_NUIT = dict(trait=PAPIER, page="none", marge=ROUGE, lignes=BLEU_CLAIR, ecran=BLEU_CLAIR, texte_ecran=ENCRE, mot=PAPIER)

# --- Géométrie (grille de 48) -------------------------------------------------------------------
# Deux fiches posées en « Λ », comme un château de cartes : chacune repose sur son coin intérieur et
# s'incline vers l'autre ; en haut, l'écran s'appuie sur l'épaule de la page.
ANGLE = 16  # degrés
SOL = 43.0
H = 32.5
ECART_BAS = 13.5  # entre les deux coins d'appui
PAGE = dict(x=24 - ECART_BAS / 2 - 14.0, l=14.0, rx=2.5)  # coin bas droit (pivot) en x + l
ECRAN = dict(x=24 + ECART_BAS / 2, l=14.6, rx=3.6)  # coin bas gauche (pivot) en x
TRAIT = 3.0
ECART = 1.6  # jour entre l'écran et la page (masque)


def n(v: float) -> str:
    return f"{v:.2f}".rstrip("0").rstrip(".")


def tourner(px, py, cx, cy, deg):
    a = math.radians(deg)
    dx, dy = px - cx, py - cy
    return cx + dx * math.cos(a) - dy * math.sin(a), cy + dx * math.sin(a) + dy * math.cos(a)


def boite_symbole():
    """Encombrement du symbole (traits compris), pour le centrer dans les 48 unités."""
    xs, ys = [], []
    px, ex = PAGE["x"] + PAGE["l"], ECRAN["x"]
    m = TRAIT / 2
    for cx, cy in [(PAGE["x"] - m, SOL - H - m), (px + m, SOL - H - m), (PAGE["x"] - m, SOL + m), (px + m, SOL + m)]:
        x, y = tourner(cx, cy, px, SOL, ANGLE)
        xs.append(x)
        ys.append(y)
    for cx, cy in [(ex, SOL - H), (ex + ECRAN["l"], SOL - H), (ex, SOL), (ex + ECRAN["l"], SOL)]:
        x, y = tourner(cx, cy, ex, SOL, -ANGLE)
        xs.append(x)
        ys.append(y)
    return min(xs), min(ys), max(xs), max(ys)


def symbole(c: dict | None, ident: str, petit: bool = False) -> str:
    """Le symbole (contenu d'un <svg viewBox="0 0 48 48">). `ident` : identifiant du masque, unique dans la page.
    Sans couleurs (`c` None) : gabarit Angular, une classe par rôle et l'identifiant du masque lié (`idMasque`)."""

    def peint(role: str, propriete: str = "fill") -> str:
        return f'class="{role}"' if c is None else f'{propriete}="{c[role]}"'

    def page_peinte() -> str:
        return 'class="page"' if c is None else f'fill="{c["page"]}" stroke="{c["trait"]}"'

    id_masque = '[attr.id]="idMasque"' if c is None else f'id="{ident}"'
    ref_masque = '[attr.mask]="refMasque"' if c is None else f'mask="url(#{ident})"'
    x0, y0, x1, y1 = boite_symbole()
    dx, dy = 24 - (x0 + x1) / 2, 24 - (y0 + y1) / 2
    px, ex = PAGE["x"] + PAGE["l"], ECRAN["x"]
    rot_page = f"rotate({ANGLE} {n(px)} {n(SOL)})"
    rot_ecran = f"rotate({-ANGLE} {n(ex)} {n(SOL)})"
    haut = SOL - H
    trait = 4.0 if petit else TRAIT
    ecran_rect = f'x="{n(ex)}" y="{n(haut)}" width="{n(ECRAN["l"])}" height="{n(H)}" rx="{n(ECRAN["rx"])}"'
    # Page : contour, marge rouge, lignes Seyès (une seule en petit).
    gx = PAGE["x"]
    marge_x = gx + (4.2 if petit else 3.8)
    lignes = [haut + 17] if petit else [haut + 10.5, haut + 16, haut + 21.5]
    page = [
        f'<rect x="{n(gx)}" y="{n(haut)}" width="{n(PAGE["l"])}" height="{n(H)}" rx="{n(PAGE["rx"])}" '
        f'{page_peinte()} stroke-width="{n(trait)}"/>',
        f'<line x1="{n(marge_x)}" y1="{n(haut + trait / 2)}" x2="{n(marge_x)}" y2="{n(SOL - trait / 2)}" '
        f'{peint("marge", "stroke")} stroke-width="{3 if petit else 2}"/>',
    ]
    for y in lignes:
        page.append(
            f'<line x1="{n(marge_x + 3)}" y1="{n(y)}" x2="{n(px - 3.2)}" y2="{n(y)}" {peint("lignes", "stroke")} '
            f'stroke-width="{3 if petit else 2}" stroke-linecap="round"/>'
        )
    # Écran : bleu plein, deux lignes de texte (une en petit).
    lx = ex + 3.8
    texte = [(haut + 9, ex + ECRAN["l"] - 3.8)] if petit else [(haut + 8.5, ex + ECRAN["l"] - 3.6), (haut + 14, ex + 9.4)]
    ecran = [f'<rect {ecran_rect} {peint("ecran")}/>']
    for y, fin in texte:
        ecran.append(
            f'<line x1="{n(lx)}" y1="{n(y)}" x2="{n(fin)}" y2="{n(y)}" {peint("texte-ecran" if c is None else "texte_ecran", "stroke")} '
            f'stroke-width="{3 if petit else 2.2}" stroke-linecap="round"/>'
        )
    # Le jour entre les deux fiches est un masque : il reste juste sur n'importe quel fond.
    masque = (
        f'<mask {id_masque} maskUnits="userSpaceOnUse" x="-4" y="-4" width="56" height="56">'
        f'<rect x="-4" y="-4" width="56" height="56" fill="#fff"/>'
        f'<rect {ecran_rect} transform="{rot_ecran}" fill="#000" stroke="#000" stroke-width="{n(ECART * 2)}"/>'
        f"</mask>"
    )
    return (
        f"<defs>{masque}</defs>"
        f'<g transform="translate({n(dx)} {n(dy)})">'
        f'<g {ref_masque}><g transform="{rot_page}">{"".join(page)}</g></g>'
        f'<g transform="{rot_ecran}">{"".join(ecran)}</g>'
        f"</g>"
    )


# --- Mot « SYNEL » en Archivo, vectorisé ---------------------------------------------------------
GRAISSE, LARGEUR, ESPACEMENT = 800, 92, 30  # espacement en unités de la police (1000 par cadratin)


def mot_synel():
    police = instantiateVariableFont(TTFont(POLICE), {"wght": GRAISSE, "wdth": LARGEUR})
    glyphes = police.getGlyphSet()
    cmap = police.getBestCmap()
    hmtx = police["hmtx"]
    cap = police["OS/2"].sCapHeight
    x, chemins = 0, []
    for lettre in "SYNEL":
        nom = cmap[ord(lettre)]
        stylo = SVGPathPen(glyphes, ntos=lambda v: n(v))
        glyphes[nom].draw(TransformPen(stylo, (1, 0, 0, -1, x, cap)))
        chemins.append(stylo.getCommands())
        x += hmtx[nom][0] + ESPACEMENT
    return "".join(chemins), x - ESPACEMENT, cap


def logo_complet(c: dict, ident: str, titre: str) -> str:
    """Symbole de 48 + « SYNEL » : hauteur des capitales 24 unités, centrée sur le symbole."""
    d, largeur, cap = mot_synel()
    hauteur_cap = 24.0
    e = hauteur_cap / cap
    x_mot = 56.0
    y_mot = 24 - hauteur_cap / 2
    total = x_mot + largeur * e + 2
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n(total)} 48" width="{n(total * 2)}" height="96" '
        f'role="img" aria-label="{titre}"><title>{titre}</title>'
        f"{symbole(c, ident)}"
        f'<path transform="translate({n(x_mot)} {n(y_mot)}) scale({e:.5f})" fill="{c["mot"]}" d="{d}"/></svg>\n'
    )


def symbole_seul(c: dict, ident: str, titre: str, petit: bool = False) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="96" height="96" role="img" '
        f'aria-label="{titre}"><title>{titre}</title>{symbole(c, ident, petit)}</svg>\n'
    )


# --- Icônes : rendu par Chrome sans interface ----------------------------------------------------
def rendre(html: str, largeur: int, hauteur: int, transparent: bool = False) -> Image.Image:
    with tempfile.TemporaryDirectory() as dossier:
        page = pathlib.Path(dossier, "icone.html")
        sortie = pathlib.Path(dossier, "icone.png")
        page.write_text(
            "<!doctype html><html><head><style>html,body{margin:0;padding:0;overflow:hidden;"
            f"background:{'transparent' if transparent else PAPIER}}}svg{{display:block}}</style></head>"
            f"<body>{html}</body></html>",
            encoding="utf-8",
        )
        commande = [
            CHROME,
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            "--force-device-scale-factor=1",
            f"--window-size={largeur},{hauteur}",
            f"--screenshot={sortie}",
        ]
        if transparent:
            commande.append("--default-background-color=00000000")
        subprocess.run(commande + [page.as_uri()], check=True, capture_output=True, timeout=60)
        image = Image.open(sortie)
        image.load()
        return image.convert("RGBA")


def icone(taille: int, part: float, fond: bool = True, petit: bool = False) -> Image.Image:
    """Symbole centré occupant `part` du côté, sur le papier (ou transparent)."""
    cote = taille * part
    marge = (taille - cote) / 2
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{taille}" height="{taille}" viewBox="0 0 {taille} {taille}">'
        f'<svg x="{n(marge)}" y="{n(marge)}" width="{n(cote)}" height="{n(cote)}" viewBox="0 0 48 48">'
        f"{symbole(CLAIR_SUR_PAPIER, 'm', petit)}</svg></svg>"
    )
    return rendre(svg, taille, taille, transparent=not fond)


def planche_versions() -> Image.Image:
    """docs/logo/synel-versions.png : les trois versions (logo complet, symbole seul, version claire sur fond sombre)."""
    case = (
        "display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;width:420px;"
        "height:300px;font:500 14px/1.3 'IBM Plex Mono',monospace;letter-spacing:.04em"
    )
    def cellule(fond: str, texte: str, svg: str, legende: str) -> str:
        return f'<div style="{case};background:{fond};color:{texte}">{svg}<span>{legende}</span></div>'

    def taille(svg: str, largeur: int) -> str:
        # Les fichiers sont dessinés à 96 px de haut : on les ramène à la largeur voulue.
        return svg.replace('width="', f'style="width:{largeur}px;height:auto" data-w="', 1)

    complet = logo_complet(CLAIR_SUR_PAPIER, "p1", "SYNEL")
    seul = symbole_seul(CLAIR_SUR_PAPIER, "p2", "SYNEL")
    clair = logo_complet(CLAIR_SUR_NUIT, "p3", "SYNEL")
    html = (
        '<div style="display:flex">'
        + cellule(PAPIER, ENCRE, taille(complet, 300), "LOGO COMPLET")
        + cellule(PAPIER, ENCRE, taille(seul, 120), "SYMBOLE SEUL")
        + cellule("#17130F", PAPIER, taille(clair, 300), "SUR FOND SOMBRE")
        + "</div>"
    )
    return rendre(html, 1260, 300)


def gabarit_angular() -> str:
    """Gabarit de <app-logo> : le symbole (simplifié jusqu'à 24 px), puis le mot « SYNEL » en texte, s'il est demandé."""
    svg = '<svg viewBox="0 0 48 48" [attr.width]="taille()" [attr.height]="taille()" aria-hidden="true" focusable="false">'
    lignes = [
        "<!-- Généré par scripts/logo/fabriquer.py (même géométrie que public/marque) : ne pas modifier à la main. -->",
        "@if (petit()) {",
        f"  {svg}{symbole(None, '', petit=True)}</svg>",
        "} @else {",
        f"  {svg}{symbole(None, '')}</svg>",
        "}",
        "@if (mot()) {",
        '  <span class="mot">SYNEL</span>',
        "}",
    ]
    return "\n".join(lignes) + "\n"


def principal():
    MARQUE.mkdir(parents=True, exist_ok=True)
    fichiers = {
        "synel-logo.svg": logo_complet(CLAIR_SUR_PAPIER, "synel-jour", "SYNEL"),
        "synel-logo-clair.svg": logo_complet(CLAIR_SUR_NUIT, "synel-nuit", "SYNEL"),
        "synel-symbole.svg": symbole_seul(CLAIR_SUR_PAPIER, "synel-jour", "SYNEL"),
        "synel-symbole-clair.svg": symbole_seul(CLAIR_SUR_NUIT, "synel-nuit", "SYNEL"),
        "synel-symbole-petit.svg": symbole_seul(CLAIR_SUR_PAPIER, "synel-petit", "SYNEL", petit=True),
    }
    for nom, contenu in fichiers.items():
        (MARQUE / nom).write_text(contenu, encoding="utf-8", newline="\n")
        print("écrit", (MARQUE / nom).relative_to(RACINE))
    gabarit = RACINE / "src/app/ui/logo/logo.html"
    gabarit.parent.mkdir(parents=True, exist_ok=True)
    gabarit.write_text(gabarit_angular(), encoding="utf-8", newline="\n")
    print("écrit", gabarit.relative_to(RACINE))

    # Icônes de l'application : papier plein ; masquable dans la zone sûre (cercle de 80 %).
    ICONES.mkdir(parents=True, exist_ok=True)
    for nom, image in {
        "icone-192.png": icone(192, 0.74),
        "icone-512.png": icone(512, 0.74),
        "icone-masquable-512.png": icone(512, 0.56),
        "icone-apple-180.png": icone(180, 0.7),
        "icone-32.png": icone(32, 1.0, fond=False, petit=True),
    }.items():
        image.save(ICONES / nom, optimize=True)
        print("écrit", (ICONES / nom).relative_to(RACINE), image.size)

    # favicon.ico : 16, 32 et 48 px, chacun rendu à sa taille (le petit symbole pour 16 et 32).
    tailles = [icone(16, 1.0, fond=False, petit=True), icone(32, 1.0, fond=False, petit=True), icone(48, 1.0, fond=False)]
    ico = RACINE / "public/favicon.ico"
    tailles[2].save(ico, format="ICO", sizes=[(16, 16), (32, 32), (48, 48)], append_images=tailles[:2])
    print("écrit", ico.relative_to(RACINE))

    planche = RACINE / "docs/logo/synel-versions.png"
    planche.parent.mkdir(parents=True, exist_ok=True)
    planche_versions().convert("RGB").save(planche, optimize=True)
    print("écrit", planche.relative_to(RACINE))


if __name__ == "__main__":
    principal()
