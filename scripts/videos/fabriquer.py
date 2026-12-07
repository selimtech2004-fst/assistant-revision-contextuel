#!/usr/bin/env python3
"""Fabrique les vidéos de cours à partir de leur texte exact.

    python scripts/videos/fabriquer.py scripts/videos/textes/pervasive.json
    python scripts/videos/fabriquer.py scripts/videos/textes/pervasive.json --seulement ip-v2

Pour chaque vidéo du fichier de textes :
  1. diapositives 1280 × 720 aux couleurs de l'application (cahier Seyès, fiches bristol,
     bleu Bic), polices du projet (Archivo, IBM Plex Mono) ;
  2. une phrase = un WAV de la voix française de Windows (voix.ps1, System.Speech),
     silences de début et de fin retirés ;
  3. montage ffmpeg : H.264 (still image) + AAC mono, « faststart » pour la lecture en ligne ;
  4. sous-titres WebVTT tirés du texte, calés sur la durée réelle de chaque phrase ;
  5. affiche JPEG (première diapositive) ;
  6. durée et poids reportés dans le catalogue de la matière (videos.json).

Sortie : public/data/videos/<matière>/<nom>.mp4, .vtt, .jpg. Dépendances : Python 3 + Pillow,
ffmpeg (winget install Gyan.FFmpeg), Windows avec une voix française.
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from array import array
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

RACINE = Path(__file__).resolve().parents[2]
POLICES = RACINE / 'src' / 'styles' / 'fonts'
VOIX_PS1 = Path(__file__).resolve().parent / 'voix.ps1'
L, H = 1280, 720
POIDS_MAX = 10_000_000

# Couleurs de src/styles/modes.css (mode standard, papier).
C = {
    'fond': '#FBFBF8',
    'ligne': '#AFC6EA',
    'ligne_fine': '#E2EAF7',
    'marge': '#E5484D',
    'encre': '#16181D',
    'encre2': '#3B414B',
    'bleu': '#1F4FD1',
    'papier': '#FFFFFF',
    'ligne_bristol': '#DCE6F5',
    'papier_bleu': '#EEF3FC',
    'papier_bleu_bord': '#C9D6F2',
    'encre_bleue': '#1F3C8F',
    'rouge': '#D93B40',
    'gris': '#8A919C',
    'hachure': '#D5D9E0',
}

# Rythme de la narration (secondes).
DEBUT, PAUSE, PAUSE_DIAPO, FIN = 0.5, 0.3, 0.55, 1.2
AVANCE_IMAGE = 0.2  # l'image change un peu avant la voix
TAUX = 22050
LIGNE_MAX = 42
INSECABLE = chr(0xA0)

# --- Polices -----------------------------------------------------------------------------------

_polices: dict[tuple, ImageFont.FreeTypeFont] = {}


def archivo(taille: int, graisse: int = 500, largeur: int = 100) -> ImageFont.FreeTypeFont:
    cle = ('archivo', taille, graisse, largeur)
    if cle not in _polices:
        police = ImageFont.truetype(str(POLICES / 'Archivo-wdth-wght.ttf'), taille)
        police.set_variation_by_axes([graisse, largeur])
        _polices[cle] = police
    return _polices[cle]


def mono(taille: int, graisse: str = 'Medium') -> ImageFont.FreeTypeFont:
    cle = ('mono', taille, graisse)
    if cle not in _polices:
        _polices[cle] = ImageFont.truetype(str(POLICES / f'IBMPlexMono-{graisse}.woff2'), taille)
    return _polices[cle]


def insecables(texte: str) -> str:
    """Typographie française : pas de retour à la ligne avant : ; ? ! » ni après «."""
    return re.sub(r' ([:;?!»])', lambda m: INSECABLE + m.group(1), texte).replace('« ', '«' + INSECABLE)


def couper(texte: str, police: ImageFont.FreeTypeFont, largeur: float) -> list[str]:
    """Coupe aux espaces ordinaires seulement : les espaces insécables restent dans le mot."""
    lignes: list[str] = []
    ligne = ''
    for mot in [m for m in insecables(texte).split(' ') if m]:
        essai = f'{ligne} {mot}' if ligne else mot
        if ligne and police.getlength(essai) > largeur:
            lignes.append(ligne)
            ligne = mot
        else:
            ligne = essai
    if ligne:
        lignes.append(ligne)
    return lignes


def virgule(x: float) -> str:
    return f'{x:.2f}'.replace('.', ',')


# --- Dessin ------------------------------------------------------------------------------------


def fond() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = Image.new('RGB', (L, H), C['fond'])
    d = ImageDraw.Draw(image)
    for y in range(9, H, 9):
        d.line([(0, y), (L, y)], fill=C['ligne_fine'])
    for y in range(36, H, 36):
        d.line([(0, y), (L, y)], fill=C['ligne'])
    d.rectangle([118, 0, 120, H], fill=C['marge'])
    return image, d


def cadre(d: ImageDraw.ImageDraw, entete: str, numero: int, total: int) -> None:
    d.rectangle([150, 28, 150 + mono(19, 'SemiBold').getlength(entete) + 20, 62], fill=C['fond'])
    d.text((160, 33), entete, font=mono(19, 'SemiBold'), fill=C['bleu'])
    pied = 'ASSISTANT DE RÉVISION CONTEXTUEL'
    d.rectangle([150, H - 52, 170 + mono(16).getlength(pied), H - 22], fill=C['fond'])
    d.text((160, H - 48), pied, font=mono(16), fill=C['encre2'])
    page = f'{numero} / {total}'
    d.rectangle([L - 70 - mono(16).getlength(page), H - 52, L - 50, H - 22], fill=C['fond'])
    d.text((L - 60, H - 48), page, font=mono(16), fill=C['encre2'], anchor='ra')


def titre_diapo(d: ImageDraw.ImageDraw, titre: str) -> None:
    police = archivo(52, 800, 78)
    d.rectangle([150, 80, 170 + police.getlength(titre), 146], fill=C['fond'])
    d.text((160, 84), titre, font=police, fill=C['encre'])


def bristol(d: ImageDraw.ImageDraw, boite, entete: int = 60, pas: int = 40, bord: str | None = None, epaisseur: int = 2):
    x0, y0, x1, y1 = boite
    d.rounded_rectangle(boite, 10, fill=C['papier'], outline=bord or C['papier_bleu_bord'], width=epaisseur)
    for y in range(y0 + entete + pas, y1 - 10, pas):
        d.line([(x0 + 3, y), (x1 - 3, y)], fill=C['ligne_bristol'])
    d.line([(x0 + 3, y0 + entete), (x1 - 3, y0 + entete)], fill=C['marge'], width=2)


def emplacement(d: ImageDraw.ImageDraw, boite) -> None:
    """Place réservée d'un élément pas encore montré : un simple contour pointillé."""
    x0, y0, x1, y1 = boite
    for x in range(x0 + 10, x1 - 10, 18):
        d.line([(x, y0), (min(x + 9, x1 - 10), y0)], fill=C['ligne'], width=2)
        d.line([(x, y1), (min(x + 9, x1 - 10), y1)], fill=C['ligne'], width=2)
    for y in range(y0 + 10, y1 - 10, 18):
        d.line([(x0, y), (x0, min(y + 9, y1 - 10))], fill=C['ligne'], width=2)
        d.line([(x1, y), (x1, min(y + 9, y1 - 10))], fill=C['ligne'], width=2)


