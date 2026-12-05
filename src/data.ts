/**
 * Données du site — un seul endroit à modifier.
 *
 * Les correspondances photo → produit ont été faites à l'œil en comparant
 * avec la boutique SumUp (déc. 2026). À vérifier par Liv, surtout la n°1.
 */

export const SHOP_URL = "https://liv-brandberg-ceramic.sumupstore.com/";
export const SHOP_PRODUCTS_URL = "https://liv-brandberg-ceramic.sumupstore.com/produits";
export const INSTAGRAM_URL = "https://www.instagram.com/aleas.ceramique/";
export const ATELIER_URL = "https://monatelier.app/atelier/aleas-ceramique-75019-paris";
export const MAPS_URL =
  "https://www.google.com/maps/search/?api=1&query=79%2C%20Rue%20Rebeval%2C%2075019%20Paris";

export type Piece = {
  /** Numéro d'inventaire affiché (N° 01…). */
  n: number;
  name: string;
  /** Prix affiché, tel que sur la boutique. */
  price: string;
  /** Slug de la fiche produit SumUp. */
  slug: string;
  /** Chemin de l'image (dans /public). */
  img: string;
};

const p = (n: number, name: string, price: string, slug: string): Piece => ({
  n,
  name,
  price,
  slug,
  img: `pieces/piece-${n}`,
});

export const PIECES: Piece[] = [
  p(1, "Assiette creuse", "30 €", "assiette-creuse"),
  p(2, "Cendrier bleu", "35 €", "cendrier-bleu"),
  p(3, "Assiette jaune-bleu", "20 €", "assiette-jaune-bleu"),
  p(4, "Plat bleu", "60 €", "plat-bleu"),
  p(5, "Plat moucheté", "60 €", "plat-mouchete"),
  p(6, "Vase Ondée Bleu", "125 €", "vase-ondee-bleu"),
  p(7, "Vase Monolithe Moucheté", "150 €", "vase-monolithe-mouchete"),
  p(8, "Saladier", "85 €", "saladier"),
  p(9, "Ramequin blanc-noir", "15 €", "ramequin-blanc-noir"),
  p(10, "Pot bleu-blanc", "28 €", "pot-bleu-blanc"),
  p(11, "Ramequin moucheté", "15 €", "ramequin-mouchete"),
];

export const productUrl = (slug: string) =>
  `https://liv-brandberg-ceramic.sumupstore.com/product/${slug}`;

export const pad2 = (n: number) => String(n).padStart(2, "0");
