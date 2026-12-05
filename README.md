# Aléas — site vitrine

Deux pages :

- `index.html` — accueil « pop-up store » (affiche, manifeste, accrochage, ateliers, lieu).
- `collection.html` — la collection en cylindre 3D (reprise de `site-liv-v2`). Clic au centre → boutique SumUp.

## Lancer en local

```
npm install
npm run dev      # http://localhost:5180
```

## Mettre en ligne

```
npm run build    # génère dist/, à déposer tel quel (GitHub Pages, Netlify, OVH…)
```

## Modifier le contenu

- Pièces (nom, prix, lien boutique, photo) : `src/data.ts`
- Photos des pièces : `public/pieces/piece-N.webp` (640×960, fond blanc)
- Textes de l'accueil : `index.html`

## En ligne

https://lenndeumss.github.io/aleas-ceramique/ — chaque push sur `main` reconstruit et republie le site (GitHub Actions, `.github/workflows/deploy.yml`).
