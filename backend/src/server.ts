import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { openDatabase, type PgPool } from './db.js';
import { generateId } from './util.js';
import { apiKeyAuth } from './middleware/apiKey.js';

const PORT = Number(process.env.PORT) || 3847;

const MAT_COLS = [
  'id', 'nom', 'type', 'marque', 'numero_serie', 'poids_kg', 'categorie_id', 'localisation_id',
  'etat', 'statut', 'date_achat', 'date_validite', 'prochain_controle', 'intervalle_controle_jours',
  'technicien', 'qr_code', 'nfc_tag_id', 'photo_url', 'photo_local',
  'notice_pdf_local', 'notice_photo_local', 'notice_pdf_url', 'notice_photo_url',
  'vgp_actif', 'vgp_periodicite_jours', 'vgp_derniere_visite', 'vgp_libelle',
  'created_at', 'updated_at', 'synced',
] as const;

const CONS_COLS = [
  'id', 'nom', 'reference', 'unite', 'stock_actuel', 'seuil_minimum',
  'categorie_id', 'localisation_id', 'fournisseur', 'prix_unitaire', 'qr_code', 'nfc_tag_id',
  'created_at', 'updated_at', 'synced',
] as const;

const PRET_COLS = [
  'id', 'numero_feuille', 'statut', 'emprunteur', 'organisation', 'telephone', 'email',
  'date_depart', 'retour_prevu', 'retour_reel', 'valeur_estimee', 'commentaire',
  'signature_emprunteur_data', 'signed_at', 'emprunteur_user_id',
  'created_at', 'updated_at', 'synced',
] as const;

const PM_COLS = ['id', 'pret_id', 'materiel_id', 'quantite', 'retourne', 'etat_au_retour'] as const;

function upsertByIdSql(table: string, cols: readonly string[]): string {
  const ph = cols.map((_, i) => `$${i + 1}`).join(', ');
  const updates = cols.filter(c => c !== 'id').map(c => `${c} = EXCLUDED.${c}`).join(', ');
  return `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${ph})
    ON CONFLICT (id) DO UPDATE SET ${updates}`;
}

function rowVals(cols: readonly string[], row: Record<string, unknown>): unknown[] {
  return cols.map(c => row[c]);
}

function nowIso() {
  return new Date().toISOString();
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}

function intOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseInt(String(v), 10);
  return Number.isFinite(n) ? n : null;
}

function vgpActifToInt(v: unknown): number {
  if (v === true || v === 1) return 1;
  if (v === false || v === 0) return 0;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s === '1' || s === 'true' || s === 'oui' || s === 'yes') return 1;
  }
  return 0;
}

function pickMaterielRow(body: Record<string, unknown>, id: string, createdAt: string) {
  const t = nowIso();
  return {
    id,
    nom: String(body.nom ?? 'Sans nom'),
    type: body.type != null ? String(body.type) : null,
    marque: body.marque != null ? String(body.marque) : null,
    numero_serie: body.numero_serie != null ? String(body.numero_serie) : null,
    poids_kg: numOrNull(body.poids_kg),
    categorie_id: body.categorie_id != null ? String(body.categorie_id) : null,
    localisation_id: body.localisation_id != null ? String(body.localisation_id) : null,
    etat: body.etat != null ? String(body.etat) : 'bon',
    statut: body.statut != null ? String(body.statut) : 'en stock',
    date_achat: body.date_achat != null ? String(body.date_achat) : null,
    date_validite: body.date_validite != null ? String(body.date_validite) : null,
    prochain_controle: body.prochain_controle != null ? String(body.prochain_controle) : null,
    intervalle_controle_jours: intOrNull(body.intervalle_controle_jours),
    technicien: body.technicien != null ? String(body.technicien) : null,
    qr_code: body.qr_code != null ? String(body.qr_code) : id,
    nfc_tag_id: body.nfc_tag_id != null ? String(body.nfc_tag_id) : null,
    photo_url: body.photo_url != null ? String(body.photo_url) : null,
    photo_local: body.photo_local != null ? String(body.photo_local) : null,
    notice_pdf_local: body.notice_pdf_local != null ? String(body.notice_pdf_local) : null,
    notice_photo_local: body.notice_photo_local != null ? String(body.notice_photo_local) : null,
    notice_pdf_url: body.notice_pdf_url != null ? String(body.notice_pdf_url) : null,
    notice_photo_url: body.notice_photo_url != null ? String(body.notice_photo_url) : null,
    vgp_actif: vgpActifToInt(body.vgp_actif),
    vgp_periodicite_jours: intOrNull(body.vgp_periodicite_jours),
    vgp_derniere_visite: body.vgp_derniere_visite != null ? String(body.vgp_derniere_visite) : null,
    vgp_libelle: body.vgp_libelle != null ? String(body.vgp_libelle) : null,
    created_at: body.created_at != null ? String(body.created_at) : createdAt,
    updated_at: t,
    synced: 1,
  };
}

