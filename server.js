const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const app = express();

app.use(cors());
app.use(express.json());

// Routes Sprint 5 & 6
app.use('/api/historique', require('./routes/historique'));
app.use('/api/reporting', require('./routes/reporting'));
app.get("/", (req, res) => {
  res.send("API is running");
});

// Démarrage serveur uniquement si lancé directement (pas dans les tests)
if (require.main === module) {
  mongoose.connect(process.env.MONGO_URI)
    .then(() => {
      console.log('✅ MongoDB connecté');
      app.listen(process.env.PORT || 8080, () => {
        console.log(`🚀 Serveur démarré sur le port ${process.env.PORT || 8080}`);
      });
    })
    .catch(err => console.error('❌ Erreur MongoDB:', err));
}

module.exports = app;