def fleche(d: ImageDraw.ImageDraw, x0: int, x1: int, y: int, couleur: str) -> None:
    d.line([(x0, y), (x1 - 12, y)], fill=couleur, width=4)
    d.polygon([(x1, y), (x1 - 16, y - 10), (x1 - 16, y + 10)], fill=couleur)


def r_titre(d, diapo, etat, video, entete):
    d.rectangle([160, 196, 300, 204], fill=C['bleu'])
    y = 226
    police = archivo(92, 800, 76)
    for ligne in couper(diapo['titre'], police, 1000):
        d.text((160, y), ligne, font=police, fill=C['encre'])
        y += 104
    y += 8
    for ligne in couper(diapo.get('sousTitre', ''), archivo(34, 500), 1000):
        d.text((160, y), ligne, font=archivo(34, 500), fill=C['encre2'])
        y += 46
    etiquette = f'VIDÉO · CH. {video["chapitre"]} · {entete}'
    largeur = mono(18, 'SemiBold').getlength(etiquette)
    d.rounded_rectangle([160, 540, 160 + largeur + 36, 584], 8, fill=C['papier'], outline=C['papier_bleu_bord'], width=2)
    d.text((178, 550), etiquette, font=mono(18, 'SemiBold'), fill=C['bleu'])


def r_puces(d, diapo, etat, video, entete):
    montre = etat['montre']
    y = 190
    for i, texte in enumerate(diapo['elements']):
        if i >= montre:
            break
        recent = i == montre - 1
        police = archivo(36, 650 if recent else 500)
        lignes = couper(texte, police, 980)
        d.rectangle([166, y + 15, 182, y + 31], fill=C['bleu'] if recent else C['gris'])
        for ligne in lignes:
            d.text((206, y), ligne, font=police, fill=C['encre'])
            y += 48
        y += 30


