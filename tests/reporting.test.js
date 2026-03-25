const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../server');
const Emprunt = require('../models/Emprunt');
const ActivityLog = require('../models/ActivityLog');

const fakeUserId = new mongoose.Types.ObjectId();
const fakeDocId  = new mongoose.Types.ObjectId();

let tokenAdmin, tokenUser;

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_TEST_URI || 'mongodb://localhost:27017/biblio_test');

  const jwt = require('jsonwebtoken');
  tokenAdmin = jwt.sign({ _id: fakeUserId, role: 'admin' },        process.env.JWT_SECRET || 'test_secret');
  tokenUser  = jwt.sign({ _id: fakeUserId, role: 'utilisateur' }, process.env.JWT_SECRET || 'test_secret');
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
});

afterEach(async () => {
  await Emprunt.deleteMany({});
  await ActivityLog.deleteMany({});
});

// Helper pour créer des emprunts variés
const seedEmprunts = async () => {
  const maintenant = new Date();
  return Emprunt.insertMany([
    {
      utilisateur: fakeUserId, document: fakeDocId,
      dateRetourPrevue: new Date(maintenant.getTime() + 7 * 86400000),
      statut: 'en_cours'
    },
    {
      utilisateur: fakeUserId, document: fakeDocId,
      dateRetourPrevue: new Date(maintenant.getTime() - 2 * 86400000),
      statut: 'en_retard'
    },
    {
      utilisateur: fakeUserId, document: fakeDocId,
      dateRetourPrevue: new Date(maintenant.getTime() - 10 * 86400000),
      dateRetourEffective: new Date(maintenant.getTime() - 3 * 86400000),
      statut: 'retourne'
    }
  ]);
};

// ────────────────────────────────────────────────────────────────
// SPRINT 6 — Tests Reporting
// ────────────────────────────────────────────────────────────────

describe('Sprint 6 — GET /api/reporting/dashboard', () => {
  it('should return 403 for regular user', async () => {
    const res = await request(app)
      .get('/api/reporting/dashboard')
      .set('Authorization', `Bearer ${tokenUser}`);
    expect(res.statusCode).toBe(403);
  });

  it('should return correct KPIs for admin', async () => {
    await seedEmprunts();

    const res = await request(app)
      .get('/api/reporting/dashboard')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);

    const d = res.body.data;
    expect(d).toHaveProperty('totalEmprunts');
    expect(d).toHaveProperty('empruntsMois');
    expect(d).toHaveProperty('enCours');
    expect(d).toHaveProperty('enRetard');
    expect(d).toHaveProperty('retournes');
    expect(d).toHaveProperty('tauxRetard');
    expect(d).toHaveProperty('evolutionMois');

    expect(d.totalEmprunts).toBe(3);
    expect(d.enCours).toBe(1);
    expect(d.enRetard).toBe(1);
    expect(d.retournes).toBe(1);
  });

  it('should return zeros when no data', async () => {
    const res = await request(app)
      .get('/api/reporting/dashboard')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.totalEmprunts).toBe(0);
    expect(res.body.data.enCours).toBe(0);
  });

  it('should calculate tauxRetard correctly', async () => {
    await seedEmprunts(); // 1 en_retard / 3 total = 33.3%

    const res = await request(app)
      .get('/api/reporting/dashboard')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    const taux = parseFloat(res.body.data.tauxRetard);
    expect(taux).toBeCloseTo(33.3, 0);
  });
});

// ────────────────────────────────────────────────────────────────

