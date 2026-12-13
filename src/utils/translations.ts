export type Lang = 'en' | 'fr';

export const TRANSLATIONS: Record<Lang, Record<string, string>> = {
  en: {
    atlas: 'Atlas',
    contrast: 'Contrast',
    hideAll: 'Hide All',
    showAll: 'Show All',
    colorSubgroup: 'Color Subgroup',
    reset: 'Reset',
    axial: 'Axial',
    coronal: 'Coronal',
    sagittal: 'Sagittal',
    loading: 'Loading PolyAtlas…',
    preparing: 'Preparing neuroanatomy viewer',
    background: 'Background',
    unknown: 'Unknown',
    source: 'Atlas source',
    innerEar: 'Inner Ear',
    jhuwm: 'JHU WM Tract',
    cardiac: 'Cardiac',
    en: 'EN',
    fr: 'FR',
  },
  fr: {
    atlas: 'Atlas',
    contrast: 'Contraste',
    hideAll: 'Tout masquer',
    showAll: 'Tout afficher',
    colorSubgroup: 'Colorer sous-groupe',
    reset: 'Réinitialiser',
    axial: 'Axial',
    coronal: 'Coronal',
    sagittal: 'Sagittal',
    loading: 'Chargement de PolyAtlas…',
    preparing: 'Préparation du visualiseur de neuroanatomie',
    background: 'Fond',
    unknown: 'Inconnu',
    source: 'Source de l’atlas',
    innerEar: 'Oreille interne',
    jhuwm: 'Tractus WM JHU',
    cardiac: 'Cardiaque',
    en: 'EN',
    fr: 'FR',
  },
};

export function t(key: string, lang: Lang): string {
  return TRANSLATIONS[lang][key] ?? TRANSLATIONS['en'][key] ?? key;
}

export const PLANE_LABELS: Record<Lang, Record<'axial' | 'coronal' | 'sagittal', string>> = {
  en: {
    axial: 'Axial',
    coronal: 'Coronal',
    sagittal: 'Sagittal',
  },
  fr: {
    axial: 'Axial',
    coronal: 'Coronal',
    sagittal: 'Sagittal',
  },
};
