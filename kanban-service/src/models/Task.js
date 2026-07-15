const mongoose = require('mongoose');

const TaskSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  deadline: { type: Date, default: null },
  columnId: { type: mongoose.Schema.Types.ObjectId, ref: 'Column', required: true },
  boardId: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
  performerId: { type: mongoose.Schema.Types.ObjectId, default: null },
  order: { type: Number, default: 0 },
  report: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('Task', TaskSchema);