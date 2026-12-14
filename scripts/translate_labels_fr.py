#!/usr/bin/env python3
"""
Generate French translations for anatomical labels across all atlases.

Uses a dictionary of common neuroanatomical terms to translate English
label names into French. Output: labels.fr.json next to each labels.json.
"""

import json
import re
from pathlib import Path

ASSETS = Path("public/assets")

# Comprehensive anatomical term dictionary: English -> French
TERMS = {
    # Laterality
    r'\bLeft\b': 'Gauche',
    r'\bRight\b': 'Droit',
    r'\bL\b': 'G',
    r'\bR\b': 'D',

    # Ventricles & CSF
    r'\bVentricle\b': 'Ventricule',
    r'\bVentricles\b': 'Ventricules',
    r'\bLateral Ventricle\b': 'Ventricule latérale',
    r'\bInferior Lateral Ventricle\b': 'Ventricule latérale inférieure',
    r'\bCSF Hull\b': 'Coque LCS',
    r'\bCSF\b': 'LCS',

    # Sulci & fissures
    r'\bSulcus\b': 'Sillon',
    r'\bSulci\b': 'Sillons',
    r'\bFissure\b': 'Fissure',
    r'\bCalloso Marginal\b': 'Caloso-marginal',
    r'\bIntermediate Frontal\b': 'Frontal intermédiaire',
    r'\bMarginal Precentral\b': 'Précentral marginal',

    # Gyri & cortex
    r'\bGyrus\b': 'Gyrus',
    r'\bGyri\b': 'Gyri',
    r'\bCortex\b': 'Cortex',
    r'\bNeocortex\b': 'Néocortex',
    r'\bLobe\b': 'Lobe',
    r'\bLobes\b': 'Lobes',

    # Lobes
    r'\bFrontal\b': 'Frontal',
    r'\bParietal\b': 'Pariétal',
    r'\bTemporal\b': 'Temporal',
    r'\bOccipital\b': 'Occipital',
    r'\bCingulate\b': 'Cingulaire',
    r'\bInsular\b': 'Insulaire',
    r'\bLimbic\b': 'Limbique',
    r'\bHippocampus\b': 'Hippocampe',
    r'\bAmygdala\b': 'Amygdale',
    r'\bAmigdala\b': 'Amygdale',
    r'\bThalamus\b': 'Thalamus',
    r'\bSubthalamic\b': 'Sous-thalamique',
    r'\bSubstantia Nigra\b': 'Substance noire',
    r'\bRed Nucleus\b': 'Noyau rouge',
    r'\bBasal Forebrain\b': 'Cerveau basal',
    r'\bPallidum\b': 'Pallidum',
    r'\bPutamen\b': 'Putamen',
    r'\bCaudate\b': 'Caudé',
    r'\bAccumbens\b': 'Accumbens',
    r'\bNucleus accumbens\b': 'Noyau accumbens',
    r'\bGlobus pallidus\b': 'Pallidum globus',
    r'\bSeptum pellucidum\b': 'Cloison pellucide',

    # Brainstem & cerebellum
    r'\bBrainstem\b': 'Tronc cérébral',
    r'\bCerebellum\b': 'Cervelet',
    r'\bCerebellar\b': 'Cérébelleux',
    r'\bPeduncle\b': 'Pédoncule',
    r'\bPontine\b': 'Pontique',
    r'\bPons\b': 'Pont',
    r'\bMedulla\b': 'Bulbe rachidien',
    r'\bMidbrain\b': 'Mésencéphale',
    r'\bLemniscus\b': 'Lemnisque',
    r'\bMedial lemniscus\b': 'Lemnisque médial',
    r'\bLateral lemniscus\b': 'Lemnisque latéral',
    r'\bSuperior cerebellar peduncle\b': 'Pédoncule cérébelleux supérieur',
    r'\bMiddle cerebellar peduncle\b': 'Pédoncule cérébelleux moyen',
    r'\bInferior cerebellar peduncle\b': 'Pédoncule cérébelleux inférieur',
    r'\bCerebral peduncle\b': 'Pédoncule cérébral',
    r'\bRed nucleus\b': 'Noyau rouge',

    # Corpus callosum & fornix
    r'\bCorpus callosum\b': 'Corps calleux',
    r'\bGenu of corpus callosum\b': 'Génu du corps calleux',
    r'\bBody of corpus callosum\b': 'Corps du corps calleux',
    r'\bSplenium of corpus callosum\b': 'Splénium du corps calleux',
    r'\bFornix\b': 'Fourche',
    r'\bColumn and body\b': 'Colonne et corps',

    # Capsules & radiations
    r'\bInternal capsule\b': 'Capsule interne',
    r'\bExternal capsule\b': 'Capsule externe',
    r'\bAnterior limb\b': 'Membre antérieur',
    r'\bPosterior limb\b': 'Membre postérieur',
    r'\bRetrolenticular\b': 'Rétrolenticulaire',
    r'\bAnterior corona radiata\b': 'Radiée couronne antérieure',
    r'\bSuperior corona radiata\b': 'Radiée couronne supérieure',
    r'\bPosterior corona radiata\b': 'Radiée couronne postérieure',
    r'\bPosterior thalamic radiation\b': 'Radiation thalamique postérieure',
    r'\bSagittal stratum\b': 'Strate sagittale',
    r'\bExternal capsule\b': 'Capsule externe',
    r'\bSuperior longitudinal fasciculus\b': 'Fascicule longitudinal supérieur',
    r'\bSuperior fronto-occipital fasciculus\b': 'Fascicule fronto-occipital supérieur',
    r'\bUncinate fasciculus\b': 'Fascicule unciné',
    r'\bTapetum\b': 'Tapetum',
    r'\bCingulum\b': 'Cingulum',
    r'\bArcuate fasciculus\b': 'Fascicule arqué',

    # Other structures
    r'\bOptic nerve\b': 'Nerf optique',
    r'\bOptic tract\b': 'Tractus optique',
    r'\bOptic radiation\b': 'Radiation optique',
    r'\bOlfactory\b': 'Olfactif',
    r'\bFacial nerve\b': 'Nerf facial',
    r'\bVestibular nerve\b': 'Nerf vestibulaire',
    r'\bCochlear nerve\b': 'Nerf cochléaire',
    r'\bTemporal bone\b': 'Os temporal',
    r'\bTympanic membrane\b': 'Membrane tympanique',
    r'\bLabyrinth\b': 'Labyrinthe',
    r'\bIncus\b': 'Enclume',
    r'\bMalleus\b': 'Marteau',
    r'\bStapes\b': 'Étrier',
    r'\bStapedius\b': 'Étapedien',
    r'\bTensor tympani\b': 'Tensor du tympan',
    r'\bInternal jugular vein\b': 'Veine jugulaire interne',
    r'\bInternal carotid artery\b': 'Artère carotide interne',
    r'\bOsseous spiral lamina\b': 'Lamelle spirale osseuse',
    r'\bRound window\b': 'Fenêtre ronde',
    r'\bFenestra Rotunda\b': 'Fenêtre ronde',
    r'\bFenestra rotunda\b': 'Fenêtre ronde',
    r'\bWindow\b': 'Fenêtre',
    r'\bMuscle\b': 'Muscle',
    r'\bBone\b': 'Os',
    r'\bNerve\b': 'Nerf',
    r'\bVein\b': 'Veine',
    r'\bArtery\b': 'Artère',
    r'\bLamina\b': 'Lamelle',
    r'\bSpiral\b': 'Spirale',
    r'\bOsseous\b': 'Osseux',

    # White matter & general
    r'\bWhite matter\b': 'Substance blanche',
    r'\bWhite Matter\b': 'Substance blanche',
    r'\bGray matter\b': 'Substance grise',
    r'\bGrey matter\b': 'Substance grise',
    r'\bBackground\b': 'Fond',
    r'\bUnknown\b': 'Inconnu',
    r'\bEmpty\b': 'Vide',
    r'\bOther\b': 'Autre',
    r'\bStructure\b': 'Structure',
    r'\bStructures\b': 'Structures',
    r'\bTract\b': 'Tractus',
    r'\bTracts\b': 'Tractus',
    r'\bNucleus\b': 'Noyau',
    r'\bNuclei\b': 'Noyaux',
    r'\bSegment\b': 'Segment',
    r'\bPart\b': 'Partie',
    r'\bHead\b': 'Tête',
    r'\bBody\b': 'Corps',
    r'\bTail\b': 'Queue',
    r'\bAnterior\b': 'Antérieur',
    r'\bPosterior\b': 'Postérieur',
    r'\bSuperior\b': 'Supérieur',
    r'\bInferior\b': 'Inférieur',
    r'\bMedial\b': 'Médial',
    r'\bLateral\b': 'Latéral',
    r'\bCentral\b': 'Central',
    r'\bDorsal\b': 'Dorsal',
    r'\bVentral\b': 'Ventral',
    r'\bExternal\b': 'Externe',
    r'\bInternal\b': 'Interne',
    r'\bHorizontal\b': 'Horizontal',
    r'\bVertical\b': 'Vertical',
    r'\bColumn\b': 'Colonne',
    r'\bArea\b': 'Zone',
    r'\bRegion\b': 'Région',
    r'\bDivision\b': 'Division',
    r'\bComponent\b': 'Composant',
    r'\bSystem\b': 'Système',
    r'\bComplex\b': 'Complexe',
    r'\bFormation\b': 'Formation',
    r'\bBulb\b': 'Bulbe',
    r'\bPeduncle\b': 'Pédoncule',
    r'\bRadiation\b': 'Radiation',
    r'\bFasciculus\b': 'Fascicule',
    r'\bLemniscus\b': 'Lemnisque',
    r'\bPedunculus\b': 'Pédoncule',

    # Snake_case specific terms (NextBrain atlas)
    r'\bwhite_matter_of_forebrain\b': 'substance blanche du cerveau antérieur',
    r'\bhead_of_caudate\b': 'tête du caudé',
    r'\banterior_horn_of_lateral_ventricle\b': 'corne antérieure du ventricule latérale',
    r'\bseptum_pellucidum\b': 'cloison pellucide',
    r'\banterior_olfactory_nucleus\b': 'noyau olfactif antérieur',
    r'\bolfactory_tubercle\b': 'tubercule olfactif',
    r'\bcore_of_nucleus_accumbens\b': 'noyau du noyau accumbens',
    r'\bmedial_septal_nucleus\b': 'noyau septal médial',
    r'\bbasal_nucleus_of_meynert\b': 'noyau basal de Meynert',
    r'\bdiagonal_band\b': 'bande diagonale',
    r'\blateral_olfactory_stria\b': 'strie olfactif latérale',
    r'\boptic_nerve\b': 'nerf optique',
    r'\bbed_nucleus_of_stria_terminalis\b': 'lit du noyau de la strie terminale',
    r'\bbody_of_caudate\b': 'corps du caudé',
    r'\bexternal_segment_of_globus_pallidus\b': 'segment externe du globus pallidus',
    r'\bventral_pallidus\b': 'pallidus ventral',
    r'\blateral_olfactory_area\b': 'zone olfactif latérale',
    r'\bsubstantia_innominata\b': 'substance innominée',
    r'\banterior_commissure\b': 'commissure antérieure',
    r'\bpreoptic_region_of_hth\b': 'région préoptique du thalamus',
    r'\blateral_preoptic_area\b': 'zone préoptique latérale',
    r'\bmedian_preoptic_nucleus\b': 'noyau préoptique médian',
    r'\bwhite\b': 'substance blanche',
    r'\bmatter\b': '',
    r'\bof\b': 'du',
    r'\bhead\b': 'tête',
    r'\bcaudate\b': 'caudé',
    r'\banterior\b': 'antérieur',
    r'\bhorn\b': 'corne',
    r'\blateral\b': 'latérale',
    r'\bventricle\b': 'ventricule',
    r'\bseptum\b': 'cloison',
    r'\bpellucidum\b': 'pellucide',
    r'\bolfactory\b': 'olfactif',
    r'\bnucleus\b': 'noyau',
    r'\btubercle\b': 'tubercule',
    r'\bcore\b': 'noyau',
    r'\baccumbens\b': 'accumbens',
    r'\bclaustrum\b': 'claustrum',
    r'\bmedial\b': 'médial',
    r'\bseptal\b': 'septal',
    r'\bbasal\b': 'basal',
    r'\bmeynert\b': 'de Meynert',
    r'\bdiagonal\b': 'diagonale',
    r'\bband\b': 'bande',
    r'\bstria\b': 'strie',
    r'\boptic\b': 'optique',
    r'\bnerve\b': 'nerf',
    r'\bbed\b': 'lit',
    r'\bterminalis\b': 'terminale',
    r'\bbody\b': 'corps',
    r'\bexternal\b': 'externe',
    r'\bsegment\b': 'segment',
    r'\bglobus\b': 'globus',
    r'\bpallidus\b': 'pallidus',
    r'\bventral\b': 'ventral',
    r'\barea\b': 'zone',
    r'\binnominata\b': 'innominée',
    r'\bcommissure\b': 'commissure',
    r'\bpreoptic\b': 'préoptique',
    r'\bregion\b': 'région',
    r'\bhth\b': 'thalamus',
    r'\bmedian\b': 'médian',
    r'\bpreoptic\b': 'préoptique',
}

