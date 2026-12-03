export const config = {
  port: Number(process.env.PORT ?? 4000),
  geoRadiusMeters: Number(process.env.GEO_RADIUS_METERS ?? 500),
  highConfidenceThreshold: Number(process.env.HIGH_CONFIDENCE_THRESHOLD ?? 0.84),
  mediumConfidenceThreshold: Number(process.env.MEDIUM_CONFIDENCE_THRESHOLD ?? 0.58),
  openAiApiKey: process.env.OPENAI_API_KEY?.trim() || '',
  openAiModel: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || ''
};
