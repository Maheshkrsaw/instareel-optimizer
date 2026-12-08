const mongoose = require('mongoose');

const optimizationJobSchema = new mongoose.Schema(
  {
    originalName: { type: String, required: true },
    originalSizeMB: { type: Number, required: true },
    optimizedSizeMB: { type: Number, required: true },
    originalResolution: { type: String, required: true },
    optimizedResolution: { type: String, required: true },
    originalBitrateKbps: { type: Number, required: true },
    optimizedBitrateKbps: { type: Number, required: true },
    savingsPercent: { type: Number, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('OptimizationJob', optimizationJobSchema);