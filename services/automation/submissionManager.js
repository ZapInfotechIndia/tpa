/**
 * SubmissionManager - Entry point for handling submissions
 * Routes to either Email Submission or Portal Submission based on request
 */
const portalEngine = require('./portalEngine');
// email engine can be imported here if separated from routes later

class SubmissionManager {
    static async handlePortalSubmission(submissionLogId, admissionData, portalConfig) {
        return await portalEngine.executeSubmission(submissionLogId, admissionData, portalConfig);
    }
}

module.exports = SubmissionManager;
