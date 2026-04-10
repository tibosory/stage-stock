/** Migrations idempotentes (CREATE IF NOT EXISTS). Ordre = contraintes FK. */

export const PG_MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    nom TEXT NOT NULL,
    created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS localisations (
    id TEXT PRIMARY KEY,
    nom TEXT NOT NULL,
    created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS alertes_email (
    id TEXT PRIMARY KEY,
    nom TEXT,
    email TEXT NOT NULL UNIQUE,
    role TEXT,
    created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS materiels (
    id TEXT PRIMARY KEY,
    nom TEXT NOT NULL,
    type TEXT,
    marque TEXT,
    numero_serie TEXT,
    poids_kg DOUBLE PRECISION,
    categorie_id TEXT REFERENCES categories(id),
    localisation_id TEXT REFERENCES localisations(id),
    etat TEXT DEFAULT 'bon',
    statut TEXT DEFAULT 'en stock',
    date_achat TEXT,
    date_validite TEXT,
    prochain_controle TEXT,
    intervalle_controle_jours INTEGER,
    technicien TEXT,
    qr_code TEXT,
    nfc_tag_id TEXT,
    photo_url TEXT,
    photo_local TEXT,
    notice_pdf_local TEXT,
    notice_photo_local TEXT,
    notice_pdf_url TEXT,
    notice_photo_url TEXT,
    vgp_actif INTEGER DEFAULT 0,
    vgp_periodicite_jours INTEGER,
    vgp_derniere_visite TEXT,
    vgp_libelle TEXT,
    created_at TEXT,
    updated_at TEXT,
    synced INTEGER DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS consommables (
    id TEXT PRIMARY KEY,
    nom TEXT NOT NULL,
    reference TEXT,
    unite TEXT DEFAULT 'pièce',
    stock_actuel INTEGER DEFAULT 0,
    seuil_minimum INTEGER DEFAULT 5,
    categorie_id TEXT REFERENCES categories(id),
    localisation_id TEXT REFERENCES localisations(id),
    fournisseur TEXT,
    prix_unitaire DOUBLE PRECISION,
    qr_code TEXT,
    nfc_tag_id TEXT,
    created_at TEXT,
    updated_at TEXT,
    synced INTEGER DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS prets (
    id TEXT PRIMARY KEY,
    numero_feuille TEXT,
    statut TEXT DEFAULT 'en cours',
    emprunteur TEXT NOT NULL,
    organisation TEXT,
    telephone TEXT,
    email TEXT,
    date_depart TEXT NOT NULL,
    retour_prevu TEXT,
    retour_reel TEXT,
    valeur_estimee DOUBLE PRECISION,
    commentaire TEXT,
    signature_emprunteur_data TEXT,
    signed_at TEXT,
    emprunteur_user_id TEXT,
    created_at TEXT,
    updated_at TEXT,
    synced INTEGER DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS pret_materiels (
    id TEXT PRIMARY KEY,
    pret_id TEXT NOT NULL REFERENCES prets(id) ON DELETE CASCADE,
    materiel_id TEXT NOT NULL REFERENCES materiels(id),
    quantite INTEGER DEFAULT 1,
    retourne INTEGER DEFAULT 0,
    etat_au_retour TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS mouvements_stock (
    id TEXT PRIMARY KEY,
    consommable_id TEXT NOT NULL REFERENCES consommables(id),
    type TEXT NOT NULL,
    quantite INTEGER NOT NULL,
    note TEXT,
    created_at TEXT
  )`,
];

export async function runPgMigrations(client: { query: (sql: string) => Promise<unknown> }) {
  for (const sql of PG_MIGRATIONS) {
    await client.query(sql);
  }
}