# Group name translations
GROUP_TRANSLATIONS = {
    'Background': 'Fond',
    'Brainstem': 'Tronc cérébral',
    'CSF/Ventricles': 'LCS / Ventricules',
    'Cerebellum': 'Cervelet',
    'Hippocampus/Limbic': 'Hippocampe / Limbique',
    'Neocortex': 'Néocortex',
    'Other': 'Autre',
    'Subcortical Nuclei': 'Noyaux sous-corticaux',
    'White Matter': 'Substance blanche',
    'Structures': 'Structures',
    'Corpus Callosum': 'Corps calleux',
    'Fornix': 'Fourche',
    'Corticospinal': 'Cortico-spinal',
    'Thalamic Radiation': 'Radiation thalamique',
    'Sagittal Stratum': 'Strate sagittale',
    'External Capsule': 'Capsule externe',
    'Cingulum': 'Cingulum',
    'Superior Longitudinal Fasciculus': 'Fascicule longitudinal supérieur',
    'Superior Fronto-Occipital Fasciculus': 'Fascicule fronto-occipital supérieur',
    'Uncinate Fasciculus': 'Fascicule unciné',
    'Tapetum': 'Tapetum',
    'Corona Radiata': 'Radiée couronne',
    'Internal Capsule': 'Capsule interne',
}