function patchAllowed(
  body: Record<string, unknown>,
  allowed: readonly string[],
  extras: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...extras };
  for (const k of allowed) {
    if (k in body) (out as any)[k] = body[k];
  }
  return out;
}

const SQL_MATERIEL_UPSERT = upsertByIdSql('materiels', MAT_COLS);
const SQL_CONS_UPSERT = upsertByIdSql('consommables', CONS_COLS);
const SQL_PRET_UPSERT = upsertByIdSql('prets', PRET_COLS);
const SQL_PM_UPSERT = upsertByIdSql('pret_materiels', PM_COLS);

export function createApp(pool: PgPool) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '12mb' }));

  app.get('/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ ok: true, service: 'stagestock-backend', db: 'postgresql', time: nowIso() });
    } catch {
      res.status(503).json({ ok: false, service: 'stagestock-backend', error: 'PostgreSQL indisponible' });
    }
  });

  const api = express.Router();
  api.use(apiKeyAuth);

  api.get('/materiels', async (_req, res) => {
    const { rows } = await pool.query('SELECT * FROM materiels ORDER BY updated_at DESC NULLS LAST');
    res.json(rows);
  });

  api.get('/materiels/:id', async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM materiels WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  });

  api.post('/materiels', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : generateId();
    const t = nowIso();
    const row = pickMaterielRow(body, id, t);
    await pool.query(SQL_MATERIEL_UPSERT, rowVals(MAT_COLS, row as any));
    res.status(201).json(row);
  });

  api.put('/materiels/:id', async (req, res) => {
    const id = req.params.id;
    const curR = await pool.query('SELECT * FROM materiels WHERE id = $1', [id]);
    const cur = curR.rows[0] as Record<string, unknown> | undefined;
    if (!cur) return res.status(404).json({ error: 'Not found' });
    const body = req.body as Record<string, unknown>;
    const merged = { ...cur, ...body, id, updated_at: nowIso(), synced: 1 };
    const row = pickMaterielRow(merged, id, String(cur.created_at ?? nowIso()));
    await pool.query(SQL_MATERIEL_UPSERT, rowVals(MAT_COLS, row as any));
    res.json(row);
  });

  api.delete('/materiels/:id', async (req, res) => {
    const r = await pool.query('DELETE FROM materiels WHERE id = $1', [req.params.id]);
    if (r.rowCount === 0) return res.status(404).json({ error: 'Not found' });
    res.status(204).send();
  });

  api.get('/consommables', async (_req, res) => {
    const { rows } = await pool.query('SELECT * FROM consommables ORDER BY updated_at DESC NULLS LAST');
    res.json(rows);
  });

  api.get('/consommables/:id', async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM consommables WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  });

  api.post('/consommables', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : generateId();
    const t = nowIso();
    const qr = body.qr_code != null ? String(body.qr_code) : id;
    const row = {
      id,
      nom: String(body.nom ?? 'Sans nom'),
      reference: body.reference != null ? String(body.reference) : null,
      unite: body.unite != null ? String(body.unite) : 'pièce',
      stock_actuel: intOrNull(body.stock_actuel) ?? 0,
      seuil_minimum: intOrNull(body.seuil_minimum) ?? 5,
      categorie_id: body.categorie_id != null ? String(body.categorie_id) : null,
      localisation_id: body.localisation_id != null ? String(body.localisation_id) : null,
      fournisseur: body.fournisseur != null ? String(body.fournisseur) : null,
      prix_unitaire: numOrNull(body.prix_unitaire),
      qr_code: qr,
      nfc_tag_id: body.nfc_tag_id != null ? String(body.nfc_tag_id) : null,
      created_at: body.created_at != null ? String(body.created_at) : t,
      updated_at: t,
      synced: 1,
    };
    await pool.query(SQL_CONS_UPSERT, rowVals(CONS_COLS, row as any));
    res.status(201).json(row);
  });

  api.put('/consommables/:id', async (req, res) => {
    const id = req.params.id;
    const curR = await pool.query('SELECT * FROM consommables WHERE id = $1', [id]);
    const cur = curR.rows[0] as Record<string, unknown> | undefined;
    if (!cur) return res.status(404).json({ error: 'Not found' });
    const body = req.body as Record<string, unknown>;
    const allowed = CONS_COLS.filter(c => c !== 'id' && c !== 'created_at') as string[];
    const patch = patchAllowed(body, allowed, {});
    const merged = { ...cur, ...patch, id, updated_at: nowIso(), synced: 1 } as Record<string, unknown>;
    await pool.query(SQL_CONS_UPSERT, rowVals(CONS_COLS, merged));
    res.json(merged);
  });

  api.delete('/consommables/:id', async (req, res) => {
    const r = await pool.query('DELETE FROM consommables WHERE id = $1', [req.params.id]);
    if (r.rowCount === 0) return res.status(404).json({ error: 'Not found' });
    res.status(204).send();
  });

  api.post('/consommables/:id/stock', async (req, res) => {
    const id = req.params.id;
    const delta = intOrNull((req.body as any)?.delta);
    if (delta === null || delta === 0) {
      return res.status(400).json({ error: 'Body.delta (nombre) requis' });
    }
    const note = (req.body as any)?.note != null ? String((req.body as any).note) : null;
    const t = nowIso();
    const u = await pool.query(
      `UPDATE consommables SET stock_actuel = GREATEST(0, stock_actuel + $1), updated_at = $2, synced = 1 WHERE id = $3`,
      [delta, t, id]
    );
    if (u.rowCount === 0) return res.status(404).json({ error: 'Not found' });
    await pool.query(
      'INSERT INTO mouvements_stock (id, consommable_id, type, quantite, note, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [generateId(), id, delta >= 0 ? 'entrée' : 'sortie', Math.abs(delta), note, t]
    );
    const { rows } = await pool.query('SELECT * FROM consommables WHERE id = $1', [id]);
    res.json(rows[0]);
  });

  api.get('/prets', async (_req, res) => {
    const today = nowIso().split('T')[0];
    const t = nowIso();
    await pool.query(
      `UPDATE prets SET statut = 'en retard', updated_at = $1
       WHERE statut = 'en cours' AND retour_prevu IS NOT NULL AND retour_prevu < $2`,
      [t, today]
    );
    const { rows } = await pool.query('SELECT * FROM prets ORDER BY created_at DESC NULLS LAST');
    res.json(rows);
  });

  api.get('/prets/:id', async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM prets WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  });

  api.get('/prets/:id/lignes', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT pm.*, m.nom as materiel_nom FROM pret_materiels pm
       JOIN materiels m ON m.id = pm.materiel_id WHERE pm.pret_id = $1`,
      [req.params.id]
    );
    res.json(rows);
  });

  api.post('/prets', async (req, res) => {
    const raw = req.body as { pret?: Record<string, unknown>; materiel_ids?: string[] };
    const pret = (raw.pret ?? raw) as Record<string, unknown>;
    const materielIds = Array.isArray(raw.materiel_ids) ? raw.materiel_ids : [];
    const id = typeof pret.id === 'string' && pret.id.trim() ? pret.id.trim() : generateId();
    const t = nowIso();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO prets (id, numero_feuille, statut, emprunteur, organisation, telephone, email,
          date_depart, retour_prevu, retour_reel, valeur_estimee, commentaire,
          signature_emprunteur_data, signed_at, emprunteur_user_id, created_at, updated_at, synced)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, 1)`,
        [
          id,
          pret.numero_feuille != null ? String(pret.numero_feuille) : null,
          pret.statut != null ? String(pret.statut) : 'en cours',
          String(pret.emprunteur ?? ''),
          pret.organisation != null ? String(pret.organisation) : null,
          pret.telephone != null ? String(pret.telephone) : null,
          pret.email != null ? String(pret.email) : null,
          String(pret.date_depart ?? t),
          pret.retour_prevu != null ? String(pret.retour_prevu) : null,
          pret.retour_reel != null ? String(pret.retour_reel) : null,
          numOrNull(pret.valeur_estimee),
          pret.commentaire != null ? String(pret.commentaire) : null,
          pret.signature_emprunteur_data != null ? String(pret.signature_emprunteur_data) : null,
          pret.signed_at != null ? String(pret.signed_at) : null,
          pret.emprunteur_user_id != null ? String(pret.emprunteur_user_id) : null,
          t,
          t,
        ]
      );
      for (const mid of materielIds) {
        await client.query(
          'INSERT INTO pret_materiels (id, pret_id, materiel_id, quantite, retourne, etat_au_retour) VALUES ($1, $2, $3, 1, 0, NULL)',
          [generateId(), id, mid]
        );
        await client.query("UPDATE materiels SET statut = 'en prêt', updated_at = $1, synced = 1 WHERE id = $2", [
          t,
          mid,
        ]);
      }
      await client.query('COMMIT');
    } catch (e: any) {
      try {
        await client.query('ROLLBACK');
      } catch {
        /* ignore */
      }
      return res.status(400).json({ error: e?.message ?? 'Insert failed' });
    } finally {
      client.release();
    }
    const { rows } = await pool.query('SELECT * FROM prets WHERE id = $1', [id]);
    res.status(201).json(rows[0]);
  });

  api.put('/prets/:id', async (req, res) => {
    const id = req.params.id;
    const curR = await pool.query('SELECT * FROM prets WHERE id = $1', [id]);
    const cur = curR.rows[0] as Record<string, unknown> | undefined;
    if (!cur) return res.status(404).json({ error: 'Not found' });
    const body = req.body as Record<string, unknown>;
    const allowed = PRET_COLS.filter(c => !['id', 'created_at'].includes(c));
    const patch = patchAllowed(body, allowed, {});
    const merged = { ...cur, ...patch, id, updated_at: nowIso(), synced: 1 } as Record<string, unknown>;
    await pool.query(SQL_PRET_UPSERT, rowVals(PRET_COLS, merged));
    res.json(merged);
  });

  api.delete('/prets/:id', async (req, res) => {
    const id = req.params.id;
    const ex = await pool.query('SELECT 1 FROM prets WHERE id = $1', [id]);
    if (ex.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    const t = nowIso();
    const midsR = await pool.query('SELECT materiel_id FROM pret_materiels WHERE pret_id = $1', [id]);
    const mids = midsR.rows as { materiel_id: string }[];
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM pret_materiels WHERE pret_id = $1', [id]);
      await client.query('DELETE FROM prets WHERE id = $1', [id]);
      for (const { materiel_id } of mids) {
        await client.query("UPDATE materiels SET statut = 'en stock', updated_at = $1, synced = 1 WHERE id = $2", [
          t,
          materiel_id,
        ]);
      }
      await client.query('COMMIT');
    } catch (e: any) {
      try {
        await client.query('ROLLBACK');
      } catch {
        /* ignore */
      }
      return res.status(500).json({ error: e?.message ?? 'Delete failed' });
    } finally {
      client.release();
    }
    res.status(204).send();
  });

  api.get('/categories', async (_req, res) => {
    const { rows } = await pool.query('SELECT * FROM categories ORDER BY nom');
    res.json(rows);
  });

  api.post('/categories', async (req, res) => {
    const nom = String((req.body as any)?.nom ?? '').trim();
    if (!nom) return res.status(400).json({ error: 'nom requis' });
    const id =
      typeof (req.body as any)?.id === 'string' && (req.body as any).id.trim()
        ? (req.body as any).id.trim()
        : generateId();
    const t = nowIso();
    await pool.query(
      `INSERT INTO categories (id, nom, created_at) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET nom = EXCLUDED.nom`,
      [id, nom, t]
    );
    const { rows } = await pool.query('SELECT * FROM categories WHERE id = $1', [id]);
    res.status(201).json(rows[0]);
  });

  api.delete('/categories/:id', async (req, res) => {
    const r = await pool.query('DELETE FROM categories WHERE id = $1', [req.params.id]);
    if (r.rowCount === 0) return res.status(404).json({ error: 'Not found' });
    res.status(204).send();
  });

  api.get('/localisations', async (_req, res) => {
    const { rows } = await pool.query('SELECT * FROM localisations ORDER BY nom');
    res.json(rows);
  });

  api.post('/localisations', async (req, res) => {
    const nom = String((req.body as any)?.nom ?? '').trim();
    if (!nom) return res.status(400).json({ error: 'nom requis' });
    const id =
      typeof (req.body as any)?.id === 'string' && (req.body as any).id.trim()
        ? (req.body as any).id.trim()
        : generateId();
    const t = nowIso();
    await pool.query(
      `INSERT INTO localisations (id, nom, created_at) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET nom = EXCLUDED.nom`,
      [id, nom, t]
    );
    const { rows } = await pool.query('SELECT * FROM localisations WHERE id = $1', [id]);
    res.status(201).json(rows[0]);
  });

  api.delete('/localisations/:id', async (req, res) => {
    const r = await pool.query('DELETE FROM localisations WHERE id = $1', [req.params.id]);
    if (r.rowCount === 0) return res.status(404).json({ error: 'Not found' });
    res.status(204).send();
  });

  api.get('/alertes-email', async (_req, res) => {
    const { rows } = await pool.query('SELECT * FROM alertes_email ORDER BY email');
    res.json(rows);
  });

  api.post('/alertes-email', async (req, res) => {
    const email = String((req.body as any)?.email ?? '').trim();
    if (!email) return res.status(400).json({ error: 'email requis' });
    const id =
      typeof (req.body as any)?.id === 'string' && (req.body as any).id.trim()
        ? (req.body as any).id.trim()
        : generateId();
    const nom = (req.body as any)?.nom != null ? String((req.body as any).nom) : null;
    const role = (req.body as any)?.role != null ? String((req.body as any).role) : null;
    const t = nowIso();
    await pool.query(
      `INSERT INTO alertes_email (id, nom, email, role, created_at) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET nom = EXCLUDED.nom, email = EXCLUDED.email, role = EXCLUDED.role`,
      [id, nom, email, role, t]
    );
    const { rows } = await pool.query('SELECT * FROM alertes_email WHERE id = $1', [id]);
    res.status(201).json(rows[0]);
  });

  api.delete('/alertes-email/:id', async (req, res) => {
    const r = await pool.query('DELETE FROM alertes_email WHERE id = $1', [req.params.id]);
    if (r.rowCount === 0) return res.status(404).json({ error: 'Not found' });
    res.status(204).send();
  });

  api.get('/mouvements', async (req, res) => {
    const cid = typeof req.query.consommable_id === 'string' ? req.query.consommable_id : null;
    if (cid) {
      const { rows } = await pool.query(
        'SELECT * FROM mouvements_stock WHERE consommable_id = $1 ORDER BY created_at DESC NULLS LAST',
        [cid]
      );
      res.json(rows);
    } else {
      const { rows } = await pool.query(
        'SELECT * FROM mouvements_stock ORDER BY created_at DESC NULLS LAST LIMIT 500'
      );
      res.json(rows);
    }
  });

  api.get('/sync/snapshot', async (_req, res) => {
    const [materiels, consommables, prets, pret_materiels, categories, localisations, alertes_email] =
      await Promise.all([
        pool.query('SELECT * FROM materiels'),
        pool.query('SELECT * FROM consommables'),
        pool.query('SELECT * FROM prets'),
        pool.query('SELECT * FROM pret_materiels'),
        pool.query('SELECT * FROM categories'),
        pool.query('SELECT * FROM localisations'),
        pool.query('SELECT * FROM alertes_email'),
      ]);
    res.json({
      materiels: materiels.rows,
      consommables: consommables.rows,
      prets: prets.rows,
      pret_materiels: pret_materiels.rows,
      categories: categories.rows,
      localisations: localisations.rows,
      alertes_email: alertes_email.rows,
    });
  });

  api.post('/sync/bulk', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (Array.isArray(body.categories)) {
        for (const c of body.categories as any[]) {
          if (c?.id && c?.nom) {
            const t = nowIso();
            await client.query(
              `INSERT INTO categories (id, nom, created_at) VALUES ($1, $2, $3)
               ON CONFLICT (id) DO UPDATE SET nom = EXCLUDED.nom`,
              [String(c.id), String(c.nom), t]
            );
          }
        }
      }
      if (Array.isArray(body.localisations)) {
        for (const c of body.localisations as any[]) {
          if (c?.id && c?.nom) {
            const t = nowIso();
            await client.query(
              `INSERT INTO localisations (id, nom, created_at) VALUES ($1, $2, $3)
               ON CONFLICT (id) DO UPDATE SET nom = EXCLUDED.nom`,
              [String(c.id), String(c.nom), t]
            );
          }
        }
      }
      if (Array.isArray(body.materiels)) {
        for (const m of body.materiels as any[]) {
          const id = String(m.id ?? generateId());
          const row = pickMaterielRow(m, id, String(m.created_at ?? nowIso()));
          await client.query(SQL_MATERIEL_UPSERT, rowVals(MAT_COLS, row as any));
        }
      }
      if (Array.isArray(body.consommables)) {
        for (const c of body.consommables as any[]) {
          const id = String(c.id ?? generateId());
          const t = nowIso();
          const row = {
            id,
            nom: String(c.nom ?? 'Sans nom'),
            reference: c.reference != null ? String(c.reference) : null,
            unite: c.unite != null ? String(c.unite) : 'pièce',
            stock_actuel: intOrNull(c.stock_actuel) ?? 0,
            seuil_minimum: intOrNull(c.seuil_minimum) ?? 5,
            categorie_id: c.categorie_id != null ? String(c.categorie_id) : null,
            localisation_id: c.localisation_id != null ? String(c.localisation_id) : null,
            fournisseur: c.fournisseur != null ? String(c.fournisseur) : null,
            prix_unitaire: numOrNull(c.prix_unitaire),
            qr_code: c.qr_code != null ? String(c.qr_code) : id,
            nfc_tag_id: c.nfc_tag_id != null ? String(c.nfc_tag_id) : null,
            created_at: c.created_at != null ? String(c.created_at) : t,
            updated_at: t,
            synced: 1,
          };
          await client.query(SQL_CONS_UPSERT, rowVals(CONS_COLS, row as any));
        }
      }
      if (Array.isArray(body.prets)) {
        for (const p of body.prets as any[]) {
          const id = String(p.id ?? generateId());
          const t = nowIso();
          const merged = {
            id,
            numero_feuille: p.numero_feuille != null ? String(p.numero_feuille) : null,
            statut: p.statut != null ? String(p.statut) : 'en cours',
            emprunteur: String(p.emprunteur ?? ''),
            organisation: p.organisation != null ? String(p.organisation) : null,
            telephone: p.telephone != null ? String(p.telephone) : null,
            email: p.email != null ? String(p.email) : null,
            date_depart: String(p.date_depart ?? t),
            retour_prevu: p.retour_prevu != null ? String(p.retour_prevu) : null,
            retour_reel: p.retour_reel != null ? String(p.retour_reel) : null,
            valeur_estimee: numOrNull(p.valeur_estimee),
            commentaire: p.commentaire != null ? String(p.commentaire) : null,
            signature_emprunteur_data: p.signature_emprunteur_data != null ? String(p.signature_emprunteur_data) : null,
            signed_at: p.signed_at != null ? String(p.signed_at) : null,
            emprunteur_user_id: p.emprunteur_user_id != null ? String(p.emprunteur_user_id) : null,
            created_at: p.created_at != null ? String(p.created_at) : t,
            updated_at: t,
            synced: 1,
          };
          await client.query(SQL_PRET_UPSERT, rowVals(PRET_COLS, merged as any));
        }
      }
      if (Array.isArray(body.pret_materiels)) {
        for (const pm of body.pret_materiels as any[]) {
          if (!pm?.id || !pm?.pret_id || !pm?.materiel_id) continue;
          const row = {
            id: String(pm.id),
            pret_id: String(pm.pret_id),
            materiel_id: String(pm.materiel_id),
            quantite: intOrNull(pm.quantite) ?? 1,
            retourne: pm.retourne ? 1 : 0,
            etat_au_retour: pm.etat_au_retour != null ? String(pm.etat_au_retour) : null,
          };
          await client.query(SQL_PM_UPSERT, rowVals(PM_COLS, row as any));
        }
      }
      await client.query('COMMIT');
    } catch (e: any) {
      try {
        await client.query('ROLLBACK');
      } catch {
        /* ignore */
      }
      return res.status(400).json({ error: e?.message ?? 'Bulk sync failed' });
    } finally {
      client.release();
    }
    res.json({ ok: true });
  });

  app.use('/api', api);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return app;
}

void (async () => {
  try {
    const pool = await openDatabase();
    const app = createApp(pool);
    app.listen(PORT, () => {
      console.log(`Stage Stock API → http://127.0.0.1:${PORT} (PostgreSQL)`);
      console.log(`Santé : GET http://127.0.0.1:${PORT}/health`);
      if (!process.env.API_KEY?.trim()) {
        console.warn('[!] API_KEY non défini : les routes /api/* sont publiques (développement uniquement).');
      }
    });
  } catch (e: any) {
    console.error('[stagestock-backend]', e?.message ?? e);
    process.exit(1);
  }
})();
