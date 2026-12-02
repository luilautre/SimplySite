# SimplySite components

Les composants sont des fonctions JavaScript/JSX exécutées côté serveur. Les dossiers où SimplySite cherche les composants sont choisis avec `componentFolders` dans `simplysite.json`. Par défaut, la recherche porte sur les dossiers déjà déclarés dans `folders` parmi `public/`, `php/` et `src/`.

```json
{
  "folders": {
    "public/": "static",
    "php/": "php",
    "src/": "typescript"
  },
  "componentFolders": ["public/", "php/", "src/"]
}
```

Un composant doit porter le même nom que son fichier (sans extension), commencer par une majuscule et retourner du JSX. Exemple dans `src/Bouton.jsx` :

```jsx
function Bouton(les, proprietes) {
  return <button disabled={les}>{proprietes}</button>;
}
```

Puis dans une page HTML servie par le serveur SimplySite :

```html
<Bouton les="true" proprietes="Valider" />
```

Les attributs sont transmis à la fonction dans leur ordre d’apparition. Le composant est exécuté par le serveur et son résultat remplace sa balise. Cette fonctionnalité s’applique aux réponses HTML servies par `simplysite dev` et `simplysite start`.