def r_cartes(d, diapo, etat, video, entete):
    elements = diapo['elements']
    n = len(elements)
    ecart = 28
    largeur = (1040 - ecart * (n - 1)) / n
    y0, y1 = 180, 628
    for i, e in enumerate(elements):
        x0 = int(160 + i * (largeur + ecart))
        boite = (x0, y0, int(x0 + largeur), y1)
        if i >= etat['montre']:
            emplacement(d, boite)
            continue
        recent = i == etat['montre'] - 1
        bristol(d, boite, entete=92, pas=48, bord=C['bleu'] if recent else None, epaisseur=3 if recent else 2)
        d.text((x0 + 22, y0 + 8), e['lettre'], font=archivo(66, 800, 100), fill=C['bleu'])
        d.text((x0 + 82, y0 + 30), e['titre'], font=archivo(30, 700, 86), fill=C['encre'])
        y = y0 + 92 + 10
        for ligne in e['lignes']:
            for morceau in couper(ligne, archivo(26, 500), largeur - 44):
                d.text((x0 + 22, y), morceau, font=archivo(26, 500), fill=C['encre'])
                y += 48


def r_chaine(d, diapo, etat, video, entete):
    elements = diapo['elements']
    n = len(elements)
    fleches = 64
    largeur = (1040 - fleches * (n - 1)) / n
    y0, y1 = 190, 520
    for i, e in enumerate(elements):
        x0 = int(160 + i * (largeur + fleches))
        x1 = int(x0 + largeur)
        boite = (x0, y0, x1, y1)
        if i >= etat['montre']:
            emplacement(d, boite)
            continue
        recent = i == etat['montre'] - 1
        bristol(d, boite, entete=56, pas=44, bord=C['bleu'] if recent else None, epaisseur=3 if recent else 2)
        d.text((x0 + 20, y0 + 16), e['etiquette'].upper(), font=mono(19, 'SemiBold'), fill=C['bleu'])
        y = y0 + 72
        for ligne in couper(e['titre'], archivo(34, 750, 84), largeur - 40):
            d.text((x0 + 20, y), ligne, font=archivo(34, 750, 84), fill=C['encre'])
            y += 44
        y += 10
        for ligne in couper(e['texte'], archivo(25, 500), largeur - 40):
            d.text((x0 + 20, y), ligne, font=archivo(25, 500), fill=C['encre2'])
            y += 44
        if i > 0:
            fleche(d, x0 - fleches + 10, x0 - 10, (y0 + y1) // 2, C['encre'])
    if diapo.get('pied') and etat['montre'] >= n:
        texte = diapo['pied']
        police = mono(20)
        d.rectangle([150, 552, 170 + police.getlength(texte), 588], fill=C['fond'])
        d.text((160, 557), texte, font=police, fill=C['encre2'])


def r_code(d, diapo, etat, video, entete):
    boite = (160, 176, 1200, 636)
    court = len(diapo['elements']) <= 9
    pas, taille = (40, 24) if court else (29, 20)
    bristol(d, boite, entete=52, pas=pas)
    d.text((182, 190), diapo.get('fichier', ''), font=mono(18, 'SemiBold'), fill=C['bleu'])
    surligne = set(etat.get('surligne') or [])
    y = 176 + 52 + 6
    for i, ligne in enumerate(diapo['elements']):
        if i in surligne:
            d.rectangle([164, y - 1, 1196, y + pas - 2], fill=C['papier_bleu'])
            d.rectangle([164, y - 1, 170, y + pas - 2], fill=C['bleu'])
        d.text((190, y + (pas - taille) // 2 - 2), ligne, font=mono(taille, 'SemiBold' if i in surligne else 'Regular'),
               fill=C['encre_bleue'] if i in surligne else C['encre'])
        y += pas


def hachures(d, boite, couleur):
    x0, y0, x1, y1 = boite
    for x in range(x0 - (y1 - y0), x1, 12):
        a = (max(x, x0), y1 - max(0, x0 - x))
        b = (min(x + (y1 - y0), x1), y0 + max(0, x + (y1 - y0) - x1))
        d.line([a, b], fill=couleur, width=3)


def r_barres(d, diapo, etat, video, entete):
    maximum = diapo['max']
    x0, largeur = 470, 560
    y = 196
    for i, e in enumerate(diapo['elements']):
        if i >= etat['montre']:
            break
        d.rectangle([150, y - 6, 460, y + 70], fill=C['fond'])
        d.text((160, y), e['libelle'], font=archivo(30, 700, 90), fill=C['encre'])
        if 'exclue' in e:
            boite = (x0, y + 2, x0 + largeur, y + 44)
            d.rectangle(boite, fill=C['papier'])
            hachures(d, boite, C['hachure'])
            d.rectangle(boite, outline=C['gris'], width=2)
            d.text((160, y + 42), 'exclue', font=mono(18), fill=C['rouge'])
            texte = e['exclue']
            d.rectangle([x0 + 14, y + 10, x0 + 26 + mono(19, 'SemiBold').getlength(texte), y + 36], fill=C['papier'])
            d.text((x0 + 20, y + 11), texte, font=mono(19, 'SemiBold'), fill=C['rouge'])
        else:
            long = max(6, round(largeur * e['valeur'] / maximum))
            premier = i == 0
            d.rectangle([x0, y + 2, x0 + long, y + 44], fill=C['bleu'] if premier else C['papier_bleu_bord'],
                        outline=C['bleu'], width=2)
            valeur = str(e['valeur'])
            d.rectangle([x0 + long + 10, y + 4, x0 + long + 24 + mono(26, 'SemiBold').getlength(valeur), y + 42], fill=C['fond'])
            d.text((x0 + long + 16, y + 6), valeur, font=mono(26, 'SemiBold'), fill=C['encre'])
            d.text((160, y + 42), e.get('detail', ''), font=mono(17), fill=C['encre2'])
        y += 104


def r_jauge(d, diapo, etat, video, entete):
    seuil = diapo.get('seuil')
    x0, largeur = 560, 560
    y_haut, pas = 210, 118
    n = len(diapo['elements'])
    for i, e in enumerate(diapo['elements']):
        y = y_haut + i * pas
        if i >= etat['montre']:
            continue
        d.rectangle([150, y - 6, 545, y + 74], fill=C['fond'])
        for j, ligne in enumerate(couper(e['libelle'], archivo(28, 700, 88), 380)):
            d.text((160, y + j * 34), ligne, font=archivo(28, 700, 88), fill=C['encre'])
        d.text((160, y + 44), e.get('note', ''), font=mono(17), fill=C['encre2'])
        d.rectangle([x0, y + 4, x0 + largeur, y + 46], fill=C['papier'], outline=C['papier_bleu_bord'], width=2)
        sous = seuil is not None and e['valeur'] < seuil
        long = round(largeur * e['valeur'])
        d.rectangle([x0, y + 4, x0 + long, y + 46], fill=C['rouge'] if sous else C['bleu'])
        valeur = e.get('affiche', virgule(e['valeur']))
        d.text((x0 + largeur + 18, y + 8), valeur, font=mono(26, 'SemiBold'), fill=C['rouge'] if sous else C['encre'])
    if seuil is None:
        return
    xs = x0 + round(largeur * seuil)
    y_bas = y_haut + n * pas - 50
    for y in range(y_haut - 30, y_bas, 14):
        d.line([(xs, y), (xs, y + 7)], fill=C['encre'], width=3)
    etiquette = f'seuil {virgule(seuil)}'
    d.rectangle([xs - 6, y_haut - 64, xs + 10 + mono(18, 'SemiBold').getlength(etiquette), y_haut - 36], fill=C['fond'])
    d.text((xs, y_haut - 62), etiquette, font=mono(18, 'SemiBold'), fill=C['encre'])


def r_courbe(d, diapo, etat, video, entete):
    """Courbe : séries, lignes de seuil (légende au-dessus), zones et repères, montrés par étapes."""
    montre = etat['montre']
    gx0, gx1, gy0, gy1 = 236, 1170, 252, 590
    ax, ay = diapo['axeX'], diapo['axeY']
    px = lambda t: gx0 + (gx1 - gx0) * t / ax['max']
    py = lambda v: gy1 - (gy1 - gy0) * v / ay['max']
    couleur = lambda nom: C.get(nom or 'bleu', C['bleu'])
    visible = lambda x: montre >= x.get('montre', 1)
    d.rounded_rectangle([160, 168, 1200, 640], 10, fill=C['papier'], outline=C['papier_bleu_bord'], width=2)
    legende = mono(18, 'SemiBold')

    def trait(x0, y0, x1, y1, c, pointille, epaisseur=3):
        if not pointille:
            d.line([(x0, y0), (x1, y1)], fill=c, width=epaisseur)
            return
        longueur = max(abs(x1 - x0), abs(y1 - y0))
        for s in range(0, int(longueur), 22):
            f0, f1 = s / longueur, min(s + 12, longueur) / longueur
            d.line([(x0 + (x1 - x0) * f0, y0 + (y1 - y0) * f0), (x0 + (x1 - x0) * f1, y0 + (y1 - y0) * f1)], fill=c, width=epaisseur)

    # Légende des lignes au-dessus du graphique : rien ne chevauche la courbe.
    x = 186
    for ligne in diapo.get('lignes', []):
        if not visible(ligne):
            continue
        c = couleur(ligne.get('couleur'))
        trait(x, 200, x + 40, 200, c, ligne.get('pointille', False))
        d.text((x + 52, 189), ligne['etiquette'], font=legende, fill=c)
        x += 52 + legende.getlength(ligne['etiquette']) + 40
    for zone in diapo.get('zones', []):
        if visible(zone):
            d.rectangle([px(zone['de']), gy0, px(zone['a']), gy1], fill=C['papier_bleu'])
            y = gy0 + 8 if zone.get('position') == 'haut' else gy1 - 32
            d.text((px(zone['de']) + 12, y), zone['etiquette'], font=legende, fill=C['encre_bleue'])
    # Axes et graduations.
    d.line([(gx0, gy0), (gx0, gy1), (gx1, gy1)], fill=C['encre'], width=2)
    for v in ay['graduations']:
        d.text((gx0 - 14, py(v)), str(v), font=mono(16), fill=C['encre2'], anchor='rm')
    d.text((gx0 - 14, gy0 - 22), ay['unite'], font=mono(15), fill=C['encre2'], anchor='rm')
    pas = ax['pas']
    graduation = 0
    while graduation <= ax['max'] + 1e-9:
        d.line([(px(graduation), gy1), (px(graduation), gy1 + 6)], fill=C['encre'], width=2)
        d.text((px(graduation), gy1 + 10), f'{graduation:g}', font=mono(15), fill=C['encre2'], anchor='ma')
        graduation += pas
    d.text((gx1, gy1 + 30), ax['unite'], font=mono(15), fill=C['encre2'], anchor='ra')
    for ligne in diapo.get('lignes', []):
        if visible(ligne):
            trait(gx0, py(ligne['valeur']), gx1, py(ligne['valeur']), couleur(ligne.get('couleur')), ligne.get('pointille', False))
    for serie in diapo['series']:
        if visible(serie):
            d.line([(px(t), py(v)) for t, v in serie['points']], fill=C['encre'], width=4, joint='curve')
    for repere in diapo.get('reperes', []):
        if not visible(repere):
            continue
        c = couleur(repere.get('couleur', 'rouge'))
        xc, yc = px(repere['t']), py(repere['v'])
        d.ellipse([xc - 30, yc - 30, xc + 30, yc + 30], outline=c, width=4)
        texte = repere['texte']
        largeur = legende.getlength(texte)
        x = min(max(xc - largeur / 2, gx0 + 10), gx1 - largeur - 10)
        y = gy0 + 6
        if yc - 36 < y + 60:
            # Repère trop haut pour un trait : l'étiquette se met à sa gauche.
            x, y = xc - 44 - largeur, yc - 14
        for yy in range(int(y + 34), int(yc - 36), 12):
            d.line([(xc, yy), (xc, yy + 6)], fill=c, width=2)
        d.rectangle([x - 8, y - 2, x + largeur + 8, y + 28], fill=C['papier'], outline=c, width=2)
        d.text((x, y + 2), texte, font=legende, fill=c)


def r_graphe(d, diapo, etat, video, entete):
    """Graphe : sommets visités en bleu avec leur rang, structure (file, pile) dans une fiche à droite."""
    sommets = {s['nom']: (s['x'], s['y']) for s in diapo['sommets']}
    visites = etat.get('visites') or []
    d.rounded_rectangle([160, 168, 860, 640], 10, fill=C['papier'], outline=C['papier_bleu_bord'], width=2)
    for a, b in diapo['aretes']:
        (xa, ya), (xb, yb) = sommets[a], sommets[b]
        vue = a in visites and b in visites
        d.line([(xa, ya), (xb, yb)], fill=C['bleu'] if vue else C['gris'], width=4 if vue else 3)
    r = 34
    for nom, (x, y) in sommets.items():
        if nom in visites:
            rang = visites.index(nom) + 1
            dernier = rang == len(visites)
            d.ellipse([x - r, y - r, x + r, y + r], fill=C['bleu'], outline=C['encre'] if dernier else C['bleu'], width=4)
            d.text((x, y), nom, font=archivo(32, 800, 90), fill=C['papier'], anchor='mm')
            d.ellipse([x + r - 16, y - r - 12, x + r + 12, y - r + 16], fill=C['papier'], outline=C['bleu'], width=2)
            d.text((x + r - 2, y - r + 2), str(rang), font=mono(16, 'SemiBold'), fill=C['bleu'], anchor='mm')
        else:
            d.ellipse([x - r, y - r, x + r, y + r], fill=C['papier'], outline=C['encre2'], width=3)
            d.text((x, y), nom, font=archivo(32, 700, 90), fill=C['encre'], anchor='mm')
    # Fiche : structure et ordre de visite.
    boite = (890, 168, 1200, 640)
    bristol(d, boite, entete=56, pas=44)
    structure = etat.get('structure') or {'nom': diapo.get('structure', ''), 'contenu': []}
    d.text((910, 184), structure['nom'].upper(), font=mono(19, 'SemiBold'), fill=C['bleu'])
    x, y = 910, 248
    for element in structure['contenu']:
        d.rounded_rectangle([x, y, x + 52, y + 52], 6, fill=C['papier_bleu'], outline=C['bleu'], width=2)
        d.text((x + 26, y + 26), element, font=archivo(28, 750, 90), fill=C['encre_bleue'], anchor='mm')
        x += 62
        if x > 1130:
            x, y = 910, y + 62
    if not structure['contenu']:
        d.text((910, 262), 'vide', font=mono(18), fill=C['encre2'])
    if structure.get('note'):
        d.text((910, 320), structure['note'], font=mono(16), fill=C['encre2'])
    d.text((910, 476), 'ORDRE DE VISITE', font=mono(17, 'SemiBold'), fill=C['bleu'])
    d.text((910, 506), ' '.join(visites) if visites else '—', font=mono(28, 'SemiBold'), fill=C['encre'])


RENDUS = {
    'titre': r_titre,
    'puces': r_puces,
    'cartes': r_cartes,
    'chaine': r_chaine,
    'code': r_code,
    'barres': r_barres,
    'jauge': r_jauge,
    'courbe': r_courbe,
    'graphe': r_graphe,
}


def dessiner(video, entete_matiere, k, diapo, etat, total) -> Image.Image:
    image, d = fond()
    entete = f'{entete_matiere} · CH. {video["chapitre"]}'
    cadre(d, entete, k + 1, total)
    if diapo['type'] != 'titre':
        titre_diapo(d, diapo['titre'])
    RENDUS[diapo['type']](d, diapo, etat, video, entete_matiere)
    return image


# --- Voix --------------------------------------------------------------------------------------


def synthetiser(phrases: list[tuple[Path, str]], vitesse: int) -> None:
    with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False, encoding='ascii') as f:
        json.dump([{'fichier': str(p), 'texte': t} for p, t in phrases], f, ensure_ascii=True)
        liste = f.name
    try:
        subprocess.run(
            ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(VOIX_PS1),
             '-Liste', liste, '-Vitesse', str(vitesse)],
            check=True,
        )
    finally:
        os.unlink(liste)


