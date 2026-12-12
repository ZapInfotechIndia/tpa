const db = require('../database/db');
const { v4: uuidv4 } = require('uuid');

const createAuditLog = (userId, actionType, entityType, entityId, description, previousValue, newValue, req) => {
  const ipAddress = req.ip || (req.connection && req.connection.remoteAddress) || '127.0.0.1';
  const userAgent = req.get('User-Agent') || 'Local/Internal';
  
  db.run(
    `INSERT INTO audit_logs (log_id, user_id, action_type, entity_type, entity_id, description, previous_value, new_value, ip_address, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    uuidv4(), userId || null, actionType, entityType, entityId || null, description,
    previousValue ? JSON.stringify(previousValue) : null,
    newValue ? JSON.stringify(newValue) : null,
    ipAddress, userAgent
  );
};

const auditMiddleware = (req, res, next) => {
  req.audit = (actionType, entityType, entityId, description, previousValue, newValue) => {
    const userId = req.session ? req.session.userId : null;
    createAuditLog(userId, actionType, entityType, entityId, description, previousValue, newValue, req);
  };
  next();
};

module.exports = { createAuditLog, auditMiddleware };
