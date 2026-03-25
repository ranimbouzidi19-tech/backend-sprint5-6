const mongoose = require('mongoose');

const empruntSchema = new mongoose.Schema({
  utilisateur: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  document: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Document',
    required: true
  },
  dateEmprunt: {
    type: Date,
    default: Date.now
  },
  dateRetourPrevue: {
    type: Date,
    required: true
  },
  dateRetourEffective: {
    type: Date,
    default: null
  },
  statut: {
    type: String,
    enum: ['en_cours', 'retourne', 'en_retard', 'prolonge'],
    default: 'en_cours'
  },
  nombreProlongations: {
    type: Number,
    default: 0
  },
  notes: {
    type: String,
    default: ''
  }
}, { timestamps: true });

// Middleware pour mettre à jour le statut automatiquement
empruntSchema.pre('save', function (next) {
  if (!this.dateRetourEffective && new Date() > this.dateRetourPrevue) {
    this.statut = 'en_retard';
  }
  next();
});

// Méthode virtuelle pour calculer les jours de retard
empruntSchema.virtual('joursRetard').get(function () {
  if (this.statut === 'en_retard' || (this.statut === 'retourne' && this.dateRetourEffective > this.dateRetourPrevue)) {
    const fin = this.dateRetourEffective || new Date();
    const diff = fin - this.dateRetourPrevue;
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }
  return 0;
});

empruntSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Emprunt', empruntSchema);
