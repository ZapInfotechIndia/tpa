'use strict';

const fs = require('fs');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const aiHelper = require('../services/aiHelper');

/**
 * AI Medical Document Extraction Pipeline
 * Extracts patient demographics, clinical details, ICD-10, and billing estimates
 * from KYC, Lab Reports, ECG, Doctor Notes, etc.
 */
async function extractMedicalData(filePaths, apiKey = process.env.GEMINI_API_KEY) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const fileParts = [];

  for (const fp of filePaths) {
    if (!fs.existsSync(fp)) continue;
    const ext = path.extname(fp).toLowerCase();
    let mimeType = null;
    if (ext === '.pdf') mimeType = 'application/pdf';
    else if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
    else if (ext === '.png') mimeType = 'image/png';
    if (!mimeType) continue;

    fileParts.push({
      inlineData: {
        data: fs.readFileSync(fp).toString('base64'),
        mimeType
      }
    });
  }

  if (fileParts.length === 0) {
    throw new Error('No supported PDF or image files supplied for extraction.');
  }

  const prompt = `You are a medical AI assisting an Indian Hospital TPA Desk.
Extract structured data from these medical/KYC documents in strict JSON (no markdown fences) with keys:
{
  "demographics": { "patientName": "", "gender": "", "age": 0, "dob": "YYYY-MM-DD", "contactNumber": "", "policyNumber": "", "insurerName": "" },
  "clinical": { "provisionalDiagnosis": "", "icd10Code": "", "proposedTreatment": "", "pastHistory": "" }
}`;

  const result = await aiHelper.generateContentWithFallback(genAI, [prompt, ...fileParts], 'gemini-3.5-flash-lite');
  const text = result.response.text().replace(/```json/g, '').replace(/```/g, '').trim();
  return JSON.parse(text);
}

module.exports = { extractMedicalData };
