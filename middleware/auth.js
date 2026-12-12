module.exports = {
  requireAuth: (req, res, next) => {
    if (!req.session || !req.session.userId) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    next();
  },
  requireAdmin: (req, res, next) => {
    if (!req.session || req.session.role !== 'ADMIN') {
      return res.status(403).json({ success: false, error: 'Forbidden: Admin access required' });
    }
    next();
  }
};
