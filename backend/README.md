# Stage Stock — API backend (PostgreSQL)

Serveur **Node.js 20+** avec **Express** et base **PostgreSQL** (`pg`). Les tables sont créées automatiquement au démarrage si elles n’existent pas.

## Prérequis

1. Une instance PostgreSQL (locale, Docker, Supabase, etc.).
2. Une base dédiée, par exemple :

```sql
CREATE DATABASE stagestock;
```

## Configuration

```bash
cd backend
cp .env.example .env
```

Renseignez **`DATABASE_URL`** (obligatoire), par exemple :

`postgresql://USER:MOTDEPASSE@127.0.0.1:5432/stagestock`

## Démarrage

```bash
npm install
npm run dev
```

- Santé : [http://127.0.0.1:3847/health](http://127.0.0.1:3847/health) (vérifie aussi la connexion Postgres).
- Préfixe API : `/api/…`

## Production

```bash
npm run build
node server.js
```

(`npm start` → `node server.js` après `npm run build`.)

## Variables d’environnement

| Variable        | Description                                      |
|----------------|--------------------------------------------------|
| `PORT`         | Port HTTP (défaut `3847`)                        |
| `DATABASE_URL` | Chaîne de connexion PostgreSQL (**obligatoire**) |
| `API_KEY`      | Si défini, requis sur toutes les routes `/api/*` |

## Routes principales

| Méthode | Chemin | Rôle |
|--------|--------|------|
| GET | `/health` | Statut + ping PostgreSQL (sans auth API) |
| GET/POST | `/api/materiels` | Liste / création (upsert par `id`) |
| GET/PUT/DELETE | `/api/materiels/:id` | |
| GET/POST | `/api/consommables` | |
| POST | `/api/consommables/:id/stock` | Body `{ "delta": number, "note"?: string }` |
| GET/POST | `/api/prets` | Création avec `{ "pret": {...}, "materiel_ids": [] }` |
| GET | `/api/sync/snapshot` | Export JSON complet |
| POST | `/api/sync/bulk` | Upsert en masse |

Authentification optionnelle : `X-API-Key` ou `Authorization: Bearer …` si `API_KEY` est défini.

## Déploiement Railway (tout sur un même projet)

1. **Nouveau projet** → ajouter **PostgreSQL**, puis **GitHub Repo** pour l’API.
2. Service **Web** : **Settings** → **Root Directory** = `backend` (si le repo contient aussi l’app Expo).
3. **Variables** du service Web : ajouter une **référence** à `DATABASE_URL` depuis le plugin Postgres.
4. Le fichier **`railway.json`** fixe déjà :
   - build : `npm install --include=dev && npm run build`
   - start : `npm start`
   - healthcheck : `/health`
5. **Networking** → générer un domaine public ; tester `https://…/health`.

Optionnel : variable **`API_KEY`** sur le service Web pour sécuriser `/api/*`.

## Lien avec l’app Expo

L’application mobile utilise SQLite local et optionnellement Supabase. Ce backend est une **API PostgreSQL autonome** ; la brancher dans l’app suppose un client HTTP et une URL accessible (`EXPO_PUBLIC_…`).