describe('Sprint 6 — GET /api/reporting/emprunts-par-mois', () => {
  it('should return 403 for regular user', async () => {
    const res = await request(app)
      .get('/api/reporting/emprunts-par-mois')
      .set('Authorization', `Bearer ${tokenUser}`);
    expect(res.statusCode).toBe(403);
  });

  it('should return monthly data array', async () => {
    await seedEmprunts();

    const res = await request(app)
      .get('/api/reporting/emprunts-par-mois')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);

    if (res.body.data.length > 0) {
      const item = res.body.data[0];
      expect(item).toHaveProperty('label');
      expect(item).toHaveProperty('total');
      expect(item).toHaveProperty('retournes');
      expect(item).toHaveProperty('enRetard');
    }
  });

  it('should not return data older than 12 months', async () => {
    // Emprunt ancien (13 mois)
    const vieux = new Date();
    vieux.setMonth(vieux.getMonth() - 13);
    await Emprunt.create({
      utilisateur: fakeUserId, document: fakeDocId,
      dateEmprunt: vieux,
      dateRetourPrevue: new Date(vieux.getTime() + 7 * 86400000),
      statut: 'retourne'
    });

    const res = await request(app)
      .get('/api/reporting/emprunts-par-mois')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    // L'emprunt vieux ne doit pas apparaître
    expect(res.body.data).toHaveLength(0);
  });
});

// ────────────────────────────────────────────────────────────────

describe('Sprint 6 — GET /api/reporting/documents-populaires', () => {
  it('should return 403 for regular user', async () => {
    const res = await request(app)
      .get('/api/reporting/documents-populaires')
      .set('Authorization', `Bearer ${tokenUser}`);
    expect(res.statusCode).toBe(403);
  });

  it('should return array (empty when no data)', async () => {
    const res = await request(app)
      .get('/api/reporting/documents-populaires')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('should respect the limite parameter', async () => {
    const res = await request(app)
      .get('/api/reporting/documents-populaires?limite=5')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.length).toBeLessThanOrEqual(5);
  });
});

// ────────────────────────────────────────────────────────────────

describe('Sprint 6 — GET /api/reporting/emprunts-par-categorie', () => {
  it('should return 403 for regular user', async () => {
    const res = await request(app)
      .get('/api/reporting/emprunts-par-categorie')
      .set('Authorization', `Bearer ${tokenUser}`);
    expect(res.statusCode).toBe(403);
  });

  it('should return array with categorie and total', async () => {
    const res = await request(app)
      .get('/api/reporting/emprunts-par-categorie')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────────

describe('Sprint 6 — GET /api/reporting/export', () => {
  it('should return 403 for non-admin', async () => {
    const tokenBiblio = require('jsonwebtoken').sign(
      { _id: fakeUserId, role: 'bibliothecaire' },
      process.env.JWT_SECRET || 'test_secret'
    );
    const res = await request(app)
      .get('/api/reporting/export')
      .set('Authorization', `Bearer ${tokenBiblio}`);
    expect(res.statusCode).toBe(403);
  });

  it('should export emprunts as JSON', async () => {
    await seedEmprunts();

    const res = await request(app)
      .get('/api/reporting/export?type=emprunts&format=json')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.total).toBe(3);
  });

  it('should export emprunts as CSV', async () => {
    await seedEmprunts();

    const res = await request(app)
      .get('/api/reporting/export?type=emprunts&format=csv')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toMatch(/emprunts_export\.csv/);
    expect(typeof res.text).toBe('string');
    // Vérifier qu'il y a bien des lignes CSV
    const lignes = res.text.trim().split('\n');
    expect(lignes.length).toBeGreaterThan(1); // header + données
  });

  it('should export activites as JSON', async () => {
    await ActivityLog.create([
      { utilisateur: fakeUserId, action: 'connexion' },
      { utilisateur: fakeUserId, action: 'emprunt', document: fakeDocId }
    ]);

    const res = await request(app)
      .get('/api/reporting/export?type=activites&format=json')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });
});

// ────────────────────────────────────────────────────────────────

describe('Sprint 6 — GET /api/reporting/activite-utilisateurs', () => {
  it('should return 403 for regular user', async () => {
    const res = await request(app)
      .get('/api/reporting/activite-utilisateurs')
      .set('Authorization', `Bearer ${tokenUser}`);
    expect(res.statusCode).toBe(403);
  });

  it('should return top users array', async () => {
    const res = await request(app)
      .get('/api/reporting/activite-utilisateurs')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });
});