def translate_name(name: str) -> str:
    """Translate an English anatomical name to French using the term dictionary.
    
    Handles snake_case by replacing underscores with spaces, translating terms,
    then returning the French name with spaces.
    """
    # Handle snake_case: replace underscores with spaces first, then translate
    if '_' in name and not any(c.isupper() for c in name):
        spaced = name.replace('_', ' ')
        return _translate_spaced(spaced)
    
    return _translate_spaced(name)


def _translate_spaced(name: str) -> str:
    """Translate a space-separated name to French."""
    result = name
    # Sort patterns by length (longest first) to avoid partial replacements
    sorted_terms = sorted(TERMS.items(), key=lambda x: -len(x[0]))
    for pattern, replacement in sorted_terms:
        result = re.sub(pattern, replacement, result)
    return result


def translate_name(name: str) -> str:
    """Translate an English anatomical name to French using the term dictionary.
    
    Handles snake_case by:
    1. Applying full-phrase snake_case patterns first
    2. Replacing remaining underscores with spaces
    3. Applying space-based TERMS
    """
    # Step 1: Apply TERMS to the original name (snake_case patterns with underscores match here)
    result = _translate_spaced(name)
    
    # Step 2: Replace remaining underscores with spaces
    result = result.replace('_', ' ')
    
    # Step 3: Apply TERMS again to catch any remaining English words
    result = _translate_spaced(result)
    
    # Clean up double spaces
    result = re.sub(r'\s+', ' ', result).strip()
    
    return result


