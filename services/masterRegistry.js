/**
 * masterRegistry.js
 * Read-only Master Pre-Authorization Mapping Registry & Universal Field Index Service
 * 
 * Acts as a central catalog and reference index for all Insurance Company / TPA form mappings.
 * Does NOT replace or modify existing coordinate records in SQLite form_mappings.
 */

const fs = require('fs');
const path = require('path');
const db = require('../database/db');

const REGISTRY_FILE = path.join(__dirname, '..', 'registry', 'master_mapping_registry.json');
const FIELD_INDEX_FILE = path.join(__dirname, '..', 'registry', 'universal_field_index.json');

class MasterRegistryService {
  constructor() {
    this.registryData = null;
    this.fieldIndexData = null;
    this.loadRegistry();
  }

  loadRegistry() {
    try {
      if (fs.existsSync(REGISTRY_FILE)) {
        this.registryData = JSON.parse(fs.readFileSync(REGISTRY_FILE, 'utf8'));
      }
      if (fs.existsSync(FIELD_INDEX_FILE)) {
        this.fieldIndexData = JSON.parse(fs.readFileSync(FIELD_INDEX_FILE, 'utf8'));
      }
    } catch (e) {
      console.error('[MasterRegistry] Error loading registry files:', e.message);
    }
  }

  /**
   * Get all registered forms
   */
  getAllRegisteredForms() {
    if (!this.registryData) this.loadRegistry();
    return (this.registryData && this.registryData.forms) ? this.registryData.forms : [];
  }

  /**
   * Get registered form metadata by ID
   */
  getFormById(formId) {
    const forms = this.getAllRegisteredForms();
    return forms.find(f => f.form_id === formId) || null;
  }

  /**
   * Check if a form mapping is LOCKED (production immutable)
   */
  isFormLocked(formId) {
    const form = this.getFormById(formId);
    return form ? form.mapping_status === 'LOCKED' : false;
  }

  /**
   * Get universal field index definition
   */
  getUniversalFieldIndex() {
    if (!this.fieldIndexData) this.loadRegistry();
    return (this.fieldIndexData && this.fieldIndexData.fields) ? this.fieldIndexData.fields : [];
  }

  /**
   * Non-destructive verification against live SQLite database
   */
  verifyLiveIntegrity() {
    const registeredForms = this.getAllRegisteredForms();
    const verificationResults = [];

    for (const form of registeredForms) {
      const dbTemplate = db.get("SELECT * FROM form_templates WHERE template_id = ?", form.form_id);
      const dbMappings = db.all("SELECT * FROM form_mappings WHERE template_id = ?", form.form_id);
      
      const pdfExists = fs.existsSync(form.pdf_storage_path);
      const countsMatch = dbMappings.length === form.field_count;
      const statusMatch = form.mapping_status === 'LOCKED';

      verificationResults.push({
        form_id: form.form_id,
        company_name: form.company_name,
        registered_fields: form.field_count,
        db_fields: dbMappings.length,
        counts_match: countsMatch,
        pdf_exists: pdfExists,
        status: form.mapping_status,
        passed: countsMatch && pdfExists && Boolean(dbTemplate)
      });
    }

    const allPassed = verificationResults.every(r => r.passed);
    return {
      all_passed: allPassed,
      total_forms: registeredForms.length,
      total_db_mappings: verificationResults.reduce((sum, r) => sum + r.db_fields, 0),
      forms: verificationResults
    };
  }
}

module.exports = new MasterRegistryService();
