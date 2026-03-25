const express = require('express');
const router = express.Router();
const Emprunt = require('../models/Emprunt');
const ActivityLog = require('../models/ActivityLog');
const { authMiddleware, roleMiddleware } = require('../middleware/auth');

// ─────────────────────────────────────────────────────────────
// SPRINT 6 : TABLEAUX DE BORD & REPORTING
// ─────────────────────────────────────────────────────────────

/**
 * GET /api/reporting/dashboard
 * KPIs globaux pour le tableau de bord admin
 */
router.get('/dashboard', authMiddleware, roleMiddleware(['admin', 'bibliothecaire']), async (req, res) => {
  try {
    const maintenant = new Date();
    const debutMois = new Date(maintenant.getFullYear(), maintenant.getMonth(), 1);
    const debutMoisPrecedent = new Date(maintenant.getFullYear(), maintenant.getMonth() - 1, 1);
    const finMoisPrecedent = new Date(maintenant.getFullYear(), maintenant.getMonth(), 0);

    const [
      totalEmprunts,
      empruntsMois,
      empruntsMoisPrecedent,
      enCours,
      enRetard,
      retournes
    ] = await Promise.all([
      Emprunt.countDocuments(),
      Emprunt.countDocuments({ dateEmprunt: { $gte: debutMois } }),
      Emprunt.countDocuments({ dateEmprunt: { $gte: debutMoisPrecedent, $lte: finMoisPrecedent } }),
      Emprunt.countDocuments({ statut: 'en_cours' }),
      Emprunt.countDocuments({ statut: 'en_retard' }),
      Emprunt.countDocuments({ statut: 'retourne' })
    ]);

    const evolutionMois = empruntsMoisPrecedent > 0
      ? (((empruntsMois - empruntsMoisPrecedent) / empruntsMoisPrecedent) * 100).toFixed(1)
      : 100;

    res.json({
      success: true,
      data: {
        totalEmprunts,
        empruntsMois,
        evolutionMois: parseFloat(evolutionMois),
        enCours,
        enRetard,
        retournes,
        tauxRetard: totalEmprunts > 0 ? ((enRetard / totalEmprunts) * 100).toFixed(1) : 0
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/reporting/emprunts-par-mois
 * Évolution des emprunts sur les 12 derniers mois
 */
router.get('/emprunts-par-mois', authMiddleware, roleMiddleware(['admin', 'bibliothecaire']), async (req, res) => {
  try {
    const il_y_a_12_mois = new Date();
    il_y_a_12_mois.setMonth(il_y_a_12_mois.getMonth() - 11);
    il_y_a_12_mois.setDate(1);
    il_y_a_12_mois.setHours(0, 0, 0, 0);

    const stats = await Emprunt.aggregate([
      { $match: { dateEmprunt: { $gte: il_y_a_12_mois } } },
      {
        $group: {
          _id: {
            annee: { $year: '$dateEmprunt' },
            mois: { $month: '$dateEmprunt' }
          },
          total: { $sum: 1 },
          retournes: { $sum: { $cond: [{ $eq: ['$statut', 'retourne'] }, 1, 0] } },
          enRetard: { $sum: { $cond: [{ $eq: ['$statut', 'en_retard'] }, 1, 0] } }
        }
      },
      { $sort: { '_id.annee': 1, '_id.mois': 1 } }
    ]);

    const moisLabels = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
    const result = stats.map(s => ({
      label: `${moisLabels[s._id.mois - 1]} ${s._id.annee}`,
      total: s.total,
      retournes: s.retournes,
      enRetard: s.enRetard
    }));

    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/reporting/documents-populaires
 * Top 10 des documents les plus empruntés
 */
router.get('/documents-populaires', authMiddleware, roleMiddleware(['admin', 'bibliothecaire']), async (req, res) => {
  try {
    const { limite = 10 } = req.query;

    const docs = await Emprunt.aggregate([
      { $group: { _id: '$document', nombreEmprunts: { $sum: 1 } } },
      { $sort: { nombreEmprunts: -1 } },
      { $limit: parseInt(limite) },
      {
        $lookup: {
          from: 'documents',
          localField: '_id',
          foreignField: '_id',
          as: 'document'
        }
      },
      { $unwind: '$document' },
      {
        $project: {
          titre: '$document.titre',
          auteur: '$document.auteur',
          categorie: '$document.categorie',
          couverture: '$document.couverture',
          nombreEmprunts: 1
        }
      }
    ]);

    res.json({ success: true, data: docs });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/reporting/emprunts-par-categorie
 * Répartition des emprunts par catégorie de document
 */
router.get('/emprunts-par-categorie', authMiddleware, roleMiddleware(['admin', 'bibliothecaire']), async (req, res) => {
  try {
    const stats = await Emprunt.aggregate([
      {
        $lookup: {
          from: 'documents',
          localField: 'document',
          foreignField: '_id',
          as: 'doc'
        }
      },
      { $unwind: '$doc' },
      {
        $group: {
          _id: '$doc.categorie',
          total: { $sum: 1 }
        }
      },
      { $sort: { total: -1 } }
    ]);

    res.json({ success: true, data: stats.map(s => ({ categorie: s._id, total: s.total })) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/reporting/activite-utilisateurs
 * Statistiques d'activité des utilisateurs (top actifs)
 */
router.get('/activite-utilisateurs', authMiddleware, roleMiddleware(['admin', 'bibliothecaire']), async (req, res) => {
  try {
    const topUtilisateurs = await ActivityLog.aggregate([
      { $group: { _id: '$utilisateur', totalActions: { $sum: 1 } } },
      { $sort: { totalActions: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user'
        }
      },
      { $unwind: '$user' },
      {
        $project: {
          nom: '$user.nom',
          prenom: '$user.prenom',
          email: '$user.email',
          totalActions: 1
        }
      }
    ]);

    res.json({ success: true, data: topUtilisateurs });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/reporting/export
 * Export des données (JSON ou CSV simulé)
 */
router.get('/export', authMiddleware, roleMiddleware(['admin']), async (req, res) => {
  try {
    const { type = 'emprunts', format = 'json' } = req.query;

    let data;
    if (type === 'emprunts') {
      data = await Emprunt.find()
        .populate('utilisateur', 'nom prenom email')
        .populate('document', 'titre auteur categorie')
        .lean();
    } else if (type === 'activites') {
      data = await ActivityLog.find()
        .populate('utilisateur', 'nom prenom email')
        .populate('document', 'titre')
        .lean();
    }

    if (format === 'csv') {
      // Conversion simple en CSV
      if (!data || data.length === 0) return res.send('Aucune donnée');
      const keys = Object.keys(data[0]);
      const csv = [keys.join(','), ...data.map(row =>
        keys.map(k => JSON.stringify(row[k] ?? '')).join(',')
      )].join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=${type}_export.csv`);
      return res.send(csv);
    }

    res.json({ success: true, data, total: data.length });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