def lire_wav(chemin: Path) -> array:
    with wave.open(str(chemin), 'rb') as w:
        assert w.getframerate() == TAUX and w.getsampwidth() == 2 and w.getnchannels() == 1, chemin
        echantillons = array('h', w.readframes(w.getnframes()))
    # Silences de début et de fin retirés (on garde 40 ms) : les sous-titres collent à la voix.
    seuil, garde = 350, int(0.04 * TAUX)
    debut = next((i for i, s in enumerate(echantillons) if abs(s) > seuil), 0)
    fin = next((i for i in range(len(echantillons) - 1, -1, -1) if abs(echantillons[i]) > seuil), len(echantillons) - 1)
    return echantillons[max(0, debut - garde): min(len(echantillons), fin + garde)]


def silence(secondes: float) -> array:
    return array('h', bytes(2 * round(secondes * TAUX)))


# --- Sous-titres -------------------------------------------------------------------------------


def horodatage(t: float) -> str:
    ms = round(t * 1000)
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f'{h:02d}:{m:02d}:{s:02d}.{ms:03d}'


def deux_lignes(mots: list[str]) -> str:
    """Une ou deux lignes de longueurs voisines (42 caractères au plus quand c'est possible)."""
    texte = ' '.join(mots)
    if len(texte) <= LIGNE_MAX or len(mots) < 2:
        return texte
    meilleure = min(range(1, len(mots)), key=lambda i: max(len(' '.join(mots[:i])), len(' '.join(mots[i:]))))
    return ' '.join(mots[:meilleure]) + '\n' + ' '.join(mots[meilleure:])


