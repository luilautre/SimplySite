# SimplySite

SimplySite est un framework Node.js minimal pour créer un projet web multi-dossiers. Il sert les fichiers statiques, exécute des routes API en JavaScript ou Python et compile les fichiers TypeScript et TSX.

## Prérequis

- Node.js 18 ou supérieur
- npm
- Python 3 uniquement si tu utilises des fichiers API `.py`

## Installation du CLI

Le projet peut être installé directement depuis GitHub, sans publication sur npm :

```bash
npm install -g github:luilautre/simplysite
```

Le nom de la commande est **`simplysite`**.

## Créer un projet

Dans le dossier où tu souhaites créer ton projet :

```bash
simplysite init
```

Ou dans un nouveau sous-dossier :

```bash
simplysite init mon-projet
cd mon-projet
```

Puis installe les dépendances du projet et démarre le serveur :

```bash
npm install
npm run dev
```

Le serveur de développement utilise le port `3000` par défaut. La variable d'environnement `PORT` permet de choisir un autre port.

En mode `dev`, SimplySite vérifie toutes les 5 minutes si le dépôt GitHub contient une nouvelle version du framework. Si une mise à jour est détectée, elle est installée automatiquement dans le projet puis le serveur de développement redémarre. Cette vérification nécessite une connexion Internet. Les commandes `build` et `start` ne déclenchent pas cette vérification.

## Commandes

| Commande | Description |
| --- | --- |
| `simplysite init [directory]` | Initialise un projet |
| `simplysite dev` | Compile en mode développement puis démarre le serveur avec surveillance des fichiers |
| `simplysite build` | Génère le dossier `build/` |
| `simplysite start` | Génère le build puis démarre le serveur |

Dans un projet initialisé, les scripts npm permettent normalement d'appeler ces commandes avec `npm run dev`, `npm run build` et `npm start`.

## Structure créée

L'initialisation crée cette structure de départ :

```text
mon-projet/
├── package.json
├── simplicity.json
├── public/
│   ├── index.html
│   ├── 404.html
│   ├── styles/
│   │   └── style.css
│   └── scripts/
│       └── script.js
├── api/
│   ├── 404.html
│   ├── hello.js
│   └── hello.py
├── php/
│   └── blog/
│       └── index.php
├── src/
│   └── ts/
│       └── index.ts
├── tsx/
│   └── index.tsx
└── build/
```

## Configuration

Le fichier `simplicity.json` configure les dossiers, les bibliothèques injectées dans les pages HTML et l'ordre de priorité :

```json
{
  "folders": {
    "public/": "static",
    "api/": "api",
    "php/": "php",
    "src/": "typescript",
    "tsx/": "tsx"
  },
  "include": [
    ["/public", "jQuery", "Bootstrap"],
    ["/src", "jQuery"]
  ],
  "priority": {
    "api/": 0,
    "public/": 1,
    "src/": 2,
    "tsx/": 3,
    "php/": 4,
    "default": 5
  }
}
```

- **folders** associe chaque dossier source à son type.
- **include** indique les bibliothèques à injecter dans les fichiers HTML du dossier correspondant. Les bibliothèques intégrées actuellement sont jQuery et Bootstrap.
- **priority** définit l'ordre de traitement des dossiers. La valeur numérique la plus faible passe en premier.

## API

Les dossiers sont montés à la racine du site (`/`) : les noms `api/`, `php/` et `public/` ne font pas partie des URL. Par exemple, `api/hello.js` répond sur `/hello`, et `public/contact.html` est accessible sur `/contact.html`. En cas de conflit, l'ordre `priority` de `simplysite.json` détermine quel dossier est consulté en premier.

Les routes API sont placées dans `api/`. Les fichiers JavaScript `.js`, `.mjs` et `.cjs` sont exécutés avec Node.js. Un module JavaScript doit exporter une fonction `default` ou `handler` qui reçoit `(req, res)).

Exemple : `api/hello.js`

```js
export default function (req, res) {
  res.json({
    message: "Hello from SimplySite API",
    method: req.method,
    url: req.url
  });
}
```

Les fichiers PHP sont mappés à la racine, mais leur exécution n'est pas encore prise en charge : une requête vers un fichier `.php` renvoie HTTP 501. Les fichiers Python `.py` sont exécutés avec Python 3. Le script reçoit les informations de la requête en JSON sur l'entrée standard et doit écrire sur la sortie standard un objet JSON contenant éventuellement `status`, `headers` et `body`.

Exemple : `api/hello.py`

```python
import json

def handler(request):
    return {
        "status": 200,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps({"message": "Hello from Python API"})
    }

print(json.dumps(handler(json.load(__import__("sys").stdin))))
```

## Fallback API

Si une route n'existe pas, SimplySite recherche progressivement un fichier de fallback. Par exemple, pour une requête vers `/users/123`, il recherche notamment :

1. `api/users/123.js` (et les autres extensions API prises en charge)
2. `api/users/123/index.js`
3. `api/users/404.js`
4. `api/404.js`
5. `api/404.html`

Le fichier HTML `api/404.html` est utilisé comme réponse 404 globale si aucun handler API correspondant n'est trouvé. Les handlers de fallback reçoivent l'URL de la requête originale dans `req.url` et son chemin dans `req.path`.

## Build et exécution

`simplysite build` génère le dossier `build/` :

- les ressources statiques sont copiées ;
- les dossiers API et PHP sont copiés ;
- les fichiers TypeScript et TSX sont compilés en JavaScript pour le navigateur ;
- les bibliothèques configurées dans `include` sont ajoutées aux pages HTML concernées.

`simplysite start` effectue le build puis démarre le serveur à partir du dossier généré.

## Licence

MIT