def translate_atlas_labels(src_path: Path, dst_path: Path, is_nextbrain: bool = False):
    """Translate labels JSON to French."""
    with open(src_path) as f:
        labels = json.load(f)

    translated = []
    for label in labels:
        fr_label = dict(label)
        fr_label['name'] = translate_name(label['name'])
        # Also translate parent_structure and structure_name
        fr_label['parent_structure'] = translate_name(label.get('parent_structure', ''))
        fr_label['structure_name'] = translate_name(label.get('structure_name', ''))
        translated.append(fr_label)

    dst_path.write_text(json.dumps(translated, indent=2, ensure_ascii=False))
    print(f"  {dst_path}: {len(translated)} labels")


def translate_groups(src_path: Path, dst_path: Path):
    """Translate groups JSON to French."""
    with open(src_path) as f:
        groups = json.load(f)

    translated = []
    for group in groups:
        fr_group = dict(group)
        fr_group['name'] = GROUP_TRANSLATIONS.get(group['name'], translate_name(group['name']))
        translated_structures = []
        for s in group.get('structures', []):
            fr_s = dict(s)
            fr_s['name'] = translate_name(s.get('name', ''))
            fr_s['parent_structure'] = translate_name(s.get('parent_structure', ''))
            translated_structures.append(fr_s)
        fr_group['structures'] = translated_structures
        translated.append(fr_group)

    dst_path.write_text(json.dumps(translated, indent=2, ensure_ascii=False))
    print(f"  {dst_path}: {len(translated)} groups")


def main():
    atlas_configs = [
        # (labels_src, labels_dst, groups_src, groups_dst, is_nextbrain)
        (ASSETS / "labels.json", ASSETS / "labels.fr.json",
         ASSETS / "groups.json", ASSETS / "groups.fr.json", False),
        (ASSETS / "nextbrain_labels.json", ASSETS / "nextbrain_labels.fr.json",
         ASSETS / "nextbrain_groups.json", ASSETS / "nextbrain_groups.fr.json", True),
        (ASSETS / "innerear" / "labels.json", ASSETS / "innerear" / "labels.fr.json",
         None, None, False),
        (ASSETS / "jhuwm" / "labels.json", ASSETS / "jhuwm" / "labels.fr.json",
         None, None, False),
    ]

    for labels_src, labels_dst, groups_src, groups_dst, is_nb in atlas_configs:
        print(f"\nTranslating {labels_src.name}...")
        if labels_src.exists():
            translate_atlas_labels(labels_src, labels_dst, is_nextbrain=is_nb)
        else:
            print(f"  SKIP (missing): {labels_src}")

        if groups_src and groups_src.exists():
            translate_groups(groups_src, groups_dst)
        elif groups_src:
            print(f"  SKIP groups (missing): {groups_src}")

    print("\nDone!")


if __name__ == "__main__":
    main()
