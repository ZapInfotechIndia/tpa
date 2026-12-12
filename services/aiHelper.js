const CANDIDATE_MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3-flash-preview',
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash'
];

async function generateContentWithFallback(genAI, promptParts, preferredModel = 'gemini-3.5-flash-lite') {
    const modelsToTry = [preferredModel, ...CANDIDATE_MODELS];
    const uniqueModels = [...new Set(modelsToTry)];
    
    let lastError = null;
    for (const modelName of uniqueModels) {
        try {
            const model = genAI.getGenerativeModel({ model: modelName });
            return await model.generateContent(promptParts);
        } catch (err) {
            lastError = err;
            console.warn(`[Google AI API] Model ${modelName} failed (${err.status || err.message}), trying next candidate...`);
        }
    }
    throw lastError || new Error('All candidate AI models failed.');
}

async function generateContentWithRetry(model, promptParts, maxRetries = 2) {
    let attempt = 0;
    while (attempt < maxRetries) {
        try {
            return await model.generateContent(promptParts);
        } catch (error) {
            attempt++;
            if (error.status === 503 || error.status === 429 || (error.message && error.message.includes('503'))) {
                if (attempt >= maxRetries) {
                    throw error;
                }
                const waitTime = Math.pow(2, attempt) * 1000 + Math.random() * 500;
                console.log(`[Google AI API] ${error.status} Error. Retrying attempt ${attempt} in ${Math.round(waitTime)}ms...`);
                await new Promise(resolve => setTimeout(resolve, waitTime));
            } else {
                throw error;
            }
        }
    }
}

module.exports = { generateContentWithRetry, generateContentWithFallback };
