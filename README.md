# SimplySite

Framework npm multi-langage minimal : fichiers statiques, API Node.js/Python et compilation TypeScript/TSX.

## Installation

```bash
npm install -g simplicity
simplicity init
npm install
npm run dev
```

## API

Dans `api/`, les extensions `.js`, `.mjs`, `.cjs` et `.py` sont exécutées à la demande, sans compilation. JavaScript exporte une fonction `default` ou `handler(req, res)`. Python 3 reçoit un objet JSON sur stdin et doit écrire un objet JSON de réponse sur stdout.

## Fallback progressif

Pour `GET /api/users/123`, Simplicity cherche successivement :

1. `api/users/123.js` (et autres extensions prises en charge)
2. `api/users/123/index.js`
3. `api/users/404.js`
4. `api/404.js`
5. `api/404.html`

Le handler fallback reçoit la requête originale (`req.url` et `req.path`), et doit renvoyer le statut HTTP 404. Exemple : `res.status(404).json({ error: 'Not found' })`.

Le plus petit nombre de `priority` est exploré en premier. Par défaut, `api/` précède `public/`.

## Build et start

`start` prépare `build/`, copie les ressources statiques/API/PHP et compile uniquement TypeScript/TSX. Les scripts API JavaScript et Python sont exécutés directement à la demande.

Les langages autres que JavaScript et Python nécessitent une autorisation explicite avant activation.
