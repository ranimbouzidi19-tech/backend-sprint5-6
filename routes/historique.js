const express = require('express');
const router = express.Router();
const Emprunt = require('../models/Emprunt');
const ActivityLog = require('../models/ActivityLog');
const { authMiddleware, roleMiddleware } = require('../middleware/auth');

// ─────────────────────────────────────────────────────────────
// SPRINT 5 : SUIVI & HISTORIQUE
// ─────────────────────────────────────────────────────────────

/**
 * GET /api/historique/mes-emprunts
 * Historique des emprunts de l'utilisateur connecté
 */
router.get('/mes-emprunts', authMiddleware, async (req, res) => {
  try {
    const { page = 1, limit = 10, statut } = req.query;
    const filter = { utilisateur: req.user._id };
    if (statut) filter.statut = statut;

    const total = await Emprunt.countDocuments(filter);
    const emprunts = await Emprunt.find(filter)
      .populate('document', 'titre auteur couverture categorie')
      .sort({ dateEmprunt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.json({
      success: true,
      data: emprunts,
      pagination: {
        total,
        page: parseInt(page),
        pages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/historique/tous-emprunts
 * Tous les emprunts (bibliothécaire / admin)
 */
router.get('/tous-emprunts', authMiddleware, roleMiddleware(['admin', 'bibliothecaire']), async (req, res) => {
  try {
    const { page = 1, limit = 15, statut, utilisateurId } = req.query;
    const filter = {};
    if (statut) filter.statut = statut;
    if (utilisateurId) filter.utilisateur = utilisateurId;

    const total = await Emprunt.countDocuments(filter);
    const emprunts = await Emprunt.find(filter)
      .populate('utilisateur', 'nom prenom email')
      .populate('document', 'titre auteur categorie')
      .sort({ dateEmprunt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.json({
      success: true,
      data: emprunts,
      pagination: { total, page: parseInt(page), pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/historique/alertes-retard
 * Liste des emprunts en retard avec alertes
 */
router.get('/alertes-retard', authMiddleware, roleMiddleware(['admin', 'bibliothecaire']), async (req, res) => {
  try {
    const maintenant = new Date();

    // Mettre à jour les statuts en retard
    await Emprunt.updateMany(
      { statut: 'en_cours', dateRetourPrevue: { $lt: maintenant } },
      { $set: { statut: 'en_retard' } }
    );

    const enRetard = await Emprunt.find({ statut: 'en_retard' })
      .populate('utilisateur', 'nom prenom email')
      .populate('document', 'titre auteur')
      .sort({ dateRetourPrevue: 1 });

    const alertes = enRetard.map(e => ({
      ...e.toJSON(),
      joursRetard: Math.ceil((maintenant - e.dateRetourPrevue) / (1000 * 60 * 60 * 24))
    }));

    res.json({ success: true, data: alertes, total: alertes.length });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/historique/activites/:userId
 * Activités d'un utilisateur spécifique
 */
router.get('/activites/:userId', authMiddleware, async (req, res) => {
  try {
    // Un user peut voir ses propres activités, un admin/biblio peut voir celles de n'importe qui
    if (req.user._id.toString() !== req.params.userId &&
        !['admin', 'bibliothecaire'].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Accès refusé' });
    }

    const { page = 1, limit = 20, action } = req.query;
    const filter = { utilisateur: req.params.userId };
    if (action) filter.action = action;

    const total = await ActivityLog.countDocuments(filter);
    const activites = await ActivityLog.find(filter)
      .populate('document', 'titre auteur')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.json({
      success: true,
      data: activites,
      pagination: { total, page: parseInt(page), pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/historique/log
 * Enregistrer une activité (appelé en interne)
 */
router.post('/log', authMiddleware, async (req, res) => {
  try {
    const { action, documentId, details } = req.body;
    const log = await ActivityLog.create({
      utilisateur: req.user._id,
      action,
      document: documentId || null,
      details: details || {},
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });
    res.status(201).json({ success: true, data: log });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
