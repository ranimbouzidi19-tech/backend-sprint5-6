const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../server');
const Emprunt = require('../models/Emprunt');
const ActivityLog = require('../models/ActivityLog');

// ── Helpers ────────────────────────────────────────────────────
const fakeUserId = new mongoose.Types.ObjectId();
const fakeDocId  = new mongoose.Types.ObjectId();

// Token JWT factice (généré avec le même secret que .env.test)
let tokenUser, tokenAdmin;

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_TEST_URI || 'mongodb://localhost:27017/biblio_test');

  const jwt = require('jsonwebtoken');
  tokenUser  = jwt.sign({ _id: fakeUserId, role: 'utilisateur' }, process.env.JWT_SECRET || 'test_secret');
  tokenAdmin = jwt.sign({ _id: fakeUserId, role: 'admin' },        process.env.JWT_SECRET || 'test_secret');
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
});

afterEach(async () => {
  await Emprunt.deleteMany({});
  await ActivityLog.deleteMany({});
});

// ────────────────────────────────────────────────────────────────
// SPRINT 5 — Tests Historique
// ────────────────────────────────────────────────────────────────

describe('Sprint 5 — GET /api/historique/mes-emprunts', () => {
  it('should return 401 without token', async () => {
    const res = await request(app).get('/api/historique/mes-emprunts');
    expect(res.statusCode).toBe(401);
  });

  it('should return empty list when no emprunts', async () => {
    const res = await request(app)
      .get('/api/historique/mes-emprunts')
      .set('Authorization', `Bearer ${tokenUser}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(0);
    expect(res.body.pagination.total).toBe(0);
  });

  it('should return only current user emprunts', async () => {
    const autreUserId = new mongoose.Types.ObjectId();

    await Emprunt.create([
      {
        utilisateur: fakeUserId,
        document: fakeDocId,
        dateRetourPrevue: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      },
      {
        utilisateur: autreUserId,
        document: fakeDocId,
        dateRetourPrevue: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      }
    ]);

    const res = await request(app)
      .get('/api/historique/mes-emprunts')
      .set('Authorization', `Bearer ${tokenUser}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });

  it('should filter by statut', async () => {
    await Emprunt.create([
      {
        utilisateur: fakeUserId, document: fakeDocId,
        dateRetourPrevue: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        statut: 'en_cours'
      },
      {
        utilisateur: fakeUserId, document: fakeDocId,
        dateRetourPrevue: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        statut: 'retourne',
        dateRetourEffective: new Date()
      }
    ]);

    const res = await request(app)
      .get('/api/historique/mes-emprunts?statut=retourne')
      .set('Authorization', `Bearer ${tokenUser}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].statut).toBe('retourne');
  });

  it('should paginate results', async () => {
    const emprunts = Array.from({ length: 15 }, () => ({
      utilisateur: fakeUserId,
      document: fakeDocId,
      dateRetourPrevue: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    }));
    await Emprunt.insertMany(emprunts);

    const res = await request(app)
      .get('/api/historique/mes-emprunts?page=1&limit=10')
      .set('Authorization', `Bearer ${tokenUser}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toHaveLength(10);
    expect(res.body.pagination.pages).toBe(2);
    expect(res.body.pagination.total).toBe(15);
  });
});

// ────────────────────────────────────────────────────────────────

describe('Sprint 5 — GET /api/historique/tous-emprunts', () => {
  it('should return 403 for regular user', async () => {
    const res = await request(app)
      .get('/api/historique/tous-emprunts')
      .set('Authorization', `Bearer ${tokenUser}`);
    expect(res.statusCode).toBe(403);
  });

  it('should return all emprunts for admin', async () => {
    await Emprunt.create([
      {
        utilisateur: new mongoose.Types.ObjectId(),
        document: fakeDocId,
        dateRetourPrevue: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      },
      {
        utilisateur: new mongoose.Types.ObjectId(),
        document: fakeDocId,
        dateRetourPrevue: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      }
    ]);

    const res = await request(app)
      .get('/api/historique/tous-emprunts')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });
});

// ────────────────────────────────────────────────────────────────

describe('Sprint 5 — GET /api/historique/alertes-retard', () => {
  it('should return 403 for regular user', async () => {
    const res = await request(app)
      .get('/api/historique/alertes-retard')
      .set('Authorization', `Bearer ${tokenUser}`);
    expect(res.statusCode).toBe(403);
  });

  it('should detect overdue emprunts and return with joursRetard', async () => {
    // Emprunt en retard de 3 jours
    await Emprunt.create({
      utilisateur: fakeUserId,
      document: fakeDocId,
      dateRetourPrevue: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
      statut: 'en_cours'
    });

    const res = await request(app)
      .get('/api/historique/alertes-retard')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].joursRetard).toBeGreaterThanOrEqual(3);
  });

  it('should not return on-time emprunts', async () => {
    await Emprunt.create({
      utilisateur: fakeUserId,
      document: fakeDocId,
      dateRetourPrevue: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
      statut: 'en_cours'
    });

    const res = await request(app)
      .get('/api/historique/alertes-retard')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });
});

// ────────────────────────────────────────────────────────────────

describe('Sprint 5 — GET /api/historique/activites/:userId', () => {
  it('should return user own activities', async () => {
    await ActivityLog.create([
      { utilisateur: fakeUserId, action: 'connexion' },
      { utilisateur: fakeUserId, action: 'consultation', document: fakeDocId }
    ]);

    const res = await request(app)
      .get(`/api/historique/activites/${fakeUserId}`)
      .set('Authorization', `Bearer ${tokenUser}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });

  it('should return 403 if accessing another user activities as regular user', async () => {
    const autreId = new mongoose.Types.ObjectId();
    const res = await request(app)
      .get(`/api/historique/activites/${autreId}`)
      .set('Authorization', `Bearer ${tokenUser}`);
    expect(res.statusCode).toBe(403);
  });

  it('should filter activities by action', async () => {
    await ActivityLog.create([
      { utilisateur: fakeUserId, action: 'connexion' },
      { utilisateur: fakeUserId, action: 'emprunt', document: fakeDocId },
      { utilisateur: fakeUserId, action: 'emprunt', document: fakeDocId }
    ]);

    const res = await request(app)
      .get(`/api/historique/activites/${fakeUserId}?action=emprunt`)
      .set('Authorization', `Bearer ${tokenUser}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toHaveLength(2);
    res.body.data.forEach(a => expect(a.action).toBe('emprunt'));
  });
});

// ────────────────────────────────────────────────────────────────

describe('Sprint 5 — POST /api/historique/log', () => {
  it('should log an activity', async () => {
    const res = await request(app)
      .post('/api/historique/log')
      .set('Authorization', `Bearer ${tokenUser}`)
      .send({ action: 'consultation', documentId: fakeDocId.toString() });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.action).toBe('consultation');
  });

  it('should return 401 without token', async () => {
    const res = await request(app)
      .post('/api/historique/log')
      .send({ action: 'connexion' });
    expect(res.statusCode).toBe(401);
  });
});
