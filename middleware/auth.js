const jwt = require('jsonwebtoken');

/**
 * Middleware d'authentification JWT
 */
const authMiddleware = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer <token>

  if (!token) {
    return res.status(401).json({ success: false, message: 'Token manquant. Accès refusé.' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'test_secret');
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Token invalide ou expiré.' });
  }
};

/**
 * Middleware de contrôle des rôles
 * @param {string[]} rolesAutorises - Liste des rôles autorisés
 */
const roleMiddleware = (rolesAutorises) => {
  return (req, res, next) => {
    if (!req.user || !rolesAutorises.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Accès refusé. Rôle requis : ${rolesAutorises.join(' ou ')}.`
      });
    }
    next();
  };
};

module.exports = { authMiddleware, roleMiddleware };
