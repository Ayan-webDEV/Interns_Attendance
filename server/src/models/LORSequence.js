
import mongoose from "mongoose";

const lorSequenceSchema = new mongoose.Schema(
  {
    year: {
      type: Number,
      required: true,
      unique: true,
      min: 2000,
      max: 9999,
    },
    sequence: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: 99999,
    },
  },
  {
    timestamps: true,
  },
);

lorSequenceSchema.index({ year: 1 }, { unique: true });

const LORSequence =
  mongoose.models.LORSequence ||
  mongoose.model("LORSequence", lorSequenceSchema);

export default LORSequence;