def morceaux(texte: str) -> list[str]:
    """Une réplique = deux lignes de 42 caractères au plus. Une phrase plus longue est partagée
    en répliques de longueurs voisines, de préférence après une ponctuation (jamais un mot seul)."""
    texte = insecables(texte)
    mots = [m for m in texte.split(' ') if m]
    n = -(-len(texte) // (2 * LIGNE_MAX - 4))
    if n <= 1:
        return [deux_lignes(mots)]
    parts: list[list[str]] = []
    reste = mots
    for k in range(n, 1, -1):
        cible = len(' '.join(reste)) / k
        def cout(i: int) -> float:
            avant = len(' '.join(reste[:i]))
            ponctuation = reste[i - 1][-1] in ',:;.?!' if i > 0 else False
            return abs(avant - cible) - (12 if ponctuation else 0) + (999 if avant > 2 * LIGNE_MAX else 0)
        i = min(range(2, len(reste) - 1), key=cout)
        parts.append(reste[:i])
        reste = reste[i:]
    parts.append(reste)
    return [deux_lignes(p) for p in parts]


def vtt(repliques: list[tuple[float, float, str]], titre: str) -> str:
    blocs = [f'WEBVTT - {titre}']
    numero = 0
    for debut, fin, texte in repliques:
        parts = morceaux(texte)
        poids = [len(p) for p in parts]
        t = debut
        for p, w in zip(parts, poids):
            duree = (fin - debut) * w / sum(poids)
            numero += 1
            blocs.append(f'{numero}\n{horodatage(t)} --> {horodatage(t + duree)}\n{p}')
            t += duree
    return '\n\n'.join(blocs) + '\n'


# --- Montage -----------------------------------------------------------------------------------


def trouver_ffmpeg(explicite: str | None) -> str:
    if explicite:
        return explicite
    trouve = shutil.which('ffmpeg')
    if trouve:
        return trouve
    motif = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Microsoft', 'WinGet', 'Packages', 'Gyan.FFmpeg*', '*', 'bin', 'ffmpeg.exe')
    candidats = glob.glob(motif)
    if candidats:
        return candidats[0]
    sys.exit('ffmpeg introuvable : installez-le (winget install Gyan.FFmpeg) ou passez --ffmpeg CHEMIN.')


def fabriquer(video: dict, textes: dict, sortie: Path, travail: Path, ffmpeg: str, vitesse: int) -> dict:
    nom = video['nom']
    entete = textes['entete']
    diapos = video['diapos']
    print(f'· {video["id"]} {video["titre"]}')

    # 1. Voix : une phrase, un fichier.
    phrases = [(k, j, p) for k, diapo in enumerate(diapos) for j, p in enumerate(diapo['phrases'])]
    wavs = [(travail / f'{nom}-{i:03d}.wav', p.get('dit', p['texte'])) for i, (_, _, p) in enumerate(phrases)]
    synthetiser(wavs, vitesse)

    # 2. Bande son et minutage de chaque phrase.
    son = silence(DEBUT)
    t = DEBUT
    minutage = []
    for i, (k, j, p) in enumerate(phrases):
        if i > 0:
            pause = PAUSE_DIAPO if j == 0 else PAUSE
            son.extend(silence(pause))
            t += pause
        voix = lire_wav(wavs[i][0])
        duree = len(voix) / TAUX
        minutage.append((t, t + duree))
        son.extend(voix)
        t += duree
    son.extend(silence(FIN))
    total = t + FIN
    chemin_son = travail / f'{nom}.wav'
    with wave.open(str(chemin_son), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(TAUX)
        w.writeframes(son.tobytes())

    # 3. Images : une par état visible (diapositive, éléments montrés, lignes surlignées).
    etats = []
    for i, (k, j, p) in enumerate(phrases):
        diapo = diapos[k]
        montre = p.get('montre', len(diapo.get('elements', [])))
        etat = {
            'k': k,
            'montre': montre,
            'surligne': tuple(p.get('surligne', [])),
            'visites': tuple(p.get('visites', [])),
            'structure': p.get('structure'),
        }
        debut = 0.0 if i == 0 else max(0.0, minutage[i][0] - AVANCE_IMAGE - (PAUSE_DIAPO if j == 0 else 0))
        if etats and etats[-1][1] == etat:
            continue
        etats.append((debut, etat))
    liste = ['ffconcat version 1.0']
    for n, (debut, etat) in enumerate(etats):
        fin = etats[n + 1][0] if n + 1 < len(etats) else total
        image = dessiner(video, entete, etat['k'], diapos[etat['k']], etat, len(diapos))
        chemin = travail / f'{nom}-e{n:03d}.png'
        image.save(chemin)
        liste.append(f"file '{chemin.as_posix()}'")
        liste.append(f'duration {fin - debut:.3f}')
    liste.append(f"file '{(travail / f'{nom}-e{len(etats) - 1:03d}.png').as_posix()}'")
    chemin_liste = travail / f'{nom}.txt'
    chemin_liste.write_text('\n'.join(liste) + '\n', encoding='utf-8')

    # 4. Montage.
    mp4 = sortie / f'{nom}.mp4'
    subprocess.run(
        [ffmpeg, '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', str(chemin_liste), '-i', str(chemin_son),
         '-vf', 'fps=25,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-tune', 'stillimage', '-crf', '20',
         '-g', '50', '-c:a', 'aac', '-b:a', '96k', '-ac', '1', '-ar', '44100', '-movflags', '+faststart', '-shortest',
         str(mp4)],
        check=True,
    )
    poids = mp4.stat().st_size
    if poids > POIDS_MAX:
        sys.exit(f'{mp4.name} : {poids} octets, plus de 10 Mo.')

    # 5. Sous-titres et affiche.
    repliques = []
    for i, (k, j, p) in enumerate(phrases):
        debut, fin = minutage[i]
        suivant = minutage[i + 1][0] if i + 1 < len(phrases) else total
        repliques.append((debut, min(fin + 0.25, suivant), p['texte']))
    (sortie / f'{nom}.vtt').write_text(vtt(repliques, video['titre']), encoding='utf-8', newline='\n')
    premiere = dessiner(video, entete, 0, diapos[0], {'k': 0, 'montre': 0, 'surligne': (), 'visites': (), 'structure': None}, len(diapos))
    premiere.save(sortie / f'{nom}.jpg', quality=80, optimize=True, progressive=True)

    print(f'  {total:.1f} s · {poids / 1e6:.2f} Mo · {len(etats)} images · {len(repliques)} phrases')
    return {'dureeS': round(total), 'octets': poids}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('textes', help='fichier de textes (scripts/videos/textes/<matière>.json)')
    parser.add_argument('--seulement', action='append', help='identifiant de la vidéo à refaire (plusieurs possibles)')
    parser.add_argument('--ffmpeg', help='chemin de ffmpeg, s’il n’est pas dans le PATH')
    parser.add_argument('--vitesse', type=int, default=0, help='débit de la voix, de -10 à 10 (0 par défaut)')
    parser.add_argument('--garder', action='store_true', help='garder les fichiers intermédiaires (WAV, PNG)')
    args = parser.parse_args()

    textes = json.loads(Path(args.textes).read_text(encoding='utf-8'))
    matiere = textes['matiere']
    sortie = RACINE / 'public' / 'data' / 'videos' / matiere
    sortie.mkdir(parents=True, exist_ok=True)
    catalogue = RACINE / 'public' / 'data' / 'contenus' / ('videos.json' if matiere == 'pervasive' else f'{matiere}/videos.json')
    ffmpeg = trouver_ffmpeg(args.ffmpeg)
    travail = Path(tempfile.mkdtemp(prefix='videos-'))
    try:
        resultats = {}
        for video in textes['videos']:
            if args.seulement and video['id'] not in args.seulement:
                continue
            resultats[video['id']] = (video['nom'], fabriquer(video, textes, sortie, travail, ffmpeg, args.vitesse))
    finally:
        if args.garder:
            print(f'Fichiers intermédiaires : {travail}')
        else:
            shutil.rmtree(travail, ignore_errors=True)

    # 6. Catalogue : chemins, durée et poids à jour.
    donnees = json.loads(catalogue.read_text(encoding='utf-8'))
    for v in donnees['videos']:
        if v['id'] in resultats:
            nom, r = resultats[v['id']]
            base = f'videos/{matiere}/{nom}'
            v.update({'fichier': f'{base}.mp4', 'sousTitres': f'{base}.vtt', 'affiche': f'{base}.jpg', **r})
    catalogue.write_text(json.dumps(donnees, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    print(f'Catalogue mis à jour : {catalogue.relative_to(RACINE).as_posix()}')


if __name__ == '__main__':
    main()
